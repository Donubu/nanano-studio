// Guardas para las rutas de la API: devuelven la respuesta de rechazo, o null
// si la persona puede seguir. Toda ruta que lea o escriba en una conversación,
// un mensaje o un canvas usa una de estas.

import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { canvasWriteBlock } from "@/lib/collaboration/editor-lock";
import pool from "@/lib/db";
import { canReadConversation } from "@/lib/project-access";

interface SessionUser {
  id?: string | number | null;
  role?: string | null;
}

const notFound = (error: string) => NextResponse.json({ error }, { status: 404 });

/** Conversaciones: todas, menos las de proyectos personales de otra persona. */
export async function denyConversation(user: SessionUser, conversationId: number | string): Promise<NextResponse | null> {
  return (await canReadConversation(user, conversationId)) ? null : notFound("Conversación no encontrada");
}

/** Mensajes: la misma regla de su conversación. */
export async function denyMessage(user: SessionUser, messageId: number | string): Promise<NextResponse | null> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT conversation_id FROM messages WHERE id = ?", [messageId]);
  if (!rows[0] || !(await canReadConversation(user, rows[0].conversation_id))) return notFound("Mensaje no encontrado");
  return null;
}

/** Trabajo de video de Topaz: la regla del mensaje que mejora. */
export async function denyTopazVideo(user: SessionUser, requestId: string): Promise<NextResponse | null> {
  const [rows] = await pool.execute<RowDataPacket[]>("SELECT message_id FROM topaz_video_edits WHERE topaz_request_id = ?", [requestId]);
  return rows[0] ? denyMessage(user, rows[0].message_id) : notFound("Request no encontrado");
}

/** Cambios en un canvas: además hay que tener el turno para editar. */
export async function denyCanvasEdit(user: SessionUser, conversationId: number | string): Promise<NextResponse | null> {
  return (await denyConversation(user, conversationId)) ?? denyCanvasTurn(user, conversationId);
}

export function denyCanvasTurn(user: SessionUser, conversationId: number | string): NextResponse | null {
  const editorName = canvasWriteBlock(Number(conversationId), Number(user.id));
  if (editorName === null) return null;
  return NextResponse.json(
    { error: `${editorName} está editando este canvas. Solo puede editar una persona a la vez.`, code: "CANVAS_LOCKED" },
    { status: 423 },
  );
}
