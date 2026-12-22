// Imágenes de entrada y salida del MCP: importar referencias a nuestro bucket
// y achicar resultados para que Claude los vea.

import { randomBytes } from "crypto";
import type { RowDataPacket } from "mysql2";
import sharp from "sharp";
import pool from "@/lib/db";
import { isOwnStorageUrl, uploadToS3 } from "@/lib/s3";
import { fetchPublicImage } from "@/lib/production/brand-pieces";
import { getConversation } from "./access";
import { AppError } from "./app-client";
import type { McpUser } from "./oauth";

const MAX_OWN_BYTES = 40 * 1024 * 1024;
const PREVIEW_SIDE = 1024;
const KEEP_FORMATS: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function imageOfMessage(user: McpUser, messageId: number): Promise<string> {
  const [rows] = await pool.execute<(RowDataPacket & { conversation_id: number; image_url: string | null })[]>(
    "SELECT conversation_id, image_url FROM messages WHERE id = ? AND deleted_at IS NULL",
    [messageId],
  );
  if (!rows[0]) throw new AppError(`No existe el resultado ${messageId}.`);
  await getConversation(user, rows[0].conversation_id);
  if (!rows[0].image_url) throw new AppError(`El resultado ${messageId} no es una imagen.`);
  return rows[0].image_url;
}

/**
 * URL en nuestro bucket para una referencia: id de un resultado, imagen de
 * Puerto Studio, o una imagen pública de internet (se descarga y se guarda;
 * los proveedores solo reciben archivos nuestros).
 */
export async function importReference(user: McpUser, ref: string): Promise<string> {
  const value = ref.trim();
  if (/^#?\d+$/.test(value)) return imageOfMessage(user, Number(value.replace("#", "")));
  if (isOwnStorageUrl(value)) return value;
  if (!/^https:\/\//i.test(value)) throw new AppError(`Referencia no válida: "${value.slice(0, 80)}". Usa una URL https o el id de un resultado.`);
  try {
    const original = await fetchPublicImage(value);
    const image = sharp(original);
    const format = (await image.metadata()).format ?? "";
    const mime = KEEP_FORMATS[format];
    const buffer = mime ? original : await image.png().toBuffer();
    const type = mime ?? "image/png";
    const name = `mcp_${Date.now()}_${randomBytes(4).toString("hex")}.${type.split("/")[1]}`;
    return (await uploadToS3(buffer, name, type, "uploads")).url;
  } catch (err) {
    throw new AppError(`No pude traer la imagen ${value.slice(0, 120)}: ${err instanceof Error ? err.message : "error desconocido"}`);
  }
}

async function downloadOwn(url: string): Promise<{ buffer: Buffer; mimeType: string }> {
  if (!isOwnStorageUrl(url)) throw new AppError("Solo se pueden abrir archivos guardados en Puerto Studio.");
  const res = await fetch(url, { cache: "no-store", redirect: "error" });
  if (!res.ok) throw new AppError(`No se pudo descargar el archivo (HTTP ${res.status}).`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_OWN_BYTES) throw new AppError("El archivo es demasiado pesado.");
  return { buffer: Buffer.from(await res.arrayBuffer()), mimeType: (res.headers.get("content-type") || "application/octet-stream").split(";")[0] };
}

export async function toDataUrl(url: string): Promise<string> {
  const { buffer, mimeType } = await downloadOwn(url);
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

export async function previewImage(user: McpUser, ref: string): Promise<{ data: string; mimeType: string }> {
  const url = /^#?\d+$/.test(ref.trim()) ? await imageOfMessage(user, Number(ref.trim().replace("#", ""))) : ref.trim();
  const { buffer } = await downloadOwn(url);
  const small = await sharp(buffer).resize(PREVIEW_SIDE, PREVIEW_SIDE, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  return { data: small.toString("base64"), mimeType: "image/jpeg" };
}
