"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Logo del cliente; si el archivo no carga, no se muestra nada. */
export function ClientLogo({ src, className }: { src: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || broken === src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- puede venir de cualquier host
    <img src={src} alt="" onError={() => setBroken(src)} className={cn("bg-white object-contain", className)} />
  );
}
