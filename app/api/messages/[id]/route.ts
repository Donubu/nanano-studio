import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { denyMessage } from "@/lib/access-guard";
import { RowDataPacket, ResultSetHeader } from "mysql2";

interface MessageRow extends RowDataPacket {
  id: number;
  conversation_id: number;
  project_id: number | null;
  user_id: number;
  role: "user" | "model";
  content: string | null;
  deleted_at: string | null;
}

interface UserMessageContentRow extends RowDataPacket {
  content: string | null;
}

// GET - Get a single message
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;
    const denied = await denyMessage(session.user, id);
    if (denied) return denied;

    const [messages] = await pool.execute<MessageRow[]>(`
      SELECT m.*, c.project_id, c.user_id
      FROM messages m
      JOIN conversations c ON m.conversation_id = c.id
      WHERE m.id = ?
    `, [id]);

    if (messages.length === 0) {
      return NextResponse.json({ error: "Mensaje no encontrado" }, { status: 404 });
    }

    const message = messages[0];

    // For a model message whose own `content` is empty (image / video
    // generations store the prompt only on the preceding user message),
    // resolve the most recent user message in the same conversation that
    // came before this one and expose it as `prompt_content`. The
    // /api/conversations/[id]/generations endpoint applies the same rule —
    // we mirror it here so single-message consumers (canvas viewer, etc.)
    // can recover the prompt without a second round-trip.
    //
    // `user_prompt` se expone SIEMPRE (cuando existe el user message previo)
    // como un campo separado, útil para mostrar prompt + respuesta lado a lado
    // sin tener que adivinar si `prompt_content` es la respuesta o el prompt.
    let promptContent: string | null = message.content;
    let userPrompt: string | null = null;
    if (message.role === "model") {
      const [userMsgs] = await pool.execute<UserMessageContentRow[]>(
        `SELECT content FROM messages
         WHERE conversation_id = ? AND role = 'user' AND id < ?
         ORDER BY id DESC LIMIT 1`,
        [message.conversation_id, message.id]
      );
      if (userMsgs.length > 0 && userMsgs[0].content) {
        userPrompt = userMsgs[0].content;
        if (!message.content || !String(message.content).trim()) {
          promptContent = userMsgs[0].content;
        }
      }
    }

    return NextResponse.json({
      ...message,
      prompt_content: promptContent,
      user_prompt: userPrompt,
    });
  } catch (error) {
    console.error("Error fetching message:", error);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}

// DELETE - Soft delete a message
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;
    const denied = await denyMessage(session.user, id);
    if (denied) return denied;

    // Verify user has access to message
    const [messages] = await pool.execute<MessageRow[]>(`
      SELECT m.id, m.conversation_id, c.project_id, c.user_id, m.deleted_at
      FROM messages m
      JOIN conversations c ON m.conversation_id = c.id
      WHERE m.id = ?
    `, [id]);

    if (messages.length === 0) {
      return NextResponse.json({ error: "Mensaje no encontrado" }, { status: 404 });
    }

    const message = messages[0];

    // Idempotente: si ya estaba borrado, respondemos OK para que el frontend
    // pueda quitarlo de la vista sin trabarse en un loop de 400.
    if (message.deleted_at) {
      return NextResponse.json({ success: true, alreadyDeleted: true });
    }

    // Soft delete
    await pool.execute<ResultSetHeader>(
      "UPDATE messages SET deleted_at = NOW() WHERE id = ?",
      [id]
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting message:", error);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}

// PATCH - Restore a soft-deleted message
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;
    const denied = await denyMessage(session.user, id);
    if (denied) return denied;
    const body = await request.json();
    const { action } = body;

    if (action === "hide_from_gallery") {
      await pool.execute<ResultSetHeader>(
        "UPDATE messages SET ignore_in_context = 1 WHERE id = ?",
        [id]
      );
      return NextResponse.json({ success: true });
    }

    if (action !== "restore") {
      return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
    }

    // Verify user has access to message
    const [messages] = await pool.execute<MessageRow[]>(`
      SELECT m.id, m.conversation_id, c.project_id, c.user_id, m.deleted_at
      FROM messages m
      JOIN conversations c ON m.conversation_id = c.id
      WHERE m.id = ?
    `, [id]);

    if (messages.length === 0) {
      return NextResponse.json({ error: "Mensaje no encontrado" }, { status: 404 });
    }

    const message = messages[0];

    // Check if not deleted
    if (!message.deleted_at) {
      return NextResponse.json({ error: "El mensaje no está eliminado" }, { status: 400 });
    }

    // Restore
    await pool.execute<ResultSetHeader>(
      "UPDATE messages SET deleted_at = NULL WHERE id = ?",
      [id]
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error restoring message:", error);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}
