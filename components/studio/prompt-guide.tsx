"use client";

// Ayuda para escribir: dirección visual (tarjetas con ejemplos), combinaciones
// guardadas y "Mejorar prompt". La comparten Inicio, Estudio y las
// conversaciones de imagen y video.

import { useEffect, useId, useRef, useState } from "react";
import { Bookmark, Check, Loader2, SlidersHorizontal, Trash2, Undo2, WandSparkles, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cleanLook, groupsFor, lookLabel, toggleLook, type LookKind } from "@/lib/look";
import { cn } from "@/lib/utils";

interface Recipe {
  id: number;
  name: string;
  look: string[];
  canDelete: boolean;
}

interface PromptGuideProps {
  kind: LookKind;
  projectId: number | null;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  look: string[];
  onLookChange: (look: string[]) => void;
  hasReferences?: boolean;
  disabled?: boolean;
  /** En teléfono, solo los íconos. */
  compact?: boolean;
}

const pill =
  "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-muted px-3.5 text-sm font-medium transition-colors hover:bg-foreground/15 disabled:cursor-not-allowed disabled:opacity-40";

export function PromptGuide({ kind, projectId, prompt, onPromptChange, look, onLookChange, hasReferences, disabled, compact }: PromptGuideProps) {
  const text = compact ? "max-md:sr-only" : undefined;
  const button = cn(pill, compact && "max-md:w-10 max-md:justify-center max-md:px-0");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Texto antes y después de la última mejora: deshacer solo si no se siguió editando.
  const [improved, setImproved] = useState<{ before: string; after: string } | null>(null);
  const latest = useRef(prompt);
  useEffect(() => {
    latest.current = prompt;
  }, [prompt]);
  const active = cleanLook(look, kind);

  const enhance = async () => {
    const before = prompt;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/prompts/enhance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: before, kind, look: active, projectId, hasReferences: !!hasReferences }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.prompt) throw new Error(data?.error || "No se pudo mejorar el prompt.");
      // Si mientras tanto siguió escribiendo o envió, no se le pisa el texto.
      if (latest.current !== before) return;
      onPromptChange(data.prompt);
      setImproved({ before, after: data.prompt });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo mejorar el prompt.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setOpen(true)} disabled={disabled} title="Dirección visual" className={button}>
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden /> <span className={text}>Dirección visual</span>
      </button>
      <button type="button" onClick={enhance} disabled={disabled || busy || prompt.trim().length < 3} title="Mejorar prompt" className={button}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <WandSparkles className="h-4 w-4" aria-hidden />}
        <span className={text}>{busy ? "Mejorando…" : "Mejorar prompt"}</span>
      </button>
      {improved && improved.after === prompt && (
        <button
          type="button"
          onClick={() => {
            onPromptChange(improved.before);
            setImproved(null);
          }}
          title="Volver a mi texto"
          className={cn(button, "bg-transparent text-muted-foreground hover:text-foreground")}
        >
          <Undo2 className="h-4 w-4 shrink-0" aria-hidden /> <span className={text}>Volver a mi texto</span>
        </button>
      )}
      {error && <p role="status" className="w-full text-sm text-muted-foreground">{error}</p>}
      <LookDialog open={open} onOpenChange={setOpen} kind={kind} projectId={projectId} look={active} onLookChange={onLookChange} />
    </div>
  );
}

/** Opciones elegidas, en su propia línea bajo los botones. */
export function LookChips({ kind, look, onLookChange, className }: Pick<PromptGuideProps, "kind" | "look" | "onLookChange"> & { className?: string }) {
  const labelId = useId();
  const active = cleanLook(look, kind);
  if (active.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <span id={labelId} className="pr-1 text-xs text-muted-foreground">Dirección visual aplicada:</span>
      <ul aria-labelledby={labelId} className="contents">
      {active.map((id) => (
        <li key={id}>
          <button
            type="button"
            onClick={() => onLookChange(look.filter((x) => x !== id))}
            aria-label={`Quitar ${lookLabel(id)}`}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-muted px-2 text-xs font-medium transition-colors hover:bg-foreground/15"
          >
            {lookLabel(id)} <X className="h-3 w-3" aria-hidden />
          </button>
        </li>
      ))}
      </ul>
    </div>
  );
}

