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
