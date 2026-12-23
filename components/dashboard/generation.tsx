"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { AudioLines, ChevronLeft, ChevronRight, CircleAlert, ExternalLink, Hourglass, MessageSquareText, Music, Play } from "lucide-react";
import { thumbUrl } from "@/components/canvas/lib/thumb";
import { count, usd } from "@/components/dashboard/activity";
import { QuietButton } from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn, formatDateLocal, formatDateTimeLocal } from "@/lib/utils";

// Un resultado en Generaciones: su miniatura y el visor.

export interface Generation {
  key: string;
  kind: "image" | "video" | "audio" | "music" | "text" | "failed" | "pending" | "topaz_image" | "topaz_video";
  /** Archivo que subió la persona, no generado. */
  uploaded: boolean;
  createdAt: string;
  url: string | null;
  fileSize: number | null;
  duration: number | null;
  format: string | null;
  model: string | null;
  prompt: string | null;
  content: string | null;
  thought: string | null;
  tokens: number;
  cost: number;
  credits: number | null;
  conversation: { id: number; title: string | null; type: string; href: string | null };
  project: string | null;
  client: string | null;
  user: string | null;
  deleted: boolean;
}

export const KIND_LABEL: Record<Generation["kind"], string> = {
  image: "Imagen",
  video: "Video",
  audio: "Voz",
  music: "Música",
  text: "Texto",
  failed: "Falló",
  pending: "Sin terminar",
  topaz_image: "Imagen Topaz",
  topaz_video: "Video Topaz",
};

