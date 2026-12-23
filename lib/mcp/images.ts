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
import { IMAGE_ASPECTS, IMAGE_SIZES, nearestAspect, type ImageSettings } from "./inherit";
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

/** Proporción real de una imagen de nuestro bucket; undefined si no se puede leer. */
export async function measureAspect(url: string): Promise<string | undefined> {
  try {
    // autoOrient: las fotos de teléfono vienen giradas por EXIF.
    const { autoOrient } = await sharp((await downloadOwn(url)).buffer).metadata();
    return nearestAspect(autoOrient.width / autoOrient.height, IMAGE_ASPECTS);
  } catch {
    return undefined;
  }
}

/**
 * Con qué se hizo una referencia (`url`: la ya importada). De una foto subida o
 * de internet solo se conoce su proporción.
 */
export async function referenceSettings(user: McpUser, ref: string, url: string): Promise<ImageSettings> {
  const value = ref.trim();
  const id = /^#?\d+$/.test(value) ? Number(value.replace("#", "")) : null;
  // Lo generado se guarda como …/generated/<conversación>_<…>.
  const conversationId = id ? null : Number(/\/generated\/(\d+)_/.exec(url)?.[1]) || null;
  if (id || conversationId) {
    const [rows] = await pool.execute<(RowDataPacket & { conversation_id: number; model_id: number; image_aspect_ratio: string | null; image_size: string | null })[]>(
      `SELECT conversation_id, model_id, image_aspect_ratio, image_size FROM messages
        WHERE ${id ? "id = ?" : "conversation_id = ? AND image_url = ?"} AND model_id IS NOT NULL AND deleted_at IS NULL ORDER BY id LIMIT 1`,
      id ? [id] : [conversationId, url],
    );
    // Sin acceso a la conversación no se dice con qué se hizo.
    if (rows[0] && await getConversation(user, rows[0].conversation_id).then(() => true, () => false)) {
      const { model_id, image_aspect_ratio: aspect, image_size: size } = rows[0];
      return {
        model_id,
        aspect: IMAGE_ASPECTS.find((a) => a === aspect) ?? await measureAspect(url),
        resolution: IMAGE_SIZES.find((s) => s === size),
      };
    }
  }
  return { model_id: null, aspect: await measureAspect(url) };
}

const UPLOADS_HOURS = 24;

/** Fotos que el usuario subió hace poco desde la app ("Subir referencia", canvas…). */
export async function recentUploads(user: McpUser) {
  const [rows] = await pool.execute<(RowDataPacket & { image_url: string; original_filename: string | null; project_id: number; minutes: number })[]>(
    `SELECT image_url, original_filename, project_id, TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS minutes FROM project_uploads
      WHERE user_id = ? AND created_at > NOW() - INTERVAL ${UPLOADS_HOURS} HOUR ORDER BY id DESC LIMIT 10`,
    [user.id],
  );
  return rows.map((r) => ({ archivo: r.original_filename, url: r.image_url, proyecto_id: r.project_id, subida_hace_minutos: r.minutes }));
}

export async function downloadOwn(url: string): Promise<{ buffer: Buffer; mimeType: string }> {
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
