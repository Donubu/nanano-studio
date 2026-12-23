import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { getCostMultiplier, getMonthlyBaseCost } from "@/lib/cost-calculator";
import { rangeSql, requestRange } from "@/lib/dashboard-range";
import pool from "@/lib/db";
import { AppError } from "@/lib/mcp/app-client";

// Suma de lo generado por un conjunto de mensajes.
const USAGE = `
  COALESCE(SUM(m.tokens_input), 0) AS tokens_input,
  COALESCE(SUM(m.tokens_output), 0) AS tokens_output,
  COALESCE(SUM(m.estimated_cost), 0) AS estimated_cost,
  COALESCE(SUM(m.image_url <> ''), 0) AS image_count,
  COALESCE(SUM(m.video_url <> ''), 0) AS video_count,
  COALESCE(SUM(m.music_url <> ''), 0) AS music_count,
  COALESCE(SUM(m.audio_url <> '' AND NOT (m.quality_tier <=> 'chirp')), 0) AS audio_count,
  COALESCE(SUM(m.quality_tier <=> 'chirp'), 0) AS audio_hd_count,
  COUNT(*) AS message_count,
  COUNT(DISTINCT c.id) AS conversation_count`;

/** Uso de una fila en el formato de la respuesta. */
function usage(row: RowDataPacket, costMultiplier: number) {
  return {
    tokensInput: Number(row.tokens_input),
    tokensOutput: Number(row.tokens_output),
    totalTokens: Number(row.tokens_input) + Number(row.tokens_output),
    estimatedCost: Number(row.estimated_cost) * costMultiplier,
    imageCount: Number(row.image_count),
    videoCount: Number(row.video_count),
    musicCount: Number(row.music_count),
    audioCount: Number(row.audio_count),
    audioHdCount: Number(row.audio_hd_count),
    messageCount: Number(row.message_count),
    conversationCount: Number(row.conversation_count),
  };
}

