import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { getCostMultiplier } from "@/lib/cost-calculator";
import pool from "@/lib/db";
import { generateSlug } from "@/lib/mcp/slug";

type Param = string | number;
const TYPES: Record<string, string[]> = {
  text: ["text"],
  image: ["image"],
  video: ["video"],
  audio: ["audio", "audio_hd"],
  music: ["music"],
  full: ["full"],
  canvas: ["canvas"],
};
const FROM = `
  FROM conversations c
  LEFT JOIN projects p ON p.id = c.project_id
  LEFT JOIN clients cl ON cl.id = p.client_id
  LEFT JOIN users u ON u.id = c.user_id`;

// GET - Conversaciones de toda la plataforma (solo administradores).
// Filtros: type, project_id, client_id, user_id, search y archived=true (solo las archivadas).
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "Solo administradores" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(Math.trunc(Number(searchParams.get("limit"))) || 50, 1), 200);
    const offset = Math.max(Math.trunc(Number(searchParams.get("offset"))) || 0, 0);

    const where = [`c.deleted_at IS ${searchParams.get("archived") === "true" ? "NOT NULL" : "NULL"}`];
    const params: Param[] = [];
    const types = TYPES[searchParams.get("type") ?? ""];
    if (types) {
      where.push(`c.generation_type IN (${types.map(() => "?").join(", ")})`);
      params.push(...types);
    }
    for (const [name, column] of [["project_id", "c.project_id"], ["client_id", "p.client_id"], ["user_id", "c.user_id"]]) {
      const id = Number(searchParams.get(name));
      if (id) {
        where.push(`${column} = ?`);
        params.push(id);
      }
    }
    const search = searchParams.get("search")?.trim();
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      where.push("(c.title LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR p.title LIKE ?)");
      params.push(like, like, like, like);
    }
    const filter = `${FROM} WHERE ${where.join(" AND ")}`;
    const select = async (sql: string, values: Param[] = []) => (await pool.query<RowDataPacket[]>(sql, values))[0];

    const [rows, total, projects, clients, users] = await Promise.all([
      select(
        `SELECT c.id, c.title, c.generation_type, c.project_id, p.title AS project, cl.name AS client, COALESCE(u.name, u.email) AS user,
                c.created_at, c.updated_at, c.deleted_at
         ${filter} ORDER BY c.updated_at DESC, c.id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset],
      ),
      select(`SELECT COUNT(*) AS n ${filter}`, params),
      select(`SELECT p.id, p.title AS name, p.client_id, cl.name AS client FROM projects p LEFT JOIN clients cl ON cl.id = p.client_id
              ORDER BY cl.name IS NULL, cl.name, p.title`),
      select("SELECT id, name FROM clients ORDER BY name"),
      select("SELECT id, COALESCE(name, email) AS name FROM users ORDER BY 2"),
    ]);

    // Mensajes, piezas y costo solo de las conversaciones de esta página.
    const ids = rows.map((r) => Number(r.id));
    const stats = ids.length
      ? await select(
          `SELECT conversation_id, COALESCE(SUM(deleted_at IS NULL), 0) AS messages, COALESCE(SUM(estimated_cost), 0) AS cost,
                  COALESCE(SUM(deleted_at IS NULL AND role = 'model' AND COALESCE(NULLIF(image_url, ''), NULLIF(video_url, ''), NULLIF(audio_url, ''), NULLIF(music_url, '')) IS NOT NULL), 0) AS pieces
           FROM messages WHERE conversation_id IN (${ids.map(() => "?").join(", ")}) GROUP BY conversation_id`,
          ids,
        )
      : [];
    const byId = new Map(stats.map((s) => [Number(s.conversation_id), s]));
    const multiplier = getCostMultiplier();

    return NextResponse.json({
      data: rows.map((r) => {
        const s = byId.get(Number(r.id));
        return {
          id: r.id,
          title: r.title,
          type: r.generation_type,
          projectId: r.project_id,
          project: r.project,
          client: r.client,
          user: r.user,
          messages: Number(s?.messages ?? 0),
          pieces: Number(s?.pieces ?? 0),
          cost: Number(s?.cost ?? 0) * multiplier,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          archivedAt: r.deleted_at,
          // Sin cliente o archivada, la app no tiene un enlace directo.
          href: r.client && r.project && !r.deleted_at ? `/${generateSlug(r.client)}/${generateSlug(r.project)}/conversation/${r.id}` : null,
        };
      }),
      total: Number(total[0].n),
      offset,
      filters: { projects, clients, users },
    });
  } catch (error) {
    console.error("Error al obtener conversaciones:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
