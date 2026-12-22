// Generaciones sueltas (conversaciones de texto, imagen, video, audio, música
// y Estudio). Cada ítem llama al mismo endpoint que usa la app y espera su
// stream hasta el final.

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { isNanoBananaModelId } from "@/lib/image-model-family";
import { guessImageMime, readHttpError, readSseEvents } from "@/components/canvas/lib/execution-core";
import { getVideoCapabilities, reconcileVideoSettings, veoForcesEightSeconds } from "@/components/canvas/lib/video-capabilities";
import type { AppClient } from "./app-client";
import type { JobItem } from "./jobs";
import type { ModelOption } from "./resolve";

interface MessageRow extends RowDataPacket {
  id: number;
  status: string;
  content_type: string;
  content: string;
  image_url: string | null;
  video_url: string | null;
  audio_url: string | null;
  music_url: string | null;
  estimated_cost: string | null;
}

/** Llama al endpoint, sigue el stream y devuelve el resultado guardado. */
async function generateMessage(app: AppClient, conversationId: number, endpoint: "stream" | "imagen" | "video" | "audio" | "music", body: unknown): Promise<Partial<JobItem>> {
  const res = await app.generate(conversationId, `/api/conversations/${conversationId}/messages/${endpoint}`, JSON.stringify(body));
  if (!res.ok) throw new Error((await readHttpError(res)).detail);
  let userMessageId: number | undefined;
  let messageId: number | undefined;
  let failure: string | undefined;
  await readSseEvents(res, (e) => {
    if (e.type === "user_message") userMessageId = e.id;
    else if (e.type === "placeholders") messageId = e.ids?.[0];
    else if (e.type === "complete" || e.type === "saved") messageId = e.messageId ?? e.id ?? messageId;
    else if (e.type === "error") failure = e.message || "La generación falló";
  });
  if (failure) throw new Error(failure);
  if (!messageId) throw new Error("La generación terminó sin entregar un resultado");
  const [rows] = await pool.execute<MessageRow[]>(
    "SELECT id, status, content_type, content, image_url, video_url, audio_url, music_url, estimated_cost FROM messages WHERE id = ? AND conversation_id = ?",
    [messageId, conversationId],
  );
  const m = rows[0];
  if (!m || m.status === "error" || m.content_type === "error") throw new Error(m?.content || "La generación falló");
  if (userMessageId) {
    // Con varias en paralelo, el prompt ya no se deduce por orden de id.
    await pool.execute("UPDATE messages SET prompt_message_id = ? WHERE id = ?", [userMessageId, messageId]);
  }
  const url = m.video_url ?? m.image_url ?? m.audio_url ?? m.music_url ?? undefined;
  if (endpoint !== "stream" && !url) throw new Error("La generación terminó sin archivo");
  return { message_id: m.id, url, ...(m.content_type === "text" ? { text: m.content } : {}), cost_usd: Number(m.estimated_cost) || 0 };
}

export async function generateText(app: AppClient, conversationId: number, p: {
  prompt: string;
  model: ModelOption;
  studio: boolean;
  thinking?: string;
  googleSearch?: boolean;
  references: string[];
}): Promise<Partial<JobItem>> {
  const r = await generateMessage(app, conversationId, "stream", {
    content: p.prompt,
    selected_model_id: p.model.id,
    generation_type_override: "text",
    // En Estudio cada texto es independiente; en un chat va con su historial.
    no_context: p.studio,
    ...(p.thinking ? { thinking_level: p.thinking } : {}),
    ...(p.googleSearch ? { google_search_enabled: true } : {}),
    ...(p.references.length ? { files: referenceFiles(p.references) } : {}),
  });
  return r;
}

function referenceFiles(urls: string[]) {
  return urls.map((url, i) => ({ dataUrl: "", sourceUrl: url, url, mimeType: guessImageMime(url), name: `referencia-${i + 1}`, type: "image" }));
}

