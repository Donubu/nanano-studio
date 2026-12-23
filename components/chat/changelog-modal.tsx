"use client";

import { useState } from "react";
import { send } from "@/components/dashboard/send";
import { BrandButton, dialogClass } from "@/components/dashboard/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface Changelog {
  id: number;
  version: string;
  title: string;
  content: string;
  image_url: string | null;
}

/** Estilo del contenido: el mismo en el aviso y mientras se escribe. */
export const changelogProse =
  "text-sm text-muted-foreground [&_a]:underline [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:font-semibold [&_h3]:text-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-3 [&_p:empty]:hidden [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_li+li]:mt-2";

/** Aviso de novedades al entrar. En `preview` (Administración) no queda como visto. */
export function ChangelogModal({ changelog, onClose, preview = false }: { changelog: Changelog; onClose: () => void; preview?: boolean }) {
  const [brokenImage, setBrokenImage] = useState(false);
  const close = () => {
    onClose();
    if (!preview) void send("/api/changelog/seen", "POST", { changelogId: changelog.id });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className={cn(dialogClass, "sm:max-w-md")} showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="font-display text-[22px] leading-tight font-normal">{changelog.title}</DialogTitle>
          <DialogDescription>Versión {changelog.version}</DialogDescription>
        </DialogHeader>
        {changelog.image_url && !brokenImage && (
          // Puede venir de cualquier dominio: next/image solo acepta los configurados.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={changelog.image_url} alt="" onError={() => setBrokenImage(true)} className="aspect-video w-full rounded-xl object-cover" />
        )}
        <div className={changelogProse} dangerouslySetInnerHTML={{ __html: changelog.content }} />
        <DialogFooter>
          <BrandButton onClick={close} className="w-full sm:w-auto">Entendido</BrandButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
