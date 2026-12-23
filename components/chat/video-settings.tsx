"use client";

import { Video, Volume2, VolumeX, ChevronDown, Music, X, Upload } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useState, useRef } from "react";
import { VideoDuration, VideoResolution, VideoAspectRatio } from "@/types/video";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { describeOpenRouterPricing, getOpenRouterModelCaps } from "@/lib/openrouter-video-caps";

export type VideoProvider = "google" | "xai" | "kling" | "omni" | "seedance";

export interface VoiceBinding {
  dataUrl: string;
  name: string;
  duration: number;
}

export interface KlingAssetInfo {
  assetId: string; // e.g. "asset1"
  type: "image" | "video";
  label: string; // e.g. "imagen del chat" or filename
}

interface VideoSettingsProps {
  duration: VideoDuration;
  resolution: VideoResolution;
  aspectRatio: VideoAspectRatio;
  audioEnabled: boolean;
  negativePrompt: string;
  disabled?: boolean;
  hasReferenceImages?: boolean;
  hasVideoInput?: boolean; // When true, Kling disables native audio (not supported with video input)
  provider?: VideoProvider;
  modelId?: string; // e.g. "kling-v3-omni" or "kling-v2-6" — used to differentiate Kling versions
  imageAssets?: KlingAssetInfo[]; // Kling image assets for per-asset voice binding
  voiceBindings?: Record<string, VoiceBinding>; // assetId → voice audio
  onVoiceBindingsChange?: (bindings: Record<string, VoiceBinding>) => void;
  onChange: (settings: {
    duration?: VideoDuration;
    resolution?: VideoResolution;
    aspectRatio?: VideoAspectRatio;
    audioEnabled?: boolean;
    negativePrompt?: string;
  }) => void;
}

// Provider-specific options
const GOOGLE_DURATIONS: { value: VideoDuration; label: string }[] = [
  { value: 4, label: "4s" },
  { value: 6, label: "6s" },
  { value: 8, label: "8s" },
];

const GOOGLE_RESOLUTIONS: { value: VideoResolution; label: string; note?: string }[] = [
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p", note: "Solo 8s" },
  { value: "4K", label: "4K", note: "Solo 8s" },
];

const GOOGLE_ASPECT_RATIOS: { value: VideoAspectRatio; label: string }[] = [
  { value: "16:9", label: "Horizontal" },
  { value: "9:16", label: "Vertical" },
];

const XAI_RESOLUTIONS: { value: VideoResolution; label: string; note?: string }[] = [
  { value: "480p", label: "480p" },
  { value: "720p", label: "720p" },
];

const XAI_ASPECT_RATIOS: { value: VideoAspectRatio; label: string }[] = [
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "1:1", label: "1:1" },
  { value: "4:3", label: "4:3" },
  { value: "3:4", label: "3:4" },
  { value: "3:2", label: "3:2" },
  { value: "2:3", label: "2:3" },
];

const KLING_RESOLUTIONS: { value: VideoResolution; label: string; note?: string }[] = [
  { value: "720p", label: "720p", note: "Standard" },
  { value: "1080p", label: "1080p", note: "Pro" },
];

const KLING_ASPECT_RATIOS: { value: VideoAspectRatio; label: string }[] = [
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "1:1", label: "1:1" },
];

const KLING_V26_DURATIONS: { value: VideoDuration; label: string }[] = [
  { value: 5, label: "5s" },
  { value: 10, label: "10s" },
];

