import { spawn } from "child_process";
import {
  MUSIC_DURATION,
  type GeneratedMusic,
  type MusicGenerationSettings,
  type MusicGenerationStatus,
  type WeightedPrompt,
} from "@/types/music";

/**
 * Generación de música con Lyria 4 (interactions API de Gemini).
 *
 * POST https://generativelanguage.googleapis.com/v1beta/interactions
 *
 * Reemplaza a lyria-realtime-exp (WebSocket), que Google apagó el 2026-12-15.
 * Una petición = una canción completa, a precio fijo. La API no tiene campos
 * de tempo, escala, densidad ni duración: todo va escrito en el prompt
 * (buildLyriaPrompt). Devuelve MP3 estéreo de 48 kHz y 192 kbps constantes.
 *
 * fetch crudo como en omni-video.ts: el SDK instalado no tipea esta API.
 */

const INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
const DEFAULT_MUSIC_MODEL = "lyria-4";
const REQUEST_TIMEOUT_MS = 5 * 60_000;
const MP3_BYTES_PER_SECOND = 192_000 / 8;
// Lyria 4 no hace piezas de menos de ~45 s: las más cortas se recortan.
const LYRIA_MIN_SECONDS = 45;
// Diferencia que se tolera sin recortar, para no cortar un final natural.
const TRIM_TOLERANCE_S = 5;

// USD por canción (ai.google.dev/gemini-api/docs/pricing, 2026-12-22).
const PRICE_PER_SONG: Record<string, number> = {
  "lyria-4": 0.1,
  "lyria-3.5": 0.08,
};

