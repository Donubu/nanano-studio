/**
 * Video por OpenRouter (Seedance y HappyWan): capacidades, tamaños y precios
 * por modelo. Solo constantes: se puede importar desde componentes de cliente
 * (panel del canvas, Estudio) y desde el servidor.
 */

export type OpenRouterAspectRatio = "1:1" | "3:4" | "9:16" | "4:3" | "16:9" | "21:9" | "9:21";
export type OpenRouterResolution = "480p" | "720p" | "1080p" | "4K";

//
// Source of truth: GET https://openrouter.ai/api/v1/videos/models
// (supported_durations / supported_resolutions / supported_aspect_ratios /
// supported_sizes / pricing_skus.video_tokens). Última revisión 2026-12-22.
//
// `dims` is the canonical WIDTHxHEIGHT OpenRouter lists for each
// (resolution, aspect ratio) pair. We send it explicitly as `size` so the
// provider renders exactly those pixels and our token-based cost estimate
// matches the billed amount.

type DimensionTable = Partial<Record<OpenRouterResolution, Partial<Record<OpenRouterAspectRatio, [number, number]>>>>;

// Seedance cobra por token de video (ancho × alto × segundos × 24 / 1024), con
// tarifa distinta según resolución; HappyWan cobra por segundo.
export type OpenRouterPricing =
  | { unit: "token"; rates: Partial<Record<OpenRouterResolution, number>> }
  | { unit: "second"; rates: Partial<Record<OpenRouterResolution, number>> };

export interface OpenRouterModelCaps {
  pricing: OpenRouterPricing;
  // Cómo nombra el modelo la N-ésima referencia dentro del prompt. Nuestras
  // interfaces usan @refN; el servidor lo traduce a esta forma.
  refMention: (n: number) => string;
  minDuration: number;
  maxDuration: number;
  resolutions: OpenRouterResolution[];
  aspectRatios: OpenRouterAspectRatio[];
  maxReferenceImages: number;
  // Tamaños canónicos en píxeles. Sin tabla, el proveedor no los publica: no se
  // manda `size` y define los píxeles con resolución + proporción.
  dims?: DimensionTable;
}

// Seedance 2.0 family (2.0 / 2.0-fast) — same size grid, different price/res.
const SEEDANCE_20_DIMS: DimensionTable = {
  "480p": {
    "1:1": [480, 480],
    "3:4": [480, 640],
    "9:16": [480, 854],
    "4:3": [640, 480],
    "16:9": [854, 480],
    "21:9": [1120, 480],
    "9:21": [480, 1120],
  },
  "720p": {
    "1:1": [720, 720],
    "3:4": [720, 960],
    "9:16": [720, 1280],
    "4:3": [960, 720],
    "16:9": [1280, 720],
    "21:9": [1680, 720],
    "9:21": [720, 1680],
  },
  "1080p": {
    "1:1": [1080, 1080],
    "3:4": [1080, 1440],
    "9:16": [1080, 1920],
    "4:3": [1440, 1080],
    "16:9": [1920, 1080],
    "21:9": [2520, 1080],
    "9:21": [1080, 2520],
  },
};

// Seedance 2.5 — different grid: 1:1, 3:4/4:3 and 21:9 changed pixel counts,
// 9:21 and 1080p are gone, duration goes up to 30s.
const SEEDANCE_25_DIMS: DimensionTable = {
  "480p": {
    "16:9": [854, 480],
    "4:3": [752, 560],
    "1:1": [640, 640],
    "3:4": [560, 752],
    "9:16": [480, 854],
    "21:9": [992, 432],
  },
  "720p": {
    "16:9": [1280, 720],
    "4:3": [1112, 834],
    "1:1": [960, 960],
    "3:4": [834, 1112],
    "9:16": [720, 1280],
    "21:9": [1470, 630],
  },
};

// Seedance 2.6 — sin 480p; suma 1080p y 4K.
const SEEDANCE_26_DIMS: DimensionTable = {
  "720p": SEEDANCE_25_DIMS["720p"],
  "1080p": {
    "16:9": [1920, 1080],
    "4:3": [1440, 1080],
    "1:1": [1080, 1080],
    "3:4": [1080, 1440],
    "9:16": [1080, 1920],
    "21:9": [2520, 1080],
  },
  "4K": {
    "16:9": [3840, 2160],
    "4:3": [2880, 2160],
    "1:1": [2160, 2160],
    "3:4": [2160, 2880],
    "9:16": [2160, 3840],
    "21:9": [5040, 2160],
  },
};

const seedanceMention = (n: number) => `@Image${n}`;
const happyWanMention = (n: number) => `Image ${n}`;

const SEEDANCE_20_ASPECTS: OpenRouterAspectRatio[] = ["1:1", "3:4", "9:16", "4:3", "16:9", "21:9", "9:21"];
const SEEDANCE_25_ASPECTS: OpenRouterAspectRatio[] = ["16:9", "4:3", "1:1", "3:4", "9:16", "21:9"];

// Seedance 2.0 documents 9 reference images; OpenRouter does not publish a
// cap for 2.5 (ByteDance's own UI allows 30). Stay at 9 until a real call
// proves more are accepted.
const DEFAULT_MAX_REFERENCE_IMAGES = 9;

