"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImageUp, Loader2 } from "lucide-react";
import { uploadFileToS3 } from "@/components/canvas/lib/canvas-upload";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Sube fotos del computador para usarlas desde Claude ("usa la que acabo de
// subir"): el chat de Claude no puede mandar sus adjuntos al MCP. Quedan en las
// subidas del proyecto y el MCP las entrega en que_estoy_viendo.

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 20;
const MAX_FILES = 10;

export function UploadReference({ projectId, className }: { projectId: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [done, setDone] = useState<{ url: string; name: string }[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const upload = useCallback(async (list: File[]) => {
    if (list.length === 0) return;
    const problems: string[] = [];
    if (list.length > MAX_FILES) problems.push(`Se suben hasta ${MAX_FILES} imágenes a la vez; quedaron fuera ${list.length - MAX_FILES}.`);
    const files = list.slice(0, MAX_FILES).filter((f) => {
      if (!TYPES.includes(f.type)) problems.push(`${f.name}: usa JPG, PNG o WebP.`);
      else if (f.size > MAX_MB * 1024 * 1024) problems.push(`${f.name}: pesa más de ${MAX_MB} MB.`);
      else return true;
      return false;
    });
    setErrors(problems);
    setBusy(true);
    // De a una: así quedan guardadas en el orden en que se eligieron.
    for (const file of files) {
      try {
        const url = await uploadFileToS3(file, projectId);
        setDone((prev) => [...prev, { url, name: file.name }]);
      } catch {
        setErrors((prev) => [...prev, `${file.name}: no se pudo subir. Intenta de nuevo.`]);
      }
    }
    setBusy(false);
  }, [projectId]);

  useEffect(() => {
    if (!open || busy) return;
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      void upload(files);
    };
    // En captura: el canvas y el chat también escuchan "pegar".
    window.addEventListener("paste", paste, true);
    return () => window.removeEventListener("paste", paste, true);
  }, [open, busy, upload]);

  const change = (next: boolean) => {
    if (next) {
      setDone([]);
      setErrors([]);
    }
    setOpen(next);
  };

  return (
    <>
      <button type="button" onClick={() => change(true)} title="Subir referencia" aria-label="Subir referencia" className={className}>
        <ImageUp className="h-4 w-4 shrink-0" aria-hidden />
        <span className="hidden lg:inline">Subir referencia</span>
      </button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Subir referencia</DialogTitle>
            <DialogDescription>Fotos de tu computador para usarlas desde Claude en este proyecto.</DialogDescription>
          </DialogHeader>
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOver(false);
              if (!busy) void upload([...e.dataTransfer.files]);
            }}
            className={cn(
              "flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed p-5 text-sm transition-colors hover:bg-accent disabled:cursor-default",
              over && "border-brand bg-accent",
            )}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <ImageUp className="h-5 w-5" aria-hidden />}
            <span className="font-semibold">{busy ? "Subiendo…" : "Elige, arrastra o pega imágenes"}</span>
            <span className="text-xs text-muted-foreground">JPG, PNG o WebP, hasta {MAX_MB} MB</span>
          </button>
          <input
            ref={input}
            type="file"
            accept={TYPES.join(",")}
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void upload(files);
            }}
          />
          <div aria-live="polite" className="space-y-3 empty:hidden">
            {errors.map((e) => <p key={e} className="text-sm text-destructive">{e}</p>)}
            {done.length > 0 && (
              <>
                <ul className="flex flex-wrap gap-2">
                  {done.map((d) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <li key={d.url}><img src={d.url} alt={d.name} title={d.name} className="h-16 w-16 rounded-xl object-cover" /></li>
                  ))}
                </ul>
                <p className="text-sm">
                  Listo. Dile a Claude: <span className="font-semibold">“usa {done.length > 1 ? "las fotos que acabo de subir" : "la foto que acabo de subir"} como referencia para…”</span>
                </p>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
