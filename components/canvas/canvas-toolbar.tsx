"use client";

// Controles del canvas en dos lugares: arriba el estado, los resultados y un
// menú con lo ocasional (CanvasToolbar); abajo, agregar nodos (CanvasDock).

import { useEffect, useState } from "react";
import {
  AlertCircle, AlertTriangle, BookmarkPlus, Bot, Check, ChevronsDownUp, ChevronsUpDown, Copy, Eye, Film, Hand,
  History, ImageIcon, ImagePlus, Images, LayoutGrid, LayoutTemplate, Link2, Loader2, Lock, MessageSquare,
  MoreHorizontal, MousePointer2, Palette, Play, Plus, Save, Settings, Sparkles, StickyNote, Type, Unlock, UserRound, Video,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { CanvasNodeType } from "./lib/canvas-types";

type Icon = typeof MessageSquare;

interface CanvasToolbarProps {
  // Ejecutar el canvas: solo lo que falta o todo de nuevo.
  onRun: (mode: "pending" | "all") => void;
  runMessage?: string;
  runnableCount: number;
  pendingCount: number;
  onClone: () => void;
  onLockAll: () => void;
  onReorder: () => void;
  // Colapsar / expandir todos los nodos (solo el título).
  onCollapseAll: () => void;
  onExpandAll: () => void;
  canCollapseAll: boolean;
  canExpandAll: boolean;
  // Generaciones desactualizadas (un Personaje o Escena vinculada cambió).
  staleCount?: number;
  onShowStale?: () => void;
  onSaveTemplate: () => void;
  onOpenTemplates: () => void;
  // Ajuste al arrastrar: guías inteligentes y cuadrícula.
  snapGuides: boolean;
  snapGrid: boolean;
  onSnapChange: (patch: { guides?: boolean; grid?: boolean }) => void;
  isExecuting: boolean;
  isAllLocked: boolean;
  saveStatus?: "idle" | "saving" | "saved" | "error";
  lastSavedAt?: number | null;
  nodeCount: number;
  onOpenHistory: () => void;
  // Panel con los links y descargas de los videos del canvas (si tiene).
  videoCount?: number;
  onOpenVideos: () => void;
  // Catálogo de las imágenes del canvas, propias y vinculadas (si tiene).
  imageCount?: number;
  onOpenImages: () => void;
  // Lock de edición: si false, el usuario está en solo-ver y no se muestran
  // herramientas de escritura, sino quién edita.
  canEdit: boolean;
  editorName?: string | null;
}

const topButton =
  "inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-card px-3.5 text-sm font-semibold shadow-lg transition-colors hover:bg-muted";
// En teléfono queda el ícono con la cantidad.
const Count = ({ n }: { n: number }) => <span><span className="max-md:hidden">(</span>{n}<span className="max-md:hidden">)</span></span>;
const item = "min-h-10 cursor-pointer gap-3 rounded-xl px-3";

/** Izquierda: guardado o quién edita, y lo que quedó desactualizado. */
export function CanvasStatus({ canEdit, editorName, saveStatus = "idle", lastSavedAt = null, staleCount = 0, onShowStale }: Pick<
  CanvasToolbarProps, "canEdit" | "editorName" | "saveStatus" | "lastSavedAt" | "staleCount" | "onShowStale"
>) {
  return (
    <div className="flex flex-wrap items-center gap-2 max-md:flex-col max-md:items-start">
      {canEdit ? (
        <SaveStatus saveStatus={saveStatus} lastSavedAt={lastSavedAt} />
      ) : (
        <div className="flex h-10 items-center gap-1.5 rounded-xl bg-card px-3 text-xs text-amber-700 shadow-lg dark:text-amber-400">
          <Eye className="h-4 w-4" aria-hidden />
          <span className="font-semibold">Solo lectura</span>
          {editorName && <span className="truncate text-muted-foreground max-md:max-w-36">Edita {editorName}</span>}
        </div>
      )}
      {canEdit && staleCount > 0 && onShowStale && (
        <button
          type="button"
          onClick={onShowStale}
          className={cn(topButton, "text-amber-700 dark:text-amber-300")}
          title="Generaciones hechas con una versión anterior de un Personaje o Escena vinculada. Clic para seleccionarlas y verlas."
        >
          <AlertTriangle className="h-4 w-4" aria-hidden />
          {staleCount} {staleCount === 1 ? "desactualizado" : "desactualizados"}
        </button>
      )}
    </div>
  );
}

/** Derecha: resultados y menú con lo que se usa de vez en cuando. */
export function CanvasToolbar({
  onRun, runMessage, runnableCount, pendingCount,
  onClone, onLockAll, onReorder, onCollapseAll, onExpandAll, canCollapseAll, canExpandAll,
  onSaveTemplate, onOpenTemplates, snapGuides, snapGrid, onSnapChange, isExecuting, isAllLocked,
  nodeCount, onOpenHistory, videoCount = 0, onOpenVideos, imageCount = 0, onOpenImages, canEdit,
}: Omit<CanvasToolbarProps, "editorName" | "saveStatus" | "lastSavedAt" | "staleCount" | "onShowStale">) {
  const empty = nodeCount === 0;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {imageCount > 0 && (
        <button type="button" onClick={onOpenImages} className={topButton} title="Ver, copiar links y descargar las imágenes de este canvas (también las vinculadas)">
          <Images className="h-4 w-4" aria-hidden /> <span className="max-md:sr-only">Imágenes</span> <Count n={imageCount} />
        </button>
      )}
      {videoCount > 0 && (
        <button type="button" onClick={onOpenVideos} className={topButton} title="Ver, copiar links y descargar los videos de este canvas">
          <Film className="h-4 w-4" aria-hidden /> <span className="max-md:sr-only">Videos</span> <Count n={videoCount} />
        </button>
      )}
      {canEdit && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Más opciones del canvas" title="Más opciones del canvas" className={cn(topButton, "w-10 justify-center px-0")}>
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 rounded-2xl p-2">
            <DropdownMenuItem className={item} onSelect={onReorder} disabled={isExecuting || empty}>
              <LayoutGrid className="h-4 w-4" /> Reordenar
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onCollapseAll} disabled={!canCollapseAll}>
              <ChevronsDownUp className="h-4 w-4" /> Colapsar todos
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onExpandAll} disabled={!canExpandAll}>
              <ChevronsUpDown className="h-4 w-4" /> Expandir todos
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onLockAll} disabled={empty}>
              {isAllLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              {isAllLocked ? "Desbloquear todos" : "Bloquear todos"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {/* Alt mientras se arrastra = movimiento libre. */}
            <DropdownMenuCheckboxItem className="min-h-10 cursor-pointer rounded-xl" checked={snapGuides} onCheckedChange={(guides) => onSnapChange({ guides })} onSelect={(e) => e.preventDefault()} title="Alinea con otros nodos al arrastrar; mantén Alt para mover libre">
              Guías al arrastrar
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem className="min-h-10 cursor-pointer rounded-xl" checked={snapGrid} onCheckedChange={(grid) => onSnapChange({ grid })} onSelect={(e) => e.preventDefault()}>
              Ajustar a la cuadrícula
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={item} onSelect={onOpenTemplates} disabled={isExecuting}>
              <LayoutTemplate className="h-4 w-4" /> Insertar template
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onSaveTemplate} disabled={isExecuting || empty}>
              <BookmarkPlus className="h-4 w-4" /> Guardar como template
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onClone} disabled={isExecuting || empty}>
              <Copy className="h-4 w-4" /> Clonar canvas
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={onOpenHistory}>
              <History className="h-4 w-4" /> Historial y papelera
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {canEdit && runnableCount > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={isExecuting}
              className={cn(topButton, "bg-brand font-bold text-brand-foreground hover:bg-brand hover:opacity-90 disabled:cursor-default disabled:opacity-80")}
            >
              {isExecuting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
              <span className={cn("truncate", isExecuting ? "max-md:max-w-32" : "max-md:sr-only")}>{isExecuting ? runMessage ?? "Ejecutando..." : "Ejecutar"}</span>
            </button>
          </DropdownMenuTrigger>
          {/* Dos pasos a propósito: generar gasta créditos. */}
          <DropdownMenuContent align="end" className="w-72 rounded-2xl p-2">
            <DropdownMenuItem className={item} disabled={pendingCount === 0} onSelect={() => onRun("pending")}>
              Solo lo que falta ({pendingCount})
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => onRun("all")}>
              Generar todo de nuevo ({runnableCount})
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

// Lo que más se usa va a la vista; el resto, en "Más". En teléfono caben los `phone`.
const DOCK_NODES: { type: CanvasNodeType; icon: Icon; label: string; title: string; phone?: boolean }[] = [
  { type: "image", icon: ImageIcon, label: "Imagen", title: "Generar una imagen", phone: true },
  { type: "video", icon: Video, label: "Video", title: "Generar un video", phone: true },
  { type: "static-text", icon: Type, label: "Texto", title: "Texto escrito por ti, para usar como prompt", phone: true },
  { type: "static-image-group", icon: Images, label: "Galería", title: "Fotos subidas, para usar como referencia" },
  { type: "character", icon: UserRound, label: "Personaje", title: "Personaje con sus etapas" },
  { type: "script", icon: Sparkles, label: "Guión", title: "Guión que se separa en escenas" },
];

const MORE_NODES: { label: string; nodes: { type: CanvasNodeType; icon: Icon; label: string }[] }[] = [
  {
    label: "Con IA",
    nodes: [
      { type: "text", icon: MessageSquare, label: "Texto con IA" },
      { type: "text-practicante", icon: Bot, label: "Practicante" },
    ],
  },
  {
    label: "Material",
    nodes: [
      { type: "static-image", icon: ImagePlus, label: "Imagen estática" },
      { type: "note", icon: StickyNote, label: "Nota" },
    ],
  },
  {
    label: "Parámetros compartidos",
    nodes: [
      { type: "params-image", icon: Settings, label: "Params Imagen" },
      { type: "params-video", icon: Settings, label: "Params Video" },
      { type: "params-text", icon: Settings, label: "Params Texto" },
      { type: "params-scene", icon: Palette, label: "Params Escena" },
    ],
  },
];

const dockButton =
  "inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40";
// Con el canvas angosto (panel lateral abierto) quedan solo los íconos.
const dockLabel = "hidden @4xl:inline";

/** Abajo al centro: mover o seleccionar, y agregar nodos. */
export function CanvasDock({ canvasMode, onCanvasModeChange, onAddNode, onOpenLinkPicker, isExecuting, canEdit }: {
  canvasMode: "pan" | "select";
  onCanvasModeChange: (mode: "pan" | "select") => void;
  onAddNode: (type: CanvasNodeType) => void;
  onOpenLinkPicker: () => void;
  isExecuting: boolean;
  canEdit: boolean;
}) {
  const modes = [
    { id: "pan", icon: Hand, label: "Mover canvas (H)" },
    { id: "select", icon: MousePointer2, label: "Seleccionar con rectángulo (V)" },
  ] as const;
  return (
    <div className="@container pointer-events-none flex w-full justify-center px-2 md:px-14">
      <div role="toolbar" aria-label="Herramientas del canvas" className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[20px] bg-card p-1.5 shadow-xl">
        {modes.map(({ id, icon: ModeIcon, label }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={canvasMode === id}
            title={label}
            onClick={() => onCanvasModeChange(id)}
            className={cn(dockButton, "px-0", canvasMode === id && "bg-foreground text-background hover:bg-foreground")}
          >
            <ModeIcon className="h-[18px] w-[18px]" aria-hidden />
          </button>
        ))}
        {canEdit && (
          <>
            <div className="mx-1 h-6 w-px bg-border" />
            {DOCK_NODES.map(({ type, icon: NodeIcon, label, title, phone }) => (
              <button key={type} type="button" aria-label={`Agregar ${label}`} title={title} onClick={() => onAddNode(type)} className={cn(dockButton, !phone && "max-md:hidden")}>
                <NodeIcon className="h-[18px] w-[18px]" aria-hidden /> <span className={dockLabel}>{label}</span>
              </button>
            ))}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Más nodos" title="Más nodos" className={dockButton}>
                  <Plus className="h-[18px] w-[18px]" aria-hidden /> <span className={dockLabel}>Más</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="center" sideOffset={12} className="w-60 rounded-2xl p-2">
                <div className="md:hidden">
                  {DOCK_NODES.filter((n) => !n.phone).map(({ type, icon: NodeIcon, label }) => (
                    <DropdownMenuItem key={type} className={item} onSelect={() => onAddNode(type)}>
                      <NodeIcon className="h-4 w-4" /> {label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem className={item} disabled={isExecuting} onSelect={onOpenLinkPicker}>
                    <Link2 className="h-4 w-4" /> Vincular de otro canvas
                  </DropdownMenuItem>
                </div>
                {MORE_NODES.map((group) => (
                  <div key={group.label}>
                    <DropdownMenuLabel className="px-3 pt-2 text-xs font-semibold text-muted-foreground">{group.label}</DropdownMenuLabel>
                    {group.nodes.map(({ type, icon: NodeIcon, label }) => (
                      <DropdownMenuItem key={type} className={item} onSelect={() => onAddNode(type)}>
                        <NodeIcon className="h-4 w-4" /> {label}
                      </DropdownMenuItem>
                    ))}
                  </div>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="mx-1 h-6 w-px bg-border max-md:hidden" />
            <button
              type="button"
              aria-label="Vincular de otro canvas"
              title="Traer un Personaje, una Escena, imágenes o videos de otro canvas del proyecto (siguen al original)"
              disabled={isExecuting}
              onClick={onOpenLinkPicker}
              className={cn(dockButton, "max-md:hidden")}
            >
              <Link2 className="h-[18px] w-[18px]" aria-hidden /> <span className={dockLabel}>Vincular</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function formatRelativeSaved(ts: number): string {
  const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (secs < 5) return "recién";
  if (secs < 60) return `hace ${secs}s`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  return `hace ${hours} h`;
}

function SaveStatus({
  saveStatus,
  lastSavedAt,
}: {
  saveStatus: "idle" | "saving" | "saved" | "error";
  lastSavedAt: number | null;
}) {
  // Re-render periódico para refrescar el "hace Xs" mientras está en reposo.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (saveStatus === "saving") return;
    const t = setInterval(() => setTick((n) => n + 1), 10000);
    return () => clearInterval(t);
  }, [saveStatus, lastSavedAt]);

  return (
    <div className="flex h-10 items-center gap-1.5 rounded-xl bg-card px-3 text-xs text-muted-foreground shadow-lg" title="Estado de guardado del canvas">
      {saveStatus === "saving" ? (
        <>
          <Loader2 className="h-3 w-3 animate-spin" />
          <span className="max-md:sr-only">Guardando...</span>
        </>
      ) : saveStatus === "error" ? (
        <>
          <AlertCircle className="h-3 w-3 text-red-500" />
          <span>Error al guardar</span>
        </>
      ) : lastSavedAt ? (
        <>
          <Check className="h-3 w-3 text-green-500" />
          <span className="max-md:sr-only">Guardado {formatRelativeSaved(lastSavedAt)}</span>
        </>
      ) : (
        <>
          <Save className="h-3 w-3" />
          <span className="max-md:sr-only">Sin cambios</span>
        </>
      )}
    </div>
  );
}
