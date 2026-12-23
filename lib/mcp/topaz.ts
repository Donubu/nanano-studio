// Mejorar imágenes y videos con Topaz desde el MCP: estima primero y procesa
// con las rutas de la app, así queda en el historial del resultado.

import { execFile } from "child_process";
import { promisify } from "util";
import type { RowDataPacket } from "mysql2";
import sharp from "sharp";
import pool from "@/lib/db";
import { TOPAZ_MODELS, calculateTopazStudioCredits, type TopazScaleFactor } from "@/lib/cost-calculator";
import { isOwnStorageUrl } from "@/lib/s3";
import { TOPAZ_CREDIT_USD } from "@/lib/topaz-image";
import { TOPAZ_VIDEO_MODELS, calculateTopazVideoCredits, type TopazVideoModel, type TopazVideoParameters } from "@/lib/topaz-video";
import { AppError, type AppClient } from "./app-client";
import { downloadOwn } from "./images";
import type { JobItem } from "./jobs";
import { kindOf, type ResultDetail } from "./library";
import { searchByName } from "./resolve";

// Los generativos (Wonder, Redefine…) usan otro flujo de Topaz; se quedan en la app.
export const IMAGE_MODELS = Object.keys(TOPAZ_MODELS).filter((k) => TOPAZ_MODELS[k].type === "standard");
const VIDEO_MODELS = Object.values(TOPAZ_VIDEO_MODELS);
const DEFAULT_UPSCALE: TopazVideoModel = "prob-4";
const DEFAULT_SLOWMO: TopazVideoModel = "apo-8";
export const VIDEO_MODEL_NAMES = VIDEO_MODELS.filter((m) => m.supportsUpscale || m.supportsSlowmo).map((m) => m.name);

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const POLL_MS = 10_000;
const POLL_LIMIT_MS = 45 * 60_000;

export interface EnhanceRequest { scale?: number; slowmo?: number; model?: string }

export interface EnhancePlan {
  result: ResultDetail;
  kind: "imagen" | "video";
  url: string;
  model: string;
  modelName: string;
  settings: string;
  credits: number;
  /** Ya se hizo con los mismos ajustes: se entrega sin gastar de nuevo. */
  existing?: string;
  width: number;
  height: number;
  video?: { duration: number; fps: number; size: number; parameters: TopazVideoParameters };
}

/** Modelo y parámetros de video para lo pedido. Puro. */
export function videoSettings(req: EnhanceRequest): { model: TopazVideoModel; parameters: TopazVideoParameters } {
  if (req.slowmo && req.scale) throw new AppError("En un video, escala y camara_lenta van en pasos separados: primero una y después la otra.");
  const found = req.model ? searchByName(VIDEO_MODELS, req.model, (m) => [m.name, m.code]) : [];
  if (req.model && found.length !== 1) throw new AppError(`Topaz no tiene un modelo de video "${req.model}"${found.length ? `: calza con ${found.map((m) => m.name).join(", ")}` : ""}. Opciones: ${VIDEO_MODEL_NAMES.join(", ")}.`);
  const config = found[0] ?? TOPAZ_VIDEO_MODELS[req.slowmo ? DEFAULT_SLOWMO : DEFAULT_UPSCALE];
  if (req.slowmo) {
    if (!config.supportsSlowmo) throw new AppError(`${config.name} no hace cámara lenta; usa ${VIDEO_MODELS.filter((m) => m.supportsSlowmo).map((m) => m.name).join(" o ")}.`);
    if (![2, 4, 8].includes(req.slowmo) || req.slowmo > config.maxSlowmoFactor) throw new AppError(`${config.name} admite cámara lenta 2, 4 u 8, hasta ${config.maxSlowmoFactor}.`);
    return { model: config.code, parameters: { slowmoFactor: req.slowmo as 2 | 4 | 8 } };
  }
  const scale = req.scale ?? 2;
  if (!config.supportsUpscale) throw new AppError(`${config.name} no aumenta la resolución.`);
  if (![2, 4].includes(scale) || scale > config.maxScaleFactor) throw new AppError(`En video, ${config.name} admite escala 2 o 4, hasta ${config.maxScaleFactor}.`);
  return { model: config.code, parameters: { scaleFactor: scale as 2 | 4 } };
}

/** "24000/1001" → 23.976. */
export function parseFps(rate: string | undefined): number | null {
  const [a, b = "1"] = (rate ?? "").split("/");
  const fps = Number(a) / Number(b);
  return Number.isFinite(fps) && fps > 0 ? Math.round(fps * 1000) / 1000 : null;
}

async function probeVideo(url: string): Promise<{ width: number; height: number; duration: number; fps: number; size: number }> {
  let out: string;
  try {
    ({ stdout: out } = await promisify(execFile)("ffprobe", [
      "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate:format=duration,size", "-of", "json", url,
    ], { timeout: 40_000 }));
  } catch (err) {
    console.error("[MCP] ffprobe falló:", err);
    throw new AppError("No pude leer el video para calcular el costo.");
  }
  const info = JSON.parse(out) as { streams?: { width: number; height: number; avg_frame_rate: string }[]; format?: { duration?: string; size?: string } };
  const stream = info.streams?.[0];
  const duration = Number(info.format?.duration);
  if (!stream || !duration) throw new AppError("No pude leer el video para calcular el costo.");
  return { width: stream.width, height: stream.height, duration, fps: parseFps(stream.avg_frame_rate) ?? 24, size: Number(info.format?.size) || 0 };
}

