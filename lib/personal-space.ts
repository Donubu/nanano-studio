import pool from "@/lib/db";
import { RowDataPacket, ResultSetHeader } from "mysql2";

/**
 * Create a personal space for a user:
 * 1. Find the internal client
 * 2. Create a hidden project under the internal client
 * 3. Assign the user to the project
 *
 * Returns the new project ID, or null if already exists.
 * Throws if no internal client found.
 */
export async function createPersonalSpace(userId: number, userName: string): Promise<number | null> {
  // Check if user already has a personal project
  const [existing] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM projects WHERE is_personal = 1 AND owner_user_id = ?",
    [userId]
  );
  if (existing.length > 0) {
    return null; // already has one
  }

  // Find internal client
  const [internalClients] = await pool.execute<RowDataPacket[]>(
    "SELECT id FROM clients WHERE is_internal = 1 LIMIT 1"
  );
  if (internalClients.length === 0) {
    throw new Error("No se ha configurado un cliente interno. Marca un cliente como 'Interno' primero.");
  }
  const internalClientId = internalClients[0].id;

  // Create hidden personal project
  const projectTitle = userName || `Usuario ${userId}`;
  const [result] = await pool.execute<ResultSetHeader>(
    "INSERT INTO projects (title, client_id, status, hidden, is_personal, owner_user_id) VALUES (?, ?, 'active', 1, 1, ?)",
    [projectTitle, internalClientId, userId]
  );
  const projectId = result.insertId;

  // Assign user to project
  await pool.execute<ResultSetHeader>(
    "INSERT INTO project_users (project_id, user_id, role) VALUES (?, ?, 'member') ON DUPLICATE KEY UPDATE role = 'member'",
    [projectId, userId]
  );

  return projectId;
}
