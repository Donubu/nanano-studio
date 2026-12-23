import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { getConversationCovers } from "@/lib/conversation-covers";

// GET - Últimos trabajos del usuario (los propios, también para un admin), con
// su portada. ?type=canvas filtra por tipo; ?limit= hasta 48.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    const params = new URL(request.url).searchParams;
    const limit = Math.min(48, Math.max(1, Number(params.get("limit")) || 8));
    const onlyCanvas = params.get("type") === "canvas";
    const isAdmin = session.user.role === "admin";

    // Misma visibilidad de proyectos que GET /api/projects.
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.title, c.updated_at, c.project_id,
              IF(c.generation_type = 'audio' AND c.audio_tts_engine = 'chirp', 'audio_hd', c.generation_type) AS generation_type,
              p.title AS project_title, p.client_id, cl.name AS client_name
         FROM conversations c
         JOIN projects p ON p.id = c.project_id
         LEFT JOIN clients cl ON cl.id = p.client_id
        WHERE c.user_id = ? AND c.deleted_at IS NULL
          ${onlyCanvas ? "AND c.generation_type = 'canvas'" : ""}
          ${isAdmin ? "" : "AND (p.hidden = 0 OR (p.is_personal = 1 AND p.owner_user_id = ?))"}
        ORDER BY c.updated_at DESC
        LIMIT ?`,
      isAdmin ? [session.user.id, limit] : [session.user.id, session.user.id, limit],
    );
    const covers = await getConversationCovers(rows.map((r) => r.id));
    return NextResponse.json(rows.map((r) => ({ ...r, cover: covers[r.id] ?? null })));
  } catch (error) {
    console.error("Error obteniendo trabajos recientes:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