function LookDialog({ open, onOpenChange, kind, projectId, look, onLookChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: LookKind;
  projectId: number | null;
  look: string[];
  onLookChange: (look: string[]) => void;
}) {
  const groups = groupsFor(kind);
  const [tab, setTab] = useState<string>("");
  const [loaded, setLoaded] = useState<{ projectId: number; recipes: Recipe[] } | null>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const group = groups.find((g) => g.id === tab) ?? (tab === "combinaciones" ? null : groups[0]);
  const recipes = loaded && loaded.projectId === projectId ? loaded.recipes : [];

  useEffect(() => {
    if (!open || projectId === null) return;
    let cancelled = false;
    fetch(`/api/projects/${projectId}/looks`)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => [])
      .then((list) => !cancelled && setLoaded({ projectId, recipes: list }));
    return () => {
      cancelled = true;
    };
  }, [open, projectId]);

  const save = async () => {
    if (projectId === null || !name.trim() || look.length === 0) return;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/projects/${projectId}/looks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, look }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setError("No se pudo guardar la combinación.");
      return;
    }
    const recipe: Recipe = await res.json();
    setLoaded({ projectId, recipes: [...recipes, recipe] });
    setName("");
    setTab("combinaciones");
  };

  const remove = async (recipe: Recipe) => {
    if (projectId === null || !confirm(`¿Borrar la combinación "${recipe.name}"? La pierden todos los que la usan.`)) return;
    const res = await fetch(`/api/projects/${projectId}/looks?id=${recipe.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) setError("No se pudo borrar la combinación.");
    else setLoaded({ projectId, recipes: recipes.filter((r) => r.id !== recipe.id) });
  };

  const tabs = [...groups.map((g) => ({ id: g.id, label: g.label, on: g.options.some((o) => look.includes(o.id)) })),
    ...(projectId !== null ? [{ id: "combinaciones", label: "Combinaciones", on: false }] : [])];
  const current = group?.id ?? "combinaciones";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(720px,90dvh)] flex-col gap-0 overflow-hidden rounded-[20px] border-0 bg-card p-0 sm:max-w-4xl">
        <div className="px-6 pb-4 pt-6">
          <DialogTitle className="font-display text-2xl">Dirección visual</DialogTitle>
          <DialogDescription className="pt-1">Elige cómo se ve y se suma a tu prompt al generar.</DialogDescription>
        </div>
        <div role="tablist" aria-label="Categorías" className="flex shrink-0 gap-1 overflow-x-auto px-5 pb-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === current}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors",
                t.id === current ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              {t.on && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-label="con selección" />}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-1">
          {group ? (
            <>
              {group.max > 1 && <p className="pb-3 text-sm text-muted-foreground">Puedes combinar hasta {group.max}.</p>}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {group.options.map((o) => {
                  const on = look.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={on}
                      title={o.text}
                      onClick={() => onLookChange(toggleLook(look, o.id))}
                      className={cn(
                        "group cursor-pointer overflow-hidden rounded-2xl bg-muted text-left outline-2 outline-offset-2 outline-transparent transition-[outline-color]",
                        on && "outline-brand",
                      )}
                    >
                      <span className="relative block aspect-[4/3] overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element -- miniatura fija de public/looks */}
                        <img
                          src={`/looks/${group.videoOnly ? "base" : o.id}.webp`}
                          alt=""
                          loading="lazy"
                          className={cn("h-full w-full object-cover", group.videoOnly && "look-move")}
                          style={group.videoOnly ? { animationName: `look-${o.id}` } : undefined}
                        />
                        {on && (
                          <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-brand text-brand-foreground">
                            <Check className="h-4 w-4" aria-hidden />
                          </span>
                        )}
                      </span>
                      <span className="block px-3 py-2.5 text-sm font-semibold">{o.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : recipes.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              Todavía no hay combinaciones. Elige opciones y guárdalas abajo: las verá todo el equipo en los proyectos de este cliente.
            </p>
          ) : (
            <ul>
              {recipes.map((r) => (
                <li key={r.id} className="flex items-center gap-2 border-b border-border">
                  <button type="button" onClick={() => onLookChange(cleanLook(r.look, kind))} className="min-w-0 flex-1 cursor-pointer py-3 text-left">
                    <span className="block truncate font-semibold">{r.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">{r.look.map(lookLabel).join(", ")}</span>
                  </button>
                  {r.canDelete && (
                    <button type="button" aria-label={`Borrar ${r.name}`} onClick={() => remove(r)} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground">
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border px-6 py-4">
          {look.length > 0 && projectId !== null && (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                aria-label="Nombre de la combinación"
                placeholder="Nombre de la combinación"
                className="h-11 w-48 rounded-xl bg-muted px-3.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button type="submit" disabled={saving || !name.trim()} className={cn(pill, "h-11")}>
                <Bookmark className="h-4 w-4" aria-hidden /> Guardar combinación
              </button>
            </form>
          )}
          {error && <p role="status" className="text-sm text-destructive">{error}</p>}
          <div className="ml-auto flex gap-2">
            {look.length > 0 && (
              <button type="button" onClick={() => onLookChange([])} className={cn(pill, "h-11 bg-transparent")}>Quitar todo</button>
            )}
            <button type="button" onClick={() => onOpenChange(false)} className="h-11 cursor-pointer rounded-xl bg-brand px-6 text-sm font-bold text-brand-foreground">
              Listo
            </button>
          </div>
        </div>
      </DialogContent>
      <style>{MOVES}</style>
    </Dialog>
  );
}

// Los movimientos se muestran animando la misma foto. Va acá y no en
// globals.css para que cada opción nueva quede junto a su vista previa.
const MOVES = `
.look-move{animation-duration:3.2s;animation-timing-function:ease-in-out;animation-iteration-count:infinite;animation-direction:alternate;transform:scale(1.25)}
@keyframes look-camara-fija{from,to{transform:scale(1.05)}}
@keyframes look-acercamiento{from{transform:scale(1)}to{transform:scale(1.6)}}
@keyframes look-alejamiento{from{transform:scale(1.7)}to{transform:scale(1)}}
@keyframes look-paneo{from{transform:scale(1.4) translateX(13%)}to{transform:scale(1.4) translateX(-13%)}}
@keyframes look-tilt{from{transform:scale(1.4) translateY(-13%)}to{transform:scale(1.4) translateY(13%)}}
@keyframes look-travelling{from{transform:perspective(500px) rotateY(5deg) scale(1.45) translateX(11%)}to{transform:perspective(500px) rotateY(-5deg) scale(1.45) translateX(-11%)}}
@keyframes look-orbita{from{transform:perspective(420px) rotateY(20deg) scale(1.45)}to{transform:perspective(420px) rotateY(-20deg) scale(1.45)}}
@keyframes look-grua{from{transform:perspective(500px) rotateX(-6deg) scale(1.5) translateY(-10%)}to{transform:perspective(500px) rotateX(10deg) scale(1.25) translateY(6%)}}
@keyframes look-camara-en-mano{0%{transform:scale(1.2) translate(0,0)}20%{transform:scale(1.2) translate(2%,-1.5%) rotate(.6deg)}40%{transform:scale(1.2) translate(-1.5%,1%) rotate(-.5deg)}60%{transform:scale(1.2) translate(1%,2%) rotate(.4deg)}80%{transform:scale(1.2) translate(-2%,-1%) rotate(-.7deg)}100%{transform:scale(1.2) translate(1%,1%)}}
@keyframes look-zoom-rapido{0%,70%{transform:scale(1)}85%,100%{transform:scale(1.9)}}
@media (prefers-reduced-motion:reduce){.look-move{animation:none}}
`;
