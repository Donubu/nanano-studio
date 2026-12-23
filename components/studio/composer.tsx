"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Loader2, Plus, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getVideoCapabilities, reconcileVideoSettings } from "@/components/canvas/lib/video-capabilities";
import { getDailyPin } from "@/components/chat/image-settings";
import type { AttachedFile } from "@/components/chat/message-input";
import type { ProjectModel } from "@/components/chat/quality-selector";
import { isNanoBananaModelId } from "@/lib/image-model-family";
import { cn } from "@/lib/utils";
import { AUDIO_VOICES } from "@/types/audio";
import { composePrompt } from "@/lib/look";
import { ProjectPicker } from "./project-picker";
import { LookChips, PromptGuide } from "./prompt-guide";
import type { CreateRequest, StudioProject } from "./types";

type Kind = "image" | "video" | "audio" | "music" | "text";
type Config = Partial<Record<Kind, { enabled: boolean; models: ProjectModel[] }>>;

const KINDS: { id: Kind; label: string; placeholder: string }[] = [
  { id: "image", label: "Imagen", placeholder: "Describe la imagen que necesitas" },
  { id: "video", label: "Video", placeholder: "Describe la escena y el movimiento de cámara" },
  { id: "audio", label: "Audio", placeholder: "Escribe el texto que se va a locutar" },
  { id: "music", label: "Música", placeholder: "Describe el estilo, los instrumentos y el ánimo" },
  { id: "text", label: "Texto", placeholder: "Pide ideas, guiones o textos" },
];
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MUSIC_SECONDS = [30, 60, 120, 180, 300];

const chip =
  "inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-muted px-3.5 text-sm font-medium transition-colors hover:bg-foreground/15";

