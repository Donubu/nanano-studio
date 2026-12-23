import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { getCostMultiplier } from "@/lib/cost-calculator";
import pool from "@/lib/db";
import { todayInChile } from "@/lib/mcp/usage";
import { buildReport, weekYear, weeksOf } from "@/lib/weekly-report";

// Servicios de Google que son IA: su costo ya está en cada generación. El resto es
// infraestructura y se reparte.
const AI_SERVICES = "vertex ai|gemini api|generative language|cloud text-to-speech|cloud speech";

// GET - Costo y piezas por semana de un año (solo administradores). ?year=AAAA
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

    const today = todayInChile();
    const asked = Number(new URL(request.url).searchParams.get("year"));
    const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : weekYear(today);
    const weeks = weeksOf(year, today);
    const range = weeks.length ? [`${weeks[0].start} 00:00:00`, `${weeks[weeks.length - 1].end} 00:00:00`] : ["2000-01-01", "2000-01-01"];
    const select = async (sql: string, params: string[]) => (await pool.query<RowDataPacket[]>(sql, params))[0];

    const [usage, infra, spent, infraSpent] = await Promise.all([
      // Una sola agregación: clientes, proyectos y personas salen de las mismas filas.
      select(
        `SELECT DATE(m.created_at - INTERVAL WEEKDAY(m.created_at) DAY) AS week,
                p.id AS project_id, p.title AS project, cl.id AS client_id, cl.name AS client, cl.is_internal, u.id AS user_id, COALESCE(u.name, u.email) AS user,
                CASE WHEN m.music_url <> '' THEN 'music' WHEN m.video_url <> '' THEN 'video' WHEN m.image_url <> '' THEN 'image'
                     WHEN m.audio_url <> '' OR m.quality_tier <=> 'chirp' THEN 'audio'
                     WHEN m.status = 'error' OR m.content_type = 'error' THEN 'failed'
                     WHEN m.status = 'generating' THEN 'pending' ELSE 'text' END AS kind,
                COALESCE(SUM(m.estimated_cost), 0) AS cost, COUNT(*) AS n
         FROM messages m
         LEFT JOIN conversations c ON c.id = m.conversation_id
         LEFT JOIN projects p ON p.id = c.project_id
         LEFT JOIN clients cl ON cl.id = p.client_id
         LEFT JOIN users u ON u.id = COALESCE(m.user_id, c.user_id)
         WHERE m.role = 'model' AND m.created_at >= ? AND m.created_at < ? + INTERVAL 1 DAY
         GROUP BY week, p.id, p.title, cl.id, cl.name, cl.is_internal, u.id, user, kind`,
        range,
      ),
      select(
        `SELECT DATE(cost_date - INTERVAL WEEKDAY(cost_date) DAY) AS week, SUM(net_cost) AS cost FROM gcp_daily_costs
         WHERE cost_date BETWEEN DATE(?) AND DATE(?) AND LOWER(service_description) NOT REGEXP ? GROUP BY week`,
        [...range, AI_SERVICES],
      ),
      select("SELECT COALESCE(SUM(estimated_cost), 0) AS total FROM messages WHERE role = 'model'", []),
      select("SELECT COALESCE(SUM(net_cost), 0) AS total, MAX(cost_date) AS last FROM gcp_daily_costs WHERE LOWER(service_description) NOT REGEXP ?", [AI_SERVICES]),
    ]);

    // La misma corrección que Estadísticas y el Resumen.
    const multiplier = getCostMultiplier();
    const report = buildReport(
      year,
      weeks,
      usage.map((r) => ({
        week: String(r.week).slice(0, 10),
        clientId: r.client_id,
        client: r.client,
        internal: Boolean(r.is_internal),
        projectId: r.project_id,
        project: r.project,
        userId: r.user_id,
        user: r.user,
        kind: r.kind,
        cost: Number(r.cost) * multiplier,
        count: Number(r.n),
      })),
      new Map(infra.map((r) => [String(r.week).slice(0, 10), Number(r.cost)])),
    );

    return NextResponse.json({
      ...report,
      // Desde siempre, para el saldo.
      spent: Number(spent[0].total) * multiplier + Number(infraSpent[0].total),
      // Hasta qué día hay costos de Google cargados.
      infraUntil: infraSpent[0].last ? String(infraSpent[0].last).slice(0, 10) : null,
    });
  } catch (error) {
    console.error("Error en el reporte semanal:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