/** Costos de una sola pieza: bajo un centavo se muestran más decimales. */
export const money = (n: number) => (n > 0 && n < 0.01 ? `US$${n.toLocaleString("es-CL", { maximumFractionDigits: 4 })}` : usd(n));
export const credits = (n: number) => `${count(n)} ${n === 1 ? "crédito" : "créditos"}`;
const isImage = (g: Generation) => g.kind === "image" || g.kind === "topaz_image";
const isVideo = (g: Generation) => g.kind === "video" || g.kind === "topaz_video";
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const size = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toLocaleString("es-CL", { maximumFractionDigits: 1 })} MB` : `${count(Math.ceil(bytes / 1024))} KB`);
const origin = (type: string) => (type === "canvas" ? "Canvas" : type === "full" ? "Estudio" : null);

function Preview({ g }: { g: Generation }) {
  if (g.url && isImage(g)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={thumbUrl(g.url, 640)} alt="" loading="lazy" className="h-full w-full object-cover" />;
  }
  if (g.url && isVideo(g)) {
    return (
      <>
        <video
          src={g.url}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
          onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
          onMouseLeave={(e) => {
            e.currentTarget.pause();
            e.currentTarget.currentTime = 0;
          }}
        />
        <Play className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 fill-white text-white drop-shadow" aria-hidden />
      </>
    );
  }
  if (g.kind === "text" && g.content?.trim()) return <p className="mx-4 mt-11 line-clamp-6 text-left text-[13px] leading-snug text-muted-foreground">{g.content}</p>;
  const Icon = g.kind === "music" ? Music : g.kind === "audio" ? AudioLines : g.kind === "failed" ? CircleAlert : g.kind === "pending" ? Hourglass : MessageSquareText;
  return (
    <span className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <Icon className="h-7 w-7" aria-hidden />
      {KIND_LABEL[g.kind]}
      {g.duration ? ` ${time(g.duration)}` : ""}
    </span>
  );
}

export function GenerationTile({ generation: g, onOpen }: { generation: Generation; onOpen: () => void }) {
  const title = g.prompt || g.content || g.conversation.title || KIND_LABEL[g.kind];
  const tag = g.deleted ? "Eliminada" : g.uploaded ? "Subida" : g.kind.startsWith("topaz") ? "Topaz" : origin(g.conversation.type);
  return (
    <button type="button" onClick={onOpen} className="group block w-full cursor-pointer rounded-2xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className={cn("relative block aspect-square overflow-hidden rounded-2xl bg-card transition-opacity group-hover:opacity-90", g.deleted && "opacity-50")}>
        <Preview g={g} />
        {tag && <span className="absolute right-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-xs font-semibold text-white">{tag}</span>}
      </span>
      <span className="mt-2 block truncate px-1 text-sm font-semibold">{title}</span>
      <span className="block truncate px-1 text-[13px] text-muted-foreground">{[g.client, g.project].filter(Boolean).join(", ") || "Sin proyecto"}</span>
      <span className="flex justify-between gap-2 px-1 text-[13px] text-muted-foreground">
        <span className="truncate">{g.user}</span>
        <span className="shrink-0">{formatDateLocal(g.createdAt)}</span>
      </span>
    </button>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2.5 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right">{children}</dd>
    </div>
  );
}

function TextBlock({ title, children }: { title: string; children: string }) {
  return (
    <section>
      <h3 className="mb-1.5 text-sm text-muted-foreground">{title}</h3>
      <p className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">{children}</p>
    </section>
  );
}

export function GenerationViewer({ generation: g, position, onStep, onClose }: {
  generation: Generation;
  position: string;
  onStep?: (by: 1 | -1) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!onStep) return;
    const onKey = (e: KeyboardEvent) => {
      // En un reproductor las flechas adelantan y retroceden.
      if (e.target instanceof HTMLMediaElement) return;
      if (e.key === "ArrowRight") onStep(1);
      if (e.key === "ArrowLeft") onStep(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStep]);

  const media = g.url && !["text", "failed", "pending"].includes(g.kind);
  // En las piezas con archivo el contenido suele repetir el prompt.
  const answer = g.content && g.content !== g.prompt ? g.content : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-none flex-col gap-0 overflow-y-auto rounded-2xl bg-popover p-0 sm:max-w-none lg:w-[min(1280px,calc(100vw-4rem))] lg:flex-row lg:overflow-hidden">
        <div className={cn("flex min-h-0 min-w-0 shrink-0 items-center justify-center bg-black/40 lg:flex-1 lg:shrink", !media && "hidden")}>
          {media && isImage(g) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={g.key} src={thumbUrl(g.url, 1920)} alt={g.prompt ?? g.conversation.title ?? "Imagen generada"} className="max-h-[55dvh] w-full object-contain lg:max-h-[92dvh]" />
          )}
          {media && isVideo(g) && <video key={g.key} src={g.url!} controls autoPlay className="max-h-[55dvh] w-full lg:max-h-[92dvh]" />}
          {media && (g.kind === "audio" || g.kind === "music") && <audio key={g.key} src={g.url!} controls autoPlay className="m-8 w-full max-w-xl" />}
        </div>
        <div className={cn("flex flex-col gap-6 p-6 lg:overflow-y-auto", media ? "lg:w-[400px] lg:shrink-0" : "w-full")}>
          <div className="pr-10">
            <DialogTitle className="font-display text-[22px] font-normal leading-tight">{g.conversation.title || "Sin título"}</DialogTitle>
            <DialogDescription className="mt-1">
              {[KIND_LABEL[g.kind], g.uploaded && "archivo subido", origin(g.conversation.type), g.deleted && "eliminada"].filter(Boolean).join(", ")}
            </DialogDescription>
          </div>
          {g.prompt && <TextBlock title="Prompt">{g.prompt}</TextBlock>}
          {answer && <TextBlock title={g.kind === "failed" ? "Error" : g.kind === "text" ? "Respuesta" : "Texto del resultado"}>{answer}</TextBlock>}
          {g.thought && (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer">Razonamiento del modelo</summary>
              <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap">{g.thought}</p>
            </details>
          )}
          <dl>
            <Detail label="Proyecto">{[g.client, g.project].filter(Boolean).join(", ") || "Sin proyecto"}</Detail>
            <Detail label="Persona">{g.user}</Detail>
            <Detail label="Fecha">{formatDateTimeLocal(g.createdAt)}</Detail>
            {g.model && <Detail label="Modelo">{g.model}</Detail>}
            {g.format && <Detail label="Formato">{g.format}</Detail>}
            {g.duration && <Detail label="Duración">{time(g.duration)}</Detail>}
            {g.fileSize && <Detail label="Tamaño">{size(g.fileSize)}</Detail>}
            {g.tokens > 0 && <Detail label="Tokens">{count(g.tokens)}</Detail>}
            <Detail label="Costo">{g.credits !== null ? credits(g.credits) : money(g.cost)}</Detail>
          </dl>
          <div className="flex flex-wrap gap-2">
            {g.conversation.href && <QuietButton asChild><Link href={g.conversation.href}>Abrir conversación</Link></QuietButton>}
            {media && (
              <QuietButton asChild>
                <a href={g.url!} target="_blank" rel="noopener noreferrer">Ver original <ExternalLink aria-hidden /></a>
              </QuietButton>
            )}
          </div>
          {onStep && (
            <div className="mt-auto flex items-center justify-between text-sm text-muted-foreground">
              <Button variant="ghost" size="icon" aria-label="Anterior" onClick={() => onStep(-1)} className="h-11 w-11 rounded-xl"><ChevronLeft aria-hidden /></Button>
              <span className="tabular-nums">{position}</span>
              <Button variant="ghost" size="icon" aria-label="Siguiente" onClick={() => onStep(1)} className="h-11 w-11 rounded-xl"><ChevronRight aria-hidden /></Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