function Chip({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const current = options.find((o) => o.value === value)?.label ?? value;
  if (options.length < 2) return <span className={cn(chip, "cursor-default hover:bg-muted")}>{current}</span>;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`${label}: ${current}`} className={chip}>
          <span className="max-w-44 truncate">{current}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto rounded-2xl p-2">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} className="min-h-10 cursor-pointer rounded-xl pr-4">
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const same = (values: (string | number)[], label: (v: string | number) => string = String) =>
  values.map((v) => ({ value: String(v), label: label(v) }));

function readImage(file: File): Promise<AttachedFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({ dataUrl: String(reader.result), mimeType: file.type, name: file.name, type: "image", size: file.size });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

interface ComposerProps {
  projects: StudioProject[];
  project: StudioProject | null;
  onProjectChange: (project: StudioProject) => void;
  onCreate: (request: CreateRequest) => void;
  /** Se está abriendo el proyecto y enviando. */
  busy: boolean;
  isAdmin: boolean;
}

/** "¿Qué vas a crear hoy?": elige tipo, proyecto, modelo y opciones, y genera. */
export function Composer({ projects, project, onProjectChange, onCreate, busy, isAdmin }: ComposerProps) {
  const promptId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("image");
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState<AttachedFile[]>([]);
  const [look, setLook] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ projectId: number; config: Config | null } | null>(null);
  const [modelIds, setModelIds] = useState<Partial<Record<Kind, number>>>({});
  const [image, setImage] = useState({ aspectRatio: "16:9", size: "1K", count: 1 });
  const [video, setVideo] = useState({ duration: 8, aspectRatio: "16:9", resolution: "720p" });
  const [voice, setVoice] = useState<string>("Kore");
  const [seconds, setSeconds] = useState(60);

  const projectId = project?.id ?? null;
  useEffect(() => {
    if (projectId === null) return;
    let cancelled = false;
    fetch(`/api/projects/${projectId}/generation-config`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((config) => !cancelled && setLoaded({ projectId, config }));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const ready = loaded !== null && loaded.projectId === projectId;
  const config = ready ? loaded.config : null;
  const models = config?.[kind]?.enabled ? config[kind].models : [];
  const model = models.find((m) => m.id === modelIds[kind]) ?? models.find((m) => m.is_default) ?? models[0] ?? null;

  // Texto: solo administradores (misma regla que "Nueva conversación").
  const kinds = KINDS.filter((k) => isAdmin || k.id !== "text");
  const current = KINDS.find((k) => k.id === kind)!;

  // Imagen: Grok y Kling no llegan a 4K.
  const imageSizes = isNanoBananaModelId(model?.model_id) || model?.model_id.includes("imagen-4") ? ["1K", "2K", "4K"] : ["1K", "2K"];
  const imageSize = imageSizes.includes(image.size) ? image.size : "2K";
  // 3 y 4 imágenes piden el PIN del día; acá solo aparecen si ya se ingresó.
  const pinUnlocked = typeof window !== "undefined" && sessionStorage.getItem("img_pin_unlocked") === getDailyPin();

  const caps = getVideoCapabilities(kind === "video" ? model : null);
  const clip = { ...video, ...reconcileVideoSettings(video, caps) };
  const isVeo = model?.model_id.startsWith("veo-") ?? false;
  const durations = isVeo && clip.resolution !== "720p" ? [8] : caps.durations;
  if (!durations.includes(clip.duration)) clip.duration = durations[0];

  const takesFiles = kind === "image" || kind === "video" || kind === "text";
  const maxFiles = kind === "video" ? 1 : 10;
  const sent = takesFiles ? files.slice(0, maxFiles) : [];

  const addFiles = async (list: FileList | File[]) => {
    setError(null);
    const images = Array.from(list).filter((f) => f.type.startsWith("image/"));
    if (images.some((f) => f.size > MAX_FILE_BYTES)) setError("Cada imagen puede pesar hasta 20 MB.");
    try {
      const read = await Promise.all(images.filter((f) => f.size <= MAX_FILE_BYTES).map(readImage));
      // En video hay un solo primer fotograma: el nuevo reemplaza al anterior.
      setFiles((prev) => (kind === "video" ? [...read, ...prev] : [...prev, ...read]).slice(0, maxFiles));
    } catch {
      setError("No se pudo leer la imagen.");
    }
  };

  const problem = !project
    ? "Elige un proyecto para empezar."
    : ready && !config
      ? "No se pudieron cargar los modelos del proyecto. Vuelve a elegirlo."
      : ready && !model
        ? `Este proyecto no tiene modelos de ${current.label.toLowerCase()} habilitados.`
        : null;
  const canSend = !!project && !!model && prompt.trim() !== "" && !busy;

  const submit = () => {
    if (!canSend || !project || !model) return;
    const base = { project, modelId: model.id, prompt: kind === "image" || kind === "video" ? composePrompt(prompt.trim(), look, kind) : prompt.trim(), files: sent };
    if (kind === "image") onCreate({ ...base, type: "image", aspectRatio: image.aspectRatio, size: imageSize, count: image.count });
    else if (kind === "video") onCreate({ ...base, type: "video", ...clip });
    else if (kind === "audio") onCreate({ ...base, type: model.api_backend === "chirp" ? "audio_hd" : "audio", voiceId: voice });
    else if (kind === "music") onCreate({ ...base, type: "music", duration: seconds });
    else onCreate({ ...base, type: "text" });
  };

  return (
    <section
      aria-label="Crear"
      className="w-full rounded-[20px] bg-card p-3"
      onDragOver={(e) => takesFiles && e.preventDefault()}
      onDrop={(e) => {
        if (!takesFiles) return;
        e.preventDefault();
        void addFiles(e.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap items-center gap-1">
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            aria-pressed={k.id === kind}
            onClick={() => setKind(k.id)}
            className={cn(
              "h-11 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors",
              k.id === kind ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {k.label}
          </button>
        ))}
        <ProjectPicker projects={projects} value={project} onSelect={onProjectChange} className="ml-auto hover:bg-muted" />
      </div>

      <label htmlFor={promptId} className="sr-only">Descripción</label>
      <textarea data-draft
        id={promptId}
        rows={3}
        value={prompt}
        placeholder={current.placeholder}
        onChange={(e) => setPrompt(e.target.value)}
        onPaste={(e) => {
          if (takesFiles && e.clipboardData.files.length > 0) {
            e.preventDefault();
            void addFiles(e.clipboardData.files);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        className="block max-h-72 min-h-24 w-full resize-none bg-transparent px-2 pb-1 pt-4 text-[17px] leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground"
      />

      {sent.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-2 pb-3">
          {sent.map((f, i) => (
            <li key={`${f.name}-${i}`} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- archivo local, aún sin subir */}
              <img src={f.dataUrl} alt={f.name} className="h-16 w-16 rounded-xl object-cover" />
              <button
                type="button"
                aria-label={`Quitar ${f.name}`}
                onClick={() => setFiles((prev) => prev.filter((x) => x !== f))}
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-foreground text-background"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {(kind === "image" || kind === "video") && (
        <div className="pb-2 pt-2">
          <PromptGuide
            kind={kind}
            projectId={projectId}
            prompt={prompt}
            onPromptChange={setPrompt}
            look={look}
            onLookChange={setLook}
            hasReferences={sent.length > 0}
            disabled={busy}
          />
          <LookChips kind={kind} look={look} onLookChange={setLook} className="pt-2" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {takesFiles && (
          <>
            <button type="button" onClick={() => fileInput.current?.click()} className={cn(chip, "font-semibold")}>
              <Plus className="h-4 w-4" aria-hidden /> {kind === "video" ? "Primer fotograma" : "Referencia"}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple={kind !== "video"}
              hidden
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </>
        )}
        {model && (
          <Chip
            label="Modelo"
            value={String(model.id)}
            options={models.map((m) => ({ value: String(m.id), label: m.display_name }))}
            onChange={(v) => setModelIds((prev) => ({ ...prev, [kind]: Number(v) }))}
          />
        )}
        {model && kind === "image" && (
          <>
            <Chip label="Proporción" value={image.aspectRatio} options={same(["16:9", "9:16", "1:1", "4:3", "3:4"])} onChange={(aspectRatio) => setImage({ ...image, aspectRatio })} />
            <Chip label="Resolución" value={imageSize} options={same(imageSizes)} onChange={(size) => setImage({ ...image, size })} />
            <Chip
              label="Cantidad"
              value={String(image.count)}
              options={same(pinUnlocked ? [1, 2, 3, 4] : [1, 2], (n) => (Number(n) === 1 ? "1 imagen" : `${n} imágenes`))}
              onChange={(n) => setImage({ ...image, count: Number(n) })}
            />
          </>
        )}
        {model && kind === "video" && (
          <>
            <Chip label="Proporción" value={clip.aspectRatio} options={same(caps.aspectRatios)} onChange={(aspectRatio) => setVideo({ ...clip, aspectRatio })} />
            {caps.hasDurationControl !== false && (
              <Chip label="Duración" value={String(clip.duration)} options={same(durations, (n) => `${n} segundos`)} onChange={(n) => setVideo({ ...clip, duration: Number(n) })} />
            )}
            {caps.hasResolutionControl !== false && (
              <Chip label="Resolución" value={clip.resolution} options={same(caps.resolutions)} onChange={(resolution) => setVideo({ ...clip, resolution })} />
            )}
          </>
        )}
        {model && kind === "audio" && (
          <Chip label="Voz" value={voice} options={AUDIO_VOICES.map((v) => ({ value: v.id, label: `Voz ${v.name}` }))} onChange={setVoice} />
        )}
        {model && kind === "music" && (
          <Chip
            label="Duración"
            value={String(seconds)}
            options={same(MUSIC_SECONDS, (n) => (Number(n) < 60 ? `${n} segundos` : Number(n) === 60 ? "1 minuto" : `${Number(n) / 60} minutos`))}
            onChange={(n) => setSeconds(Number(n))}
          />
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          className="ml-auto inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-7 text-[15px] font-bold text-brand-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Generar
        </button>
      </div>
      {(error || problem) && (
        <p role="status" className="px-2 pt-3 text-sm text-muted-foreground">{error ?? problem}</p>
      )}
    </section>
  );
}