export async function generateImage(app: AppClient, conversationId: number, p: {
  prompt: string;
  model: ModelOption;
  aspectRatio: string;
  resolution: string;
  negativePrompt?: string;
  references: string[];
  studio: boolean;
}): Promise<Partial<JobItem>> {
  const files = p.references.length ? { files: referenceFiles(p.references) } : {};
  if (!isNanoBananaModelId(p.model.model_id)) {
    return generateMessage(app, conversationId, "imagen", {
      content: p.prompt,
      selected_model_id: p.model.id,
      generation_type_override: "image",
      imageSettings: { aspectRatio: p.aspectRatio, resolution: p.resolution, negativePrompt: p.negativePrompt, numberOfImages: 1 },
      ...files,
    });
  }
  // Nano Banana no crea su propio marcador: en Estudio se pone uno para que la
  // galería abierta muestre que se está generando.
  const placeholderPath = `/api/conversations/${conversationId}/messages/placeholder`;
  const placeholder = p.studio
    ? await app.json<{ ids: number[] }>(placeholderPath, { method: "POST", body: { type: "image", count: 1, aspectRatio: p.aspectRatio, size: p.resolution } })
    : null;
  try {
    const result = await generateMessage(app, conversationId, "stream", {
      content: p.negativePrompt ? `${p.prompt}\n\nEvita: ${p.negativePrompt}` : p.prompt,
      selected_model_id: p.model.id,
      generation_type_override: "image",
      no_context: true,
      imageSettings: { aspectRatio: p.aspectRatio, size: p.resolution, numberOfImages: 1 },
      ...files,
    });
    if (!result.url) throw new Error(`El modelo respondió con texto en vez de una imagen${result.text ? `: ${result.text.slice(0, 300)}` : ""}`);
    return result;
  } finally {
    if (placeholder) await app.json(placeholderPath, { method: "DELETE", body: { ids: placeholder.ids } }).catch(() => {});
  }
}

export interface VideoRequest {
  duration?: number;
  aspectRatio?: string;
  resolution?: string;
  audio?: boolean;
  negativePrompt?: string;
  firstFrame?: string;
  lastFrame?: string;
  references: string[];
}

/** Ajusta lo pedido a lo que admite el modelo y deja un aviso por cada cambio. */
export function planVideoSettings(model: ModelOption, v: VideoRequest, notes: string[]) {
  const caps = getVideoCapabilities(model);
  const wanted = { duration: v.duration ?? caps.defaultDuration, aspectRatio: v.aspectRatio ?? caps.defaultAspectRatio, resolution: v.resolution ?? caps.defaultResolution };
  const resolution = caps.resolutions.find((r) => r.toLowerCase() === wanted.resolution.toLowerCase()) ?? wanted.resolution;
  const settings = { ...wanted, resolution, ...reconcileVideoSettings({ ...wanted, resolution }, caps) };
  if (
    settings.duration !== 8 &&
    veoForcesEightSeconds(model, { resolution: settings.resolution, hasInterpolation: Boolean(v.firstFrame && v.lastFrame), hasReference: v.references.length > 0 })
  ) {
    settings.duration = 8;
  }
  const note = (text: string) => { if (!notes.includes(text)) notes.push(text); };
  if (v.duration !== undefined && caps.hasDurationControl === false) {
    note(`${model.display_name} decide la duración por su cuenta: pídela en el prompt ("un clip de ${v.duration} segundos").`);
  } else if (v.duration !== undefined && settings.duration !== v.duration) {
    note(`${model.display_name} no admite ${v.duration}s con esta configuración; queda en ${settings.duration}s.`);
  }
  if (v.aspectRatio && settings.aspectRatio !== v.aspectRatio) note(`${model.display_name} no admite ${v.aspectRatio}; queda en ${settings.aspectRatio}.`);
  if (v.resolution && settings.resolution.toLowerCase() !== v.resolution.toLowerCase()) note(`${model.display_name} no admite ${v.resolution}; queda en ${settings.resolution}.`);
  if (v.negativePrompt && caps.supportsNegativePrompt === false) note(`${model.display_name} no usa prompt negativo; se ignoró.`);
  if (caps.maxReferences && v.references.length > caps.maxReferences) note(`${model.display_name} usa hasta ${caps.maxReferences} referencias.`);
  return { ...settings, audioEnabled: caps.audioAlwaysOn ? true : (v.audio ?? true), negativePrompt: caps.supportsNegativePrompt === false ? undefined : v.negativePrompt };
}

export function generateVideo(app: AppClient, conversationId: number, prompt: string, model: ModelOption, settings: ReturnType<typeof planVideoSettings>, v: VideoRequest): Promise<Partial<JobItem>> {
  return generateMessage(app, conversationId, "video", {
    content: prompt,
    selected_model_id: model.id,
    videoSettings: settings,
    videoInputs: {
      firstFrame: v.firstFrame,
      lastFrame: v.lastFrame,
      ...(v.references.length ? { referenceImages: v.references.map((image) => ({ image, type: "STYLE" })) } : {}),
    },
  });
}

export function generateAudio(app: AppClient, conversationId: number, text: string, model: ModelOption, audioSettings: Record<string, unknown>): Promise<Partial<JobItem>> {
  return generateMessage(app, conversationId, "audio", { content: text, selected_model_id: model.id, audioSettings });
}

export function generateMusic(app: AppClient, conversationId: number, musicSettings: Record<string, unknown>): Promise<Partial<JobItem>> {
  return generateMessage(app, conversationId, "music", { musicSettings });
}
