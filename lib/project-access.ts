import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";

/** Proyecto que la persona ve en su lista (misma regla que GET /api/projects), o null. */
export async function accessibleProject(
  user: { id?: string | number | null; role?: string | null },
  projectId: number,
): Promise<{ id: number; clientId: number | null } | null> {
  if (!Number.isInteger(projectId)) return null;
  const isAdmin = user.role === "admin";
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT p.id, p.client_id FROM projects p
     WHERE p.id = ? ${isAdmin ? "" : "AND (p.hidden = 0 OR (p.is_personal = 1 AND p.owner_user_id = ?))"}`,
    isAdmin ? [projectId] : [projectId, Number(user.id)],
  );
  return rows[0] ? { id: rows[0].id, clientId: rows[0].client_id } : null;
}

/**
 * Todos ven los trabajos de todos los proyectos, menos los de proyectos
 * personales (o con proyecto oculto) de otra persona. Las propias, siempre.
 */
export async function canReadConversation(
  user: { id?: string | number | null; role?: string | null },
  conversationId: number | string,
): Promise<boolean> {
  if (user.role === "admin") return true;
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT 1 FROM conversations c LEFT JOIN projects p ON p.id = c.project_id
     WHERE c.id = ? AND ${READABLE_CONVERSATION_SQL}`,
    [conversationId, Number(user.id), Number(user.id)],
  );
  return rows.length > 0;
}

/** Misma regla para listados: `conversations c LEFT JOIN projects p`; parámetros: id del usuario, dos veces. */
export const READABLE_CONVERSATION_SQL = "(c.user_id = ? OR p.hidden = 0 OR (p.is_personal = 1 AND p.owner_user_id = ?))";