const RETRY_CONFIG = { maxRetries: 2, initialDelayMs: 5000, maxDelayMs: 30000, backoffMultiplier: 2 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface MusicGenerationProgress {
  status: MusicGenerationStatus;
  message: string;
  percent?: number;
}

class LyriaError extends Error {
  constructor(message: string, readonly retriable: boolean) {
    super(message);
  }
}

// ============================================
// PROMPT
// ============================================

function level(value: number, low: string, high: string): string | null {
  if (value <= 0.2) return `very ${low}`;
  if (value <= 0.4) return low;
  if (value >= 0.8) return `very ${high}`;
  if (value >= 0.6) return high;
  return null; // al medio: decide el modelo
}

/** "E_FLAT_MAJOR_C_MINOR" → "E flat major or C minor" */
function scaleName(id: string): string {
  return id
    .replace("_MAJOR_", " major or ")
    .replace("_MINOR", " minor")
    .replaceAll("_FLAT", " flat");
}

/** Pasa los controles del panel a las instrucciones que entiende Lyria. */
export function buildLyriaPrompt(settings: MusicGenerationSettings): string {
  const styles = settings.prompts
    .filter((p) => p.text.trim().length > 0 && p.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  const main = styles.filter((p) => p.weight >= 0.5 || p === styles[0]).map((p) => p.text.trim());
  const subtle = styles.filter((p) => !(p.weight >= 0.5 || p === styles[0])).map((p) => p.text.trim());
  const seconds = Math.max(settings.duration, LYRIA_MIN_SECONDS);

  const lines = [main.join(". ")];
  if (subtle.length > 0) lines.push(`With subtle influences of: ${subtle.join("; ")}.`);
  lines.push("Instrumental only, no vocals, no lyrics.");
  lines.push(`Tempo: ${settings.bpm} BPM.`);
  if (settings.scale !== "UNSPECIFIED") lines.push(`Key: ${scaleName(settings.scale)}.`);
  const density = level(settings.density, "sparse", "dense");
  if (density) lines.push(`Arrangement: ${density}.`);
  const brightness = level(settings.brightness, "dark", "bright");
  if (brightness) lines.push(`Tone: ${brightness}.`);
  if (settings.onlyBassAndDrums) lines.push("Only bass and drums, no other instruments.");
  else {
    if (settings.muteBass) lines.push("No bass.");
    if (settings.muteDrums) lines.push("No drums or percussion.");
  }
  lines.push(`Length: ${seconds} seconds.`);
  if (settings.duration < LYRIA_MIN_SECONDS) lines.push("Start right away with the main idea, without a long intro.");
  return lines.join("\n");
}

// ============================================
// RESPUESTA
// ============================================

interface InteractionContent {
  type?: string;
  data?: string;
  mime_type?: string;
}

interface InteractionResponse {
  steps?: { type?: string; content?: InteractionContent[] }[];
  errors?: { code?: string; message?: string }[];
  error?: { code?: string | number; message?: string };
}

const BLOCKED = new Set(["prohibited_content", "recitation", "safety", "blocklist", "content_blocked"]);

/** MP3 de la respuesta, o un error entendible. */
export function readInteractionAudio(body: InteractionResponse): Buffer {
  const audio = (body.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.type === "audio" && c.data)
    .pop();
  if (audio?.data) return Buffer.from(audio.data, "base64");
  const error = body.errors?.[0] ?? body.error;
  const code = String(error?.code ?? "").toLowerCase();
  if (BLOCKED.has(code)) {
    throw new LyriaError("Google bloqueó este pedido. Cambia el texto: evita nombres de artistas, canciones o letras existentes.", false);
  }
  throw new LyriaError(error?.message || "Lyria no devolvió audio", false);
}

// ============================================
// GENERACIÓN
// ============================================

export async function generateMusic(
  settings: MusicGenerationSettings,
  onProgress?: (progress: MusicGenerationProgress) => void,
  modelId: string = DEFAULT_MUSIC_MODEL,
): Promise<GeneratedMusic> {
  const model = modelId.replace(/^models\//, "");
  const prompt = buildLyriaPrompt(settings);
  let delay = RETRY_CONFIG.initialDelayMs;

  for (let attempt = 0; ; attempt++) {
    onProgress?.({ status: "generating", message: "Componiendo con Lyria..." });
    try {
      const raw = await requestSong(model, prompt);
      const rawSeconds = raw.length / MP3_BYTES_PER_SECOND;
      const trim = rawSeconds > settings.duration + TRIM_TOLERANCE_S;
      if (trim) onProgress?.({ status: "converting", message: `Ajustando a ${settings.duration}s...` });
      const data = trim ? await trimMp3(raw, settings.duration) : raw;
      const duration = trim ? settings.duration : Math.round(rawSeconds);
      console.log(`[Music] ${model}: ${rawSeconds.toFixed(1)}s generados, ${duration}s entregados`);
      return { data, mimeType: "audio/mpeg", duration, costUsd: PRICE_PER_SONG[model] ?? PRICE_PER_SONG[DEFAULT_MUSIC_MODEL] };
    } catch (error) {
      if (!(error instanceof LyriaError && error.retriable) || attempt >= RETRY_CONFIG.maxRetries) throw error;
      console.warn(`[Music] Intento ${attempt + 1} falló, reintento en ${delay / 1000}s: ${error.message}`);
      onProgress?.({ status: "generating", message: `Reintentando (${attempt + 1}/${RETRY_CONFIG.maxRetries})...` });
      await sleep(delay);
      delay = Math.min(delay * RETRY_CONFIG.backoffMultiplier, RETRY_CONFIG.maxDelayMs);
    }
  }
}

async function requestSong(model: string, prompt: string): Promise<Buffer> {
  const res = await fetch(INTERACTIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Api-Revision": API_REVISION,
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify({ model, input: prompt }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((err: unknown) => {
    // Sin reintento: la canción pudo generarse (y cobrarse) igual.
    const timeout = err instanceof Error && err.name === "TimeoutError";
    throw new LyriaError(timeout ? "Lyria tardó demasiado en responder" : `No se pudo conectar con Lyria: ${err instanceof Error ? err.message : err}`, false);
  });
  const body = (await res.json().catch(() => ({}))) as InteractionResponse;
  if (!res.ok && (res.status === 429 || res.status >= 500)) {
    throw new LyriaError(body.error?.message || `Lyria respondió HTTP ${res.status}`, true);
  }
  return readInteractionAudio(body);
}

/** Corta el MP3 a `seconds`, con un fundido al final. */
function trimMp3(mp3: Buffer, seconds: number): Promise<Buffer> {
  const fade = Math.min(2, seconds / 5);
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error",
      "-f", "mp3", "-i", "pipe:0",
      "-t", String(seconds),
      "-af", `afade=t=out:st=${seconds - fade}:d=${fade}`,
      "-codec:a", "libmp3lame", "-b:a", "192k",
      "-f", "mp3", "pipe:1",
    ]);
    const chunks: Buffer[] = [];
    let stderr = "";
    ffmpeg.stdout.on("data", (c: Buffer) => chunks.push(c));
    ffmpeg.stderr.on("data", (c: Buffer) => { stderr += c.toString(); });
    ffmpeg.on("error", (err) => reject(new Error(`No se pudo ejecutar ffmpeg: ${err.message}`)));
    ffmpeg.on("close", (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg terminó con código ${code}: ${stderr.slice(0, 200)}`))));
    // Con -t, ffmpeg cierra la entrada antes de leerla completa (EPIPE).
    ffmpeg.stdin.on("error", () => {});
    ffmpeg.stdin.end(mp3);
  });
}

// ============================================
// VALIDATION
// ============================================

/**
 * Verifica si la API de musica esta configurada
 */
export function isMusicConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

/**
 * Valida la configuracion de generacion de musica
 */
export function validateMusicConfig(settings: MusicGenerationSettings): string | null {
  const validPrompts = settings.prompts.filter(p => p.text.trim().length > 0);
  if (validPrompts.length === 0) {
    return "Se requiere al menos un prompt con texto";
  }

  for (const p of settings.prompts) {
    if (p.weight < 0 || p.weight > 1) {
      return "El peso del prompt debe estar entre 0 y 1";
    }
  }

  if (settings.bpm < 60 || settings.bpm > 200) {
    return "BPM debe estar entre 60 y 200";
  }

  if (settings.density < 0 || settings.density > 1) {
    return "Densidad debe estar entre 0 y 1";
  }

  if (settings.brightness < 0 || settings.brightness > 1) {
    return "Brillo debe estar entre 0 y 1";
  }

  if (settings.guidance < 1 || settings.guidance > 6) {
    return "Guia debe estar entre 1 y 6";
  }

  if (settings.duration < MUSIC_DURATION.min || settings.duration > MUSIC_DURATION.max) {
    return `Duracion debe estar entre ${MUSIC_DURATION.min} y ${MUSIC_DURATION.max} segundos`;
  }

  return null;
}

/**
 * Construye un resumen legible de la configuracion de musica para el titulo
 */
export function buildMusicPromptSummary(prompts: WeightedPrompt[]): string {
  return prompts
    .filter(p => p.text.trim().length > 0)
    .map(p => p.text.trim())
    .join(" + ");
}