export function VideoSettings({
  duration,
  resolution,
  aspectRatio,
  audioEnabled,
  negativePrompt,
  disabled = false,
  hasReferenceImages = false,
  hasVideoInput = false,
  provider = "google",
  modelId,
  imageAssets = [],
  voiceBindings = {},
  onVoiceBindingsChange,
  onChange,
}: VideoSettingsProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activeVoiceAssetId, setActiveVoiceAssetId] = useState<string | null>(null);
  const voiceInputRef = useRef<HTMLInputElement>(null);

  const isXai = provider === "xai";
  const isKling = provider === "kling";
  const isOmni = provider === "omni";
  // OpenRouter (Seedance, HappyWan): opciones desde la tabla compartida
  // con el backend (lib/openrouter-video-caps.ts), por model_id.
  const isSeedance = provider === "seedance";
  const seedanceCaps = isSeedance ? getOpenRouterModelCaps(modelId ?? "") : null;
  const isKlingV26 = isKling && modelId === "kling-v2-6";

  const resolutions: { value: VideoResolution; label: string; note?: string }[] = seedanceCaps
    ? seedanceCaps.resolutions.map((r) => ({ value: r as VideoResolution, label: r }))
    : isKling ? KLING_RESOLUTIONS : isXai ? XAI_RESOLUTIONS : GOOGLE_RESOLUTIONS;
  const aspectRatios: { value: VideoAspectRatio; label: string }[] = seedanceCaps
    ? seedanceCaps.aspectRatios.filter((ar) => ar !== "9:21").map((ar) => ({ value: ar as VideoAspectRatio, label: ar }))
    : isKling ? KLING_ASPECT_RATIOS : isXai ? XAI_ASPECT_RATIOS : GOOGLE_ASPECT_RATIOS;

  // Google VEO: 1080p/4K only available for 8s. Kling: 1080p (pro) available for all durations.
  const hasHighResRestriction = !isKling && !isXai && !isOmni && !isSeedance;

  // Gemini Omni (interactions API) tiene un panel propio: la API no acepta
  // duración, resolución, negative prompt, seed ni toggle de audio. Solo se
  // elige la proporción; el resto se comunica como limitación fija.
  if (isOmni) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Video className="w-4 h-4" />
          <span>Configuración de Video</span>
        </div>

        {/* Proporción: única opción configurable */}
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Proporcion</Label>
          <div className="grid gap-2 grid-cols-2">
            {GOOGLE_ASPECT_RATIOS.map((ar) => (
              <button
                key={ar.value}
                disabled={disabled}
                onClick={() => onChange({ aspectRatio: ar.value })}
                className={`py-2 px-2 text-sm rounded-md border transition-colors flex items-center justify-center gap-1.5 ${
                  aspectRatio === ar.value
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border hover:bg-muted"
                } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
              >
                <span>{ar.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Duración automática */}
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Duración automática</Label>
          <p className="text-xs text-muted-foreground">
            Gemini Omni decide la duración según tu prompt. Si quieres un largo
            específico, pídelo ahí, por ejemplo: &quot;un clip de 10 segundos&quot;.
          </p>
        </div>

        {/* Salida fija */}
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-muted text-xs font-medium">720p · 24 fps</span>
          <div className="flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-muted-foreground" />
            <span className="px-2 py-0.5 rounded-md bg-muted text-xs font-medium">Audio integrado</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          El audio siempre viene incluido (diálogos, efectos y ambiente); no se
          puede desactivar.
        </p>

        <p className="text-xs text-muted-foreground border-t border-border/50 pt-3">
          Este modelo está en preview: sin negative prompt, sin seed y sin
          control de resolución.
        </p>
      </div>
    );
  }
  const isHighRes = (r: string) => r === "1080p" || r === "4K";

  const handleDurationChange = (newDuration: VideoDuration) => {
    if (hasHighResRestriction && isHighRes(resolution) && newDuration !== 8) {
      onChange({ duration: newDuration, resolution: "720p" });
    } else {
      onChange({ duration: newDuration });
    }
  };

  const handleResolutionChange = (newResolution: VideoResolution) => {
    if (hasHighResRestriction && isHighRes(newResolution) && duration !== 8) {
      onChange({ resolution: newResolution, duration: 8 });
    } else {
      onChange({ resolution: newResolution });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Video className="w-4 h-4" />
        <span>Configuración de Video</span>
      </div>

      {/* Duración */}
      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">
          Duración {(isXai || isKling || isSeedance) && <span className="text-muted-foreground/60">({duration}s)</span>}
        </Label>
        {seedanceCaps ? (
          <>
            <Slider
              value={[duration]}
              onValueChange={([val]) => onChange({ duration: val })}
              min={seedanceCaps.minDuration}
              max={seedanceCaps.maxDuration}
              step={1}
              disabled={disabled}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground/60">
              <span>{seedanceCaps.minDuration}s</span>
              <span>{seedanceCaps.maxDuration}s</span>
            </div>
            <p className="text-xs text-muted-foreground">{describeOpenRouterPricing(modelId ?? "")}</p>
          </>
        ) : isKlingV26 ? (
          <div className="flex gap-2">
            {KLING_V26_DURATIONS.map((d) => (
              <button
                key={d.value}
                disabled={disabled}
                onClick={() => onChange({ duration: d.value })}
                className={`flex-1 py-2 px-3 text-sm rounded-md border transition-colors ${
                  duration === d.value
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border hover:bg-muted"
                } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        ) : (isXai || isKling) ? (
          <>
            <Slider
              value={[duration]}
              onValueChange={([val]) => onChange({ duration: val })}
              min={isKling ? 3 : 1}
              max={15}
              step={1}
              disabled={disabled}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground/60">
              <span>{isKling ? "3s" : "1s"}</span>
              <span>15s</span>
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-2">
              {GOOGLE_DURATIONS.map((d) => {
                const isDisabledByRefImages = hasReferenceImages && d.value !== 8;
                const isButtonDisabled = disabled || isDisabledByRefImages;
                return (
                  <button
                    key={d.value}
                    disabled={isButtonDisabled}
                    onClick={() => handleDurationChange(d.value)}
                    className={`flex-1 py-2 px-3 text-sm rounded-md border transition-colors ${
                      duration === d.value
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border hover:bg-muted"
                    } ${isButtonDisabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            {hasReferenceImages && (
              <p className="text-xs text-amber-500">
                Con imagenes de referencia solo se permite 8 segundos
              </p>
            )}
          </>
        )}
      </div>

      {/* Resolución */}
      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Resolución</Label>
        <div className="flex gap-2">
          {resolutions.map((r) => {
            const isHighResDisabled = hasHighResRestriction && isHighRes(r.value) && duration !== 8;
            return (
              <button
                key={r.value}
                disabled={disabled || isHighResDisabled}
                onClick={() => handleResolutionChange(r.value)}
                className={`flex-1 py-2 px-3 text-sm rounded-md border transition-colors ${
                  resolution === r.value
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border hover:bg-muted"
                } ${disabled || isHighResDisabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                title={r.note}
              >
                <div className="font-medium">{r.label}</div>
                {r.note && (
                  <div className={`text-xs ${resolution === r.value ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                    {r.note}
                  </div>
                )}
              </button>
            );
          })}
        </div>
        {hasHighResRestriction && isHighRes(resolution) && duration !== 8 && (
          <p className="text-xs text-muted-foreground">
            {resolution} solo disponible para videos de 8 segundos
          </p>
        )}
      </div>

      {/* Aspect Ratio */}
      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Proporcion</Label>
        <div className={`grid gap-2 ${isXai || isSeedance ? "grid-cols-4" : isKling ? "grid-cols-3" : "grid-cols-2"}`}>
          {aspectRatios.map((ar) => (
            <button
              key={ar.value}
              disabled={disabled}
              onClick={() => onChange({ aspectRatio: ar.value })}
              className={`py-2 px-2 text-sm rounded-md border transition-colors flex items-center justify-center gap-1.5 ${
                aspectRatio === ar.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background border-border hover:bg-muted"
              } ${disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
            >
              <span>{ar.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Audio Toggle - Google and Kling support audio, xAI does not */}
      {/* Kling: audio not supported when video input is present */}
      {!isXai && (
        <>
          <div className="flex items-center justify-between py-2">
            <div className="flex items-center gap-2">
              {audioEnabled && !(isKling && hasVideoInput) ? (
                <Volume2 className="w-4 h-4 text-muted-foreground" />
              ) : (
                <VolumeX className="w-4 h-4 text-muted-foreground" />
              )}
              <Label className={`text-sm ${isKling && hasVideoInput ? "text-muted-foreground/50" : ""}`}>Audio nativo</Label>
            </div>
            <Switch
              checked={isKling && hasVideoInput ? false : (isKlingV26 && resolution === "720p") ? false : audioEnabled}
              onCheckedChange={(checked) => onChange({ audioEnabled: checked })}
              disabled={disabled || (isKling && hasVideoInput) || (isKlingV26 && resolution === "720p")}
            />
          </div>
          <p className="text-xs text-muted-foreground -mt-2">
            {isKling && hasVideoInput
              ? "Audio no disponible cuando se usa un video como input"
              : isKlingV26 && resolution === "720p"
                ? "Audio solo disponible en modo Pro (1080p) para Kling v2.6"
                : isKling
                  ? "Kling genera audio nativo sincronizado (dialogos, efectos)"
                  : isSeedance
                    ? "El modelo genera audio nativo (diálogos, efectos, ambiente)"
                    : "VEO genera audio nativo (dialogos, efectos, ambiente)"}
          </p>
        </>
      )}

      {/* Per-asset voice binding - Kling only: each image asset can have a voice reference */}
      {/* Disabled when video input is present (Kling doesn't support audio/voice with video input) */}
      {isKling && !isKlingV26 && onVoiceBindingsChange && imageAssets.length > 0 && (
        <div className={cn("space-y-2", hasVideoInput && "opacity-50")}>
          <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Music className="w-3 h-3" />
            Referencia de voz por asset
          </Label>
          {hasVideoInput ? (
            <p className="text-xs text-amber-400/80 bg-amber-950/20 border border-amber-800/20 rounded-md px-3 py-2">
              Las referencias de voz no estan disponibles cuando se incluye un video como input. Kling no soporta audio personalizado en combinacion con video de entrada.
            </p>
          ) : (
          <>
          <input
            ref={voiceInputRef}
            type="file"
            accept="audio/mp3,audio/mpeg,audio/wav,audio/ogg,audio/webm"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file || !activeVoiceAssetId) return;
              if (file.size > 10 * 1024 * 1024) {
                alert("El archivo de audio debe ser menor a 10MB");
                return;
              }
              const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (ev) => resolve(ev.target?.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(file);
              });
              const audio = new Audio(dataUrl);
              await new Promise<void>((resolve) => {
                audio.addEventListener("loadedmetadata", () => resolve());
                audio.addEventListener("error", () => resolve());
              });
              const dur = Math.round(audio.duration || 0);
              if (dur < 5) { alert("El audio debe tener al menos 5 segundos"); return; }
              if (dur > 30) { alert("El audio debe tener maximo 30 segundos"); return; }
              onVoiceBindingsChange({
                ...voiceBindings,
                [activeVoiceAssetId]: { dataUrl, name: file.name, duration: dur },
              });
              setActiveVoiceAssetId(null);
              if (voiceInputRef.current) voiceInputRef.current.value = "";
            }}
          />
          <div className="space-y-1.5">
            {imageAssets.map((asset) => {
              const binding = voiceBindings[asset.assetId];
              return (
                <div
                  key={asset.assetId}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2.5 py-1.5 border text-xs",
                    binding
                      ? "bg-purple-950/30 border-purple-800/30"
                      : "bg-card border-border/50"
                  )}
                >
                  <span className="font-mono text-cyan-400 font-bold shrink-0">{asset.assetId}</span>
                  <span className="text-muted-foreground truncate flex-1">{asset.label}</span>
                  {binding ? (
                    <>
                      <Music className="w-3 h-3 text-purple-400 shrink-0" />
                      <span className="text-purple-300 truncate max-w-[80px]">{binding.name}</span>
                      <span className="text-muted-foreground/60">{binding.duration}s</span>
                      <button
                        onClick={() => {
                          const next = { ...voiceBindings };
                          delete next[asset.assetId];
                          onVoiceBindingsChange(next);
                        }}
                        className="p-0.5 rounded-full hover:bg-red-500/20 transition-colors shrink-0"
                        disabled={disabled}
                      >
                        <X className="w-3 h-3 text-red-400" />
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setActiveVoiceAssetId(asset.assetId);
                        voiceInputRef.current?.click();
                      }}
                      disabled={disabled}
                      className="text-[10px] text-purple-400 hover:text-purple-300 transition-colors flex items-center gap-1 shrink-0"
                    >
                      <Upload className="w-3 h-3" />
                      Voz
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Audio de 5-30s para clonar la voz de cada personaje
          </p>
          </>
          )}
        </div>
      )}

      {/* Opciones avanzadas - Google and Kling support negative prompt; xAI and
          Seedance (OpenRouter drops negative_prompt) do not */}
      {!isXai && !isSeedance && (
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full">
            <ChevronDown
              className={`w-4 h-4 transition-transform ${
                advancedOpen ? "rotate-180" : ""
              }`}
            />
            <span>Opciones avanzadas</span>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 pt-3">
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Prompt negativo
              </Label>
              <Textarea
                value={negativePrompt}
                onChange={(e) => onChange({ negativePrompt: e.target.value })}
                placeholder="Describe lo que NO quieres en el video..."
                className="min-h-[60px] text-sm resize-none"
                disabled={disabled}
              />
              <p className="text-xs text-muted-foreground">
                Contenido que deseas evitar en el video generado
              </p>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
