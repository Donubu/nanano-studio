import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { getConversationCovers } from "@/lib/conversation-covers";

// GET - Portadas de las conversaciones del proyecto: { [conversationId]: {image, video} }.
// ?archived=true para las archivadas.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    const projectId = Number((await params).id);
    if (!Number.isInteger(projectId)) {
      return NextResponse.json({ error: "Proyecto inválido" }, { status: 400 });
    }
    // Misma visibilidad que GET /api/projects.
    if (session.user.role !== "admin") {
      const [visible] = await pool.execute<RowDataPacket[]>(
        "SELECT id FROM projects WHERE id = ? AND (hidden = 0 OR (is_personal = 1 AND owner_user_id = ?))",
        [projectId, session.user.id],
      );
      if (visible.length === 0) {
        return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 });
      }
    }
    const archived = new URL(request.url).searchParams.get("archived") === "true";
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT id FROM conversations WHERE project_id = ? AND deleted_at IS ${archived ? "NOT NULL" : "NULL"}`,
      [projectId],
    );
    return NextResponse.json(await getConversationCovers(rows.map((r) => r.id)));
  } catch (error) {
    console.error("Error obteniendo portadas:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