export async function planEnhance(result: ResultDetail, req: EnhanceRequest): Promise<EnhancePlan> {
  const kind = kindOf(result);
  if (kind !== "imagen" && kind !== "video") throw new AppError(`El resultado ${result.id} no es una imagen ni un video.`);
  const url = (kind === "video" ? result.video_url : result.image_url)!;
  if (!isOwnStorageUrl(url)) throw new AppError(`El archivo del resultado ${result.id} no está guardado en Puerto Studio.`);

  if (kind === "imagen") {
    if (req.slowmo) throw new AppError("camara_lenta es solo para videos.");
    const scale = (req.scale ?? 2) as TopazScaleFactor;
    const found = req.model ? searchByName(IMAGE_MODELS, req.model, (m) => [m]) : ["Standard V2"];
    if (found.length !== 1) throw new AppError(`Topaz no tiene ese modelo de imagen: "${req.model}". Opciones: ${IMAGE_MODELS.join(", ")}.`);
    const { width = 0, height = 0 } = await sharp((await downloadOwn(url)).buffer).metadata();
    let out: ReturnType<typeof calculateTopazStudioCredits>;
    try {
      out = calculateTopazStudioCredits(width, height, scale, found[0]);
    } catch {
      throw new AppError(`El resultado ${result.id} (${width}×${height}) quedaría demasiado grande a ${scale}x; usa una escala menor.`);
    }
    const [done] = await pool.query<(RowDataPacket & { result_url: string })[]>("SELECT result_url FROM topaz_edits WHERE message_id = ? AND original_url = ? AND model = ? AND scale_factor = ? ORDER BY id DESC LIMIT 1", [result.id, url, found[0], scale]);
    return { result, kind, url, model: found[0], modelName: found[0], settings: `${scale}x · ${out.outputWidth}×${out.outputHeight}`, credits: out.credits, existing: done[0]?.result_url, width, height };
  }

  const { model, parameters } = videoSettings(req);
  const { width, height, ...video } = await probeVideo(url);
  const { credits, outputDuration } = calculateTopazVideoCredits(video.duration, model, parameters);
  const scale = parameters.scaleFactor ?? 1;
  const [done] = await pool.query<(RowDataPacket & { result_url: string; parameters: string | null })[]>("SELECT result_url, parameters FROM topaz_video_edits WHERE message_id = ? AND original_url = ? AND model = ? AND status = 'completed' AND result_url IS NOT NULL ORDER BY id DESC", [result.id, url, model]);
  const same = done.find((d) => {
    const p = JSON.parse(d.parameters || "{}") as TopazVideoParameters;
    return (p.scaleFactor ?? 1) === scale && (p.slowmoFactor ?? 1) === (parameters.slowmoFactor ?? 1) && !p.denoiseStrength && !p.sharpenStrength;
  });
  return {
    result, kind, url, model, modelName: TOPAZ_VIDEO_MODELS[model].name,
    settings: parameters.slowmoFactor ? `cámara lenta ${parameters.slowmoFactor}x · ${Math.round(outputDuration)}s` : `${scale}x · ${width * scale}×${height * scale}`,
    credits, existing: same?.result_url, width, height, video: { ...video, parameters },
  };
}

export function creditsUsd(credits: number): number {
  return Math.round(credits * TOPAZ_CREDIT_USD * 100) / 100;
}

/** Procesa lo planificado. Un video tarda minutos: se consulta a Topaz hasta que termina. */
export async function enhance(app: AppClient, plan: EnhancePlan): Promise<Partial<JobItem>> {
  const message_id = plan.result.id;
  if (plan.existing) return { message_id, url: plan.existing };
  if (!plan.video) {
    const r = await app.json<{ url: string }>("/api/images/topaz-studio", {
      method: "POST",
      body: { imageUrl: plan.url, messageId: message_id, width: plan.width, height: plan.height, scaleFactor: Number(plan.settings.split("x")[0]), model: plan.model },
    });
    return { message_id, url: r.url };
  }

  const { duration, fps, size, parameters } = plan.video;
  if (size > MAX_VIDEO_BYTES) throw new AppError("El video es demasiado pesado para Topaz.");
  const file = await fetch(plan.url, { cache: "no-store" });
  if (!file.ok) throw new AppError(`No se pudo descargar el video (HTTP ${file.status}).`);
  const body = await file.arrayBuffer();
  const { requestId, uploadUrl } = await app.json<{ requestId: string; uploadUrl: string }>("/api/videos/topaz-studio", {
    method: "POST",
    body: { videoUrl: plan.url, messageId: message_id, duration, width: plan.width, height: plan.height, fps, fileSize: body.byteLength, model: plan.model, parameters },
  });
  const upload = await fetch(uploadUrl, { method: "PUT", body, headers: { "Content-Type": "video/mp4" } });
  if (!upload.ok) throw new AppError(`Topaz no recibió el video (HTTP ${upload.status}).`);
  const path = `/api/videos/topaz-studio/${encodeURIComponent(requestId)}`;
  await app.json(`${path}/complete-upload`, { method: "POST", body: { eTag: (upload.headers.get("etag") ?? "").replace(/"/g, "") } });

  const deadline = Date.now() + POLL_LIMIT_MS;
  let misses = 0;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    let s: { status: string; resultUrl?: string; error?: string };
    try {
      s = await app.json(`${path}/status`);
      misses = 0;
    } catch (err) {
      if (++misses >= 5) throw err;
      continue;
    }
    if (s.status === "completed" && s.resultUrl) return { message_id, url: s.resultUrl };
    if (s.status === "failed" || s.status === "cancelled") throw new AppError(s.error || "Topaz no pudo procesar el video.");
  }
  throw new AppError("Topaz sigue procesando el video después de 45 minutos. Revísalo en la app, en Topaz Studio del resultado.");
}
