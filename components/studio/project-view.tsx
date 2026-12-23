"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Archive, Loader2, Plus, Star, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { WorkCard, WorkGrid } from "./work-card";
import { workType } from "./work-type";
import type { Cover, StudioProject } from "./types";

type Section = "trabajos" | "resultados" | "archivados";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "trabajos", label: "Trabajos" },
  { id: "resultados", label: "Resultados" },
  { id: "archivados", label: "Archivados" },
];

interface Work {
  id: number;
  title: string;
  generation_type?: string;
  owner_name?: string | null;
}

interface ProjectViewProps<W extends Work> {
  project: StudioProject;
  works: W[];
  loading: boolean;
  archived: W[];
  loadingArchived: boolean;
  onLoadArchived: () => void;
  onOpenWork: (work: W) => void;
  onOpenArchived: (work: W) => void;
  onArchive: (id: number, e: React.MouseEvent) => void;
  onOpenClient: () => void;
  favorite: boolean;
  onToggleFavorite: () => void;
  onCreate: () => void;
  canCreate: boolean;
  /** Sin esto el proyecto no tiene canvas habilitado. */
  onNewCanvas?: () => void;
  credits: ReactNode;
  results: ReactNode;
}

function useCovers(projectId: number, archived: boolean, refresh: number): Record<number, Cover> {
  const [loaded, setLoaded] = useState<{ key: string; covers: Record<number, Cover> }>({ key: "", covers: {} });
  const key = `${projectId}-${archived}`;
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${projectId}/covers${archived ? "?archived=true" : ""}`)
      .then((res) => (res.ok ? res.json() : {}))
      .catch(() => ({}))
      .then((covers) => !cancelled && setLoaded({ key, covers }));
    return () => {
      cancelled = true;
    };
  }, [projectId, archived, refresh, key]);
  return loaded.key === key ? loaded.covers : {};
}

export function ProjectView<W extends Work>({
  project, works, loading, archived, loadingArchived, onLoadArchived, onOpenWork, onOpenArchived, onArchive,
  onOpenClient, favorite, onToggleFavorite, onCreate, canCreate, onNewCanvas, credits, results,
}: ProjectViewProps<W>) {
  const [section, setSection] = useState<Section>("trabajos");
  const covers = useCovers(project.id, section === "archivados", works.length);
  const wide = "mx-auto w-full max-w-[1240px] px-4 sm:px-6";
  const meta = (w: Work) => (w.owner_name ? `${workType(w.generation_type).label} · ${w.owner_name}` : workType(w.generation_type).label);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", section !== "resultados" && "overflow-y-auto")}>
      <div className={cn(wide, "shrink-0 pt-10")}>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-3 text-muted-foreground">
              <button type="button" onClick={onOpenClient} className="cursor-pointer hover:text-foreground">
                {project.client_name ?? "Proyectos"}
              </button>
              {credits}
            </div>
            <h1 className="font-display flex items-center gap-3 text-3xl leading-tight sm:text-[40px]">
              <span className="min-w-0 break-words">{project.title}</span>
              {!project.is_personal && (
                <button
                  type="button"
                  onClick={onToggleFavorite}
                  aria-pressed={favorite}
                  aria-label={favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
                  className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-card"
                >
                  <Star className={cn("h-5 w-5", favorite && "fill-brand text-brand")} aria-hidden />
                </button>
              )}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {onNewCanvas && (
              <button type="button" onClick={onNewCanvas} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-card px-4 text-sm font-semibold hover:bg-accent">
                <Workflow className="h-4 w-4" aria-hidden /> Nuevo canvas
              </button>
            )}
            <button
              type="button"
              onClick={onCreate}
              disabled={!canCreate}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden /> Crear
            </button>
          </div>
        </div>

        <div className="mb-6 mt-8 flex gap-7 border-b">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={section === s.id}
              onClick={() => {
                setSection(s.id);
                if (s.id === "archivados") onLoadArchived();
              }}
              className={cn(
                "-mb-px h-12 cursor-pointer border-b-2 font-semibold",
                section === s.id ? "border-brand text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {section === "resultados" && <div className="mx-auto min-h-0 w-full max-w-[1240px] flex-1 overflow-hidden sm:px-2">{results}</div>}

      {section !== "resultados" && (
        <div className={cn(wide, "pb-16")}>
          {(section === "trabajos" ? loading : loadingArchived) ? (
            <Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin text-muted-foreground" aria-label="Cargando" />
          ) : section === "trabajos" ? (
            works.length === 0 ? (
              <p className="mt-6 text-muted-foreground">Este proyecto todavía no tiene trabajos. Empieza con “Crear”.</p>
            ) : (
              <WorkGrid>
                {works.map((w) => (
                  <WorkCard
                    key={w.id}
                    title={w.title}
                    type={w.generation_type}
                    meta={meta(w)}
                    cover={covers[w.id]}
                    onOpen={() => onOpenWork(w)}
                    action={
                      <button
                        type="button"
                        onClick={(e) => onArchive(w.id, e)}
                        aria-label={`Archivar ${w.title}`}
                        title="Archivar"
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-background/80 text-foreground hover:bg-background"
                      >
                        <Archive className="h-4 w-4" aria-hidden />
                      </button>
                    }
                  />
                ))}
              </WorkGrid>
            )
          ) : archived.length === 0 ? (
            <p className="mt-6 text-muted-foreground">No hay trabajos archivados en este proyecto.</p>
          ) : (
            <WorkGrid>
              {archived.map((w) => (
                <WorkCard key={w.id} title={w.title} type={w.generation_type} meta={meta(w)} cover={covers[w.id]} onOpen={() => onOpenArchived(w)} />
              ))}
            </WorkGrid>
          )}
        </div>
      )}
    </div>
  );
}
