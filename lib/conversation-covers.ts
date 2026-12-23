// Portada de una conversación: su última imagen generada o, si no tiene, su
// último video. Los canvas también guardan sus generaciones en `messages`.

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";

export interface ConversationCover {
  image: string | null;
  video: string | null;
}

interface CoverRow extends RowDataPacket {
  conversation_id: number;
  url: string;
}

async function latest(column: "image_url" | "video_url", ids: number[]): Promise<CoverRow[]> {
  if (ids.length === 0) return [];
  const [rows] = await pool.query<CoverRow[]>(
    `SELECT m.conversation_id, m.${column} AS url
       FROM messages m
       JOIN (SELECT MAX(id) AS id
               FROM messages
              WHERE conversation_id IN (?) AND role = 'model'
                AND deleted_at IS NULL AND ${column} IS NOT NULL
              GROUP BY conversation_id) x ON x.id = m.id`,
    [ids],
  );
  return rows;
}

export async function getConversationCovers(ids: number[]): Promise<Record<number, ConversationCover>> {
  const covers: Record<number, ConversationCover> = {};
  for (const r of await latest("image_url", ids)) covers[r.conversation_id] = { image: r.url, video: null };
  // El video solo hace falta donde no hay imagen.
  for (const r of await latest("video_url", ids.filter((id) => !covers[id]))) {
    covers[r.conversation_id] = { image: null, video: r.url };
  }
  return covers;
}
