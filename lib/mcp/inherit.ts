// Lo que una generación conserva de aquella en la que se basa. Regla única: lo
// que el usuario pide manda; lo que no dijo sale de la original, no de los
// valores por defecto (así un ajuste no cambia de formato, voz ni modelo solo).

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { getVideoCapabilities } from "@/components/canvas/lib/video-capabilities";
import { getConversation } from "./access";
import { AppError } from "./app-client";
import type { CanvasOp } from "./canvas";
import type { VideoRequest } from "./generate";
import type { McpUser } from "./oauth";
import type { ModelOption } from "./resolve";

export const IMAGE_ASPECTS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"] as const;
export const IMAGE_SIZES = ["1K", "2K", "4K"] as const;

const ratioOf = (aspect: string): number => {
  const [w, h] = aspect.split(":").map(Number);
  return w > 0 && h > 0 ? w / h : NaN;
};

/** La proporción admitida más parecida a ancho/alto. */
export function nearestAspect(ratio: number, options: readonly string[]): string | undefined {
  if (!(ratio > 0)) return undefined;
  const distance = (o: string) => Math.abs(Math.log(ratioOf(o) / ratio));
  return options.filter((o) => ratioOf(o) > 0).sort((a, b) => distance(a) - distance(b))[0];
}

/** Proporción de `aspect` llevada a lo que admite el modelo de video. */
export function videoAspectFor(model: ModelOption, aspect: string | undefined): string | undefined {
  return aspect ? nearestAspect(ratioOf(aspect), getVideoCapabilities(model).aspectRatios) : undefined;
}

export interface ImageSettings {
  model_id: number | null;
  aspect?: string;
  resolution?: string;
}

/**
 * De varias referencias, la que manda es la primera generada en Puerto Studio
 * (la que se ajusta); si todas son fotos, la primera.
 */
export function baseReference(refs: ImageSettings[]): ImageSettings | undefined {
  return refs.find((r) => r.model_id !== null) ?? refs[0];
}

// --- Resultado anterior (basado_en) ---

export interface PreviousResult {
  id: number;
  content_type: string;
  model_id: number | null;
  video_aspect_ratio: string | null;
  video_duration: number | null;
  video_has_audio: number | null;
  audio_voice_config: string | null;
  music_config: unknown;
  request_data: string | null;
}

export function parseJson(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(value ?? ""));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export async function loadPrevious(user: McpUser, id: number, type: "video" | "audio" | "music", what: string): Promise<PreviousResult> {
  const [rows] = await pool.execute<(RowDataPacket & PreviousResult & { conversation_id: number })[]>(
    `SELECT id, conversation_id, content_type, model_id, video_aspect_ratio, video_duration, video_has_audio, audio_voice_config, music_config, request_data
       FROM messages WHERE id = ? AND role = 'model' AND status = 'completed' AND deleted_at IS NULL`,
    [id],
  );
  if (!rows[0]) throw new AppError(`No existe el resultado ${id}.`);
  await getConversation(user, rows[0].conversation_id);
  if (rows[0].content_type !== type) throw new AppError(`El resultado ${id} no es ${what}.`);
  return rows[0];
}

/** Lo pedido completado con lo del video anterior. Las imágenes ya son URLs nuestras. */
export function inheritVideo(asked: VideoRequest, prev: PreviousResult, notes: string[]): VideoRequest {
  const saved = parseJson(prev.request_data) as Partial<VideoRequest>;
  if (!prev.request_data) {
    notes.push(`Del video ${prev.id} se conservan modelo, duración, proporción y audio; no quedó guardado con qué imágenes ni resolución se hizo. Si partía de una imagen, hay que indicarla.`);
  }
  const ownImages = Boolean(asked.firstFrame || asked.lastFrame || asked.references.length);
  return {
    duration: asked.duration ?? prev.video_duration ?? undefined,
    aspectRatio: asked.aspectRatio ?? prev.video_aspect_ratio ?? undefined,
    resolution: asked.resolution ?? saved.resolution,
    audio: asked.audio ?? (prev.video_has_audio === null ? undefined : Boolean(prev.video_has_audio)),
    negativePrompt: asked.negativePrompt ?? saved.negativePrompt,
    // Imágenes nuevas reemplazan a las anteriores: mezclarlas no siempre es válido.
    firstFrame: ownImages ? asked.firstFrame : saved.firstFrame,
    lastFrame: ownImages ? asked.lastFrame : saved.lastFrame,
    references: ownImages ? asked.references : saved.references ?? [],
  };
}