// GET - Uso y costos de un período (solo administradores).
// ?period=1|7|30|90|all, o ?date_from=&date_to= (AAAA-MM-DD); ?project_id=
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const range = requestRange(searchParams, "30");
    const projectId = Number(searchParams.get("project_id")) || null;

    const when = rangeSql("m.created_at", range);
    const params: (string | number)[] = projectId ? [...when.params, projectId] : when.params;
    const from = "FROM messages m JOIN conversations c ON m.conversation_id = c.id";
    const where = `WHERE m.role = 'model' AND ${when.sql} ${projectId ? "AND c.project_id = ?" : ""}`;
    const select = async (sql: string, values: (string | number)[] = params) => (await pool.query<RowDataPacket[]>(sql, values))[0];

    // Créditos de Topaz: la edición cuelga del mensaje original.
    const topaz = (table: string, extra = "") => {
      const edited = rangeSql("t.created_at", range);
      return select(
        `SELECT COALESCE(SUM(t.credits_consumed), 0) AS credits FROM ${table} t
         ${projectId ? "JOIN messages m ON m.id = t.message_id JOIN conversations c ON c.id = m.conversation_id" : ""}
         WHERE ${edited.sql} ${extra} ${projectId ? "AND c.project_id = ?" : ""}`,
        projectId ? [...edited.params, projectId] : edited.params,
      );
    };
    const quoted = rangeSql("created_at", range);

    const [daily, models, sizes, users, projects, summary, types, topazImages, topazVideos, budgets] = await Promise.all([
      select(`SELECT DATE(m.created_at) AS date, ${USAGE} ${from} ${where} GROUP BY DATE(m.created_at) ORDER BY date`),
      // El modelo que generó cada resultado; el de la conversación solo si no quedó
      // guardado (en Canvas y Estudio cada resultado puede usar uno distinto).
      select(`SELECT mo.id AS model_id, mo.display_name AS model_name, ${USAGE} ${from}
              LEFT JOIN models mo ON mo.id = COALESCE(m.model_id, c.model_id) ${where}
              GROUP BY mo.id, mo.display_name ORDER BY estimated_cost DESC`),
      select(`SELECT COALESCE(m.model_id, c.model_id) AS model_id, UPPER(COALESCE(NULLIF(TRIM(m.image_size), ''), '1K')) AS image_size,
                     COALESCE(SUM(m.estimated_cost), 0) AS estimated_cost, COUNT(*) AS image_count
              ${from} ${where} AND m.image_url <> '' GROUP BY 1, 2 ORDER BY 1, 2`),
      // Autor real de la generación; el dueño de la conversación solo en filas antiguas.
      select(`SELECT u.id AS user_id, u.name AS user_name, u.email AS user_email, ${USAGE} ${from}
              JOIN users u ON u.id = COALESCE(m.user_id, c.user_id) ${where}
              GROUP BY u.id, u.name, u.email ORDER BY estimated_cost DESC`),
      select(`SELECT p.id AS project_id, p.title AS project_name, cl.id AS client_id, cl.name AS client_name, ${USAGE} ${from}
              LEFT JOIN projects p ON p.id = c.project_id LEFT JOIN clients cl ON cl.id = p.client_id ${where}
              GROUP BY p.id, p.title, cl.id, cl.name ORDER BY estimated_cost DESC`),
      select(`SELECT ${USAGE} ${from} ${where}`),
      select(`SELECT CASE
                WHEN m.music_url <> '' THEN 'music'
                WHEN m.video_url <> '' THEN 'video'
                WHEN m.image_url <> '' THEN 'image'
                WHEN m.quality_tier <=> 'chirp' THEN 'audio_hd'
                WHEN m.audio_url <> '' THEN 'audio'
                WHEN m.status = 'error' OR m.content_type = 'error' THEN 'failed'
                WHEN m.status = 'generating' THEN 'pending'
                ELSE 'text' END AS type,
                COUNT(*) AS count, COALESCE(SUM(m.estimated_cost), 0) AS cost
              ${from} ${where} GROUP BY 1`),
      topaz("topaz_edits"),
      topaz("topaz_video_edits", "AND t.status = 'completed'"),
      select(
        `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'draft'), 0) AS draft, COALESCE(SUM(status = 'accepted'), 0) AS accepted,
                COALESCE(SUM(status = 'rejected'), 0) AS rejected, COALESCE(SUM(total), 0) AS total_amount,
                COALESCE(SUM(IF(status = 'accepted', total, 0)), 0) AS accepted_amount
         FROM budgets WHERE deleted_at IS NULL AND ${quoted.sql}`,
        quoted.params,
      ),
    ]);

    const multiplier = getCostMultiplier();
    const total = usage(summary[0], multiplier);

    return NextResponse.json({
      // Sin fecha de inicio (todo), el primer día con actividad.
      range: { from: range.from ?? (daily[0] ? String(daily[0].date).slice(0, 10) : range.to), to: range.to },
      dailyStats: daily.map((row) => ({ date: row.date, ...usage(row, multiplier) })),
      modelBreakdown: models.map((row) => ({ modelId: row.model_id, modelName: row.model_name || "Sin modelo registrado", ...usage(row, multiplier) })),
      modelQualityBreakdown: sizes.map((row) => ({
        modelId: row.model_id,
        imageSize: row.image_size,
        estimatedCost: Number(row.estimated_cost) * multiplier,
        imageCount: Number(row.image_count),
      })),
      userBreakdown: users.map((row) => ({ userId: row.user_id, userName: row.user_name || row.user_email, ...usage(row, multiplier) })),
      projectBreakdown: projects.map((row) => ({
        projectId: row.project_id,
        projectName: row.project_name || "Sin proyecto",
        clientId: row.client_id,
        clientName: row.client_name || null,
        ...usage(row, multiplier),
      })),
      summary: {
        ...total,
        estimatedCost: total.estimatedCost + getMonthlyBaseCost(),
        topazImageCredits: Number(topazImages[0].credits),
        topazVideoCredits: Number(topazVideos[0].credits),
      },
      generationTypes: types.map((row) => ({ type: row.type, count: Number(row.count), cost: Number(row.cost) * multiplier })),
      budgetStats: {
        total: Number(budgets[0].total),
        draft: Number(budgets[0].draft),
        accepted: Number(budgets[0].accepted),
        rejected: Number(budgets[0].rejected),
        totalAmount: Number(budgets[0].total_amount),
        acceptedAmount: Number(budgets[0].accepted_amount),
      },
    });
  } catch (error) {
    if (error instanceof AppError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Error al obtener estadísticas:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