export const OPENROUTER_MODEL_CAPS: Record<string, OpenRouterModelCaps> = {
  "bytedance/seedance-2.6": {
    pricing: { unit: "token", rates: { "720p": 0.0000117, "1080p": 0.0000128, "4K": 0.0000052 } },
    refMention: seedanceMention,
    minDuration: 4,
    maxDuration: 30,
    resolutions: ["720p", "1080p", "4K"],
    aspectRatios: SEEDANCE_25_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
    dims: SEEDANCE_26_DIMS,
  },
  "alibaba/happywan": {
    pricing: { unit: "second", rates: { "480p": 0.05, "720p": 0.1, "1080p": 0.2 } },
    refMention: happyWanMention,
    minDuration: 2,
    maxDuration: 45,
    resolutions: ["480p", "720p", "1080p"],
    aspectRatios: SEEDANCE_25_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
  },
  // Prime: mismas capacidades que HappyWan, genera más rápido y suma 4K.
  "alibaba/happywan-prime": {
    pricing: { unit: "second", rates: { "480p": 0.068, "720p": 0.14, "1080p": 0.28, "4K": 0.51 } },
    refMention: happyWanMention,
    minDuration: 2,
    maxDuration: 45,
    resolutions: ["480p", "720p", "1080p", "4K"],
    aspectRatios: SEEDANCE_25_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
  },
  "bytedance/seedance-2.5": {
    pricing: { unit: "token", rates: { "480p": 0.0000107, "720p": 0.0000107 } },
    refMention: seedanceMention,
    minDuration: 4,
    maxDuration: 30,
    resolutions: ["480p", "720p"],
    aspectRatios: SEEDANCE_25_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
    dims: SEEDANCE_25_DIMS,
  },
  "bytedance/seedance-2.0": {
    pricing: { unit: "token", rates: { "480p": 0.000007, "720p": 0.000007, "1080p": 0.000007 } },
    refMention: seedanceMention,
    minDuration: 4,
    maxDuration: 15,
    resolutions: ["480p", "720p", "1080p"],
    aspectRatios: SEEDANCE_20_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
    dims: SEEDANCE_20_DIMS,
  },
  "bytedance/seedance-2.0-fast": {
    pricing: { unit: "token", rates: { "480p": 0.0000042, "720p": 0.0000042 } },
    refMention: seedanceMention,
    minDuration: 4,
    maxDuration: 15,
    resolutions: ["480p", "720p"],
    aspectRatios: SEEDANCE_20_ASPECTS,
    maxReferenceImages: DEFAULT_MAX_REFERENCE_IMAGES,
    dims: SEEDANCE_20_DIMS,
  },
};

// Unknown OpenRouter video model → assume the current flagship (2.5) shape.
export const DEFAULT_OPENROUTER_MODEL_ID = "bytedance/seedance-2.5";

export function getOpenRouterModelCaps(modelId: string): OpenRouterModelCaps {
  return OPENROUTER_MODEL_CAPS[modelId] ?? OPENROUTER_MODEL_CAPS[DEFAULT_OPENROUTER_MODEL_ID];
}

/** Píxeles exactos de salida, o null si el modelo no publica sus tamaños. */
export function resolveOpenRouterDimensions(
  modelId: string,
  resolution: OpenRouterResolution,
  aspectRatio: OpenRouterAspectRatio,
): [number, number] | null {
  const caps = getOpenRouterModelCaps(modelId);
  if (!caps.dims) return null;
  const dims = caps.dims[resolution]?.[aspectRatio];
  if (dims) return dims;
  // Respaldo: 16:9 en la resolución pedida (o la mayor del modelo), para que el
  // costo quede del lado conservador si se cuela una combinación inválida.
  return caps.dims[resolution]?.["16:9"]
    ?? caps.dims[caps.resolutions[caps.resolutions.length - 1]]?.["16:9"]
    ?? [1280, 720];
}

/** Costo estimado en USD (0 si el modelo no está en la tabla). */
export function estimateOpenRouterVideoCost(
  modelId: string,
  resolution: OpenRouterResolution,
  aspectRatio: OpenRouterAspectRatio,
  durationSeconds: number,
): number {
  const pricing = OPENROUTER_MODEL_CAPS[modelId]?.pricing;
  const rate = pricing?.rates[resolution];
  if (!pricing || !rate) return 0;
  if (pricing.unit === "second") return Number((rate * durationSeconds).toFixed(6));
  const [w, h] = resolveOpenRouterDimensions(modelId, resolution, aspectRatio) ?? [1280, 720];
  return Number((((w * h * durationSeconds * 24) / 1024) * rate).toFixed(6));
}

/** "720p US$0,25/s · 1080p US$0,62/s": precio en 16:9 para mostrar en la interfaz. */
export function describeOpenRouterPricing(modelId: string): string {
  return getOpenRouterModelCaps(modelId).resolutions
    .map((r) => `${r} US$${estimateOpenRouterVideoCost(modelId, r, "16:9", 1).toFixed(2).replace(".", ",")}/s`)
    .join(" · ");
}
