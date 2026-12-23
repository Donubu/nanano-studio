"use client";

import { useState, type ReactNode } from "react";
import { thumbUrl } from "@/components/canvas/lib/thumb";
import { WorkTypeIcon } from "./work-type";
import type { Cover } from "./types";

interface WorkCardProps {
  title: string;
  type: string | null | undefined;
  meta: string;
  cover: Cover | null | undefined;
  onOpen: () => void;
  /** Botón sobre la portada (p. ej. archivar); visible al pasar el puntero o con foco. */
  action?: ReactNode;
}

/** Un trabajo: su portada real (o el ícono de su tipo), título y dónde está. */
export function WorkCard({ title, type, meta, cover, onOpen, action }: WorkCardProps) {
  // Hay archivos antiguos que ya no existen en el bucket: queda el ícono.
  const [broken, setBroken] = useState<string | null>(null);
  const image = cover?.image && cover.image !== broken ? cover.image : null;
  const video = cover?.video && cover.video !== broken ? cover.video : null;

  return (
    <div className="group relative min-w-0">
      <button type="button" onClick={onOpen} title={title} className="block w-full cursor-pointer rounded-2xl text-left">
        <span className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-2xl bg-card text-muted-foreground">
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element -- ya viene achicada por /_next/image
            <img
              src={thumbUrl(image, 640)}
              alt=""
              loading="lazy"
              onError={() => setBroken(image)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
            />
          ) : video ? (
            <video src={`${video}#t=0.1`} onError={() => setBroken(video)} preload="metadata" muted playsInline className="h-full w-full object-cover" />
          ) : (
            <WorkTypeIcon type={type} className="h-9 w-9" />
          )}
        </span>
        <span className="block truncate px-0.5 pt-3 font-semibold">{title}</span>
        <span className="flex items-center gap-1.5 px-0.5 pt-0.5 text-[13px] text-muted-foreground">
          <WorkTypeIcon type={type} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{meta}</span>
        </span>
      </button>
      {action && (
        <div className="absolute right-2 top-2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {action}
        </div>
      )}
    </div>
  );
}

export function WorkGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-5 gap-y-6">{children}</div>;
}