// --- Canvas ---

interface CanvasNodeLike {
  id: string;
  type?: string;
  data: Record<string, unknown>;
}

const IMAGE_SOURCES = new Set(["image", "static-image"]);

/**
 * Nodos nuevos de imagen o video que parten de una imagen: toman de ella lo que
 * la op no dice (proporción; y si es imagen, también resolución y modelo).
 * `measured`: proporción real de las imágenes estáticas, por URL.
 */
export function inheritCanvasOps(
  ops: CanvasOp[],
  nodes: CanvasNodeLike[],
  measured: ReadonlyMap<string, string>,
  models: { image: ModelOption[]; video: ModelOption[] },
): CanvasOp[] {
  const out = ops.map((op) => ({ ...op }));
  const byRef = new Map(out.filter((op) => op.op === "add_node" && op.ref).map((op) => [op.ref!.trim(), op]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const updates = new Map(out.filter((op) => op.op === "update_node" && op.node).map((op) => [op.node!.trim(), op]));
  // Un preset conectado (params-image / params-video) define los ajustes del nodo.
  const typeOf = (key: string) => byRef.get(key)?.node_type ?? byId.get(key)?.type ?? "";
  const incoming = (key: string) => out.filter((op) => op.op === "connect" && op.to?.trim() === key && op.from).map((op) => ({ from: op.from!.trim(), input: op.input }));
  const done = new Set<string>();

  const settingsOf = (key: string): { aspect?: string; resolution?: string; modelId?: number } => {
    const op = byRef.get(key);
    if (op) {
      if (op.node_type === "static-image") return { aspect: measured.get(op.image_urls?.[0] ?? "") };
      complete(key);
      return { aspect: op.aspect_ratio, resolution: op.resolution, modelId: op.model_id };
    }
    const data = byId.get(key)?.data ?? {};
    if (byId.get(key)?.type === "static-image") return { aspect: measured.get(updates.get(key)?.image_urls?.[0] ?? String(data.imageUrl ?? "")) };
    const change = updates.get(key);
    return {
      aspect: change?.aspect_ratio ?? (data.aspectRatio as string | undefined),
      resolution: change?.resolution ?? (data.resolution as string | undefined),
      modelId: change?.model_id ?? (data.modelId as number | undefined),
    };
  };

  function complete(key: string): void {
    const op = byRef.get(key);
    if (!op || done.has(key)) return;
    done.add(key); // antes de seguir: corta los ciclos
    if (op.node_type !== "image" && op.node_type !== "video") return;
    const links = incoming(key);
    if (links.some((l) => typeOf(l.from).startsWith("params-"))) return;
    const images = links.filter((l) => IMAGE_SOURCES.has(typeOf(l.from)));
    const source = images.find((l) => l.input === "first_frame") ?? images.find((l) => typeOf(l.from) === "image") ?? images[0];
    if (!source) return;
    const from = settingsOf(source.from);
    if (op.node_type === "image") {
      op.aspect_ratio ??= from.aspect;
      op.resolution ??= from.resolution;
      if (models.image.some((m) => m.id === from.modelId)) op.model_id ??= from.modelId;
    } else if (!op.aspect_ratio) {
      const model = models.video.find((m) => m.id === op.model_id) ?? models.video.find((m) => m.is_default) ?? models.video[0];
      if (model) op.aspect_ratio = videoAspectFor(model, from.aspect);
    }
  }

  for (const key of byRef.keys()) complete(key);
  return out;
}

/** URLs de las imágenes estáticas de las que podría depender un nodo nuevo. */
export function staticImageUrls(ops: CanvasOp[], nodes: CanvasNodeLike[]): string[] {
  const urls = new Set<string>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const op of ops) {
    if (op.image_urls?.[0]) urls.add(op.image_urls[0]);
    const node = op.op === "connect" ? byId.get(op.from?.trim() ?? "") : undefined;
    if (node?.type === "static-image" && node.data.imageUrl) urls.add(String(node.data.imageUrl));
  }
  return [...urls];
}
