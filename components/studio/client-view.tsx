"use client";

import type { ReactNode } from "react";
import { EyeOff, Plus } from "lucide-react";
import { ClientLogo } from "./client-logo";
import { ProjectRow } from "./home-view";
import type { StudioClient, StudioProject } from "./types";

interface ClientViewProps {
  client: StudioClient & { default_project_id: number | null };
  projects: StudioProject[];
  favoriteIds: Set<number>;
  onToggleFavorite: (projectId: number) => void;
  onOpenProject: (project: StudioProject) => void;
  onBack: () => void;
  onCreateProject?: () => void;
  children?: ReactNode;
}

/** Los proyectos de un cliente (/{cliente}); el principal va primero. */
export function ClientView({ client, projects, favoriteIds, onToggleFavorite, onOpenProject, onBack, onCreateProject, children }: ClientViewProps) {
  const pinned = client.default_project_id;
  const sorted = [...projects].sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned));
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-16 pt-10 sm:px-6">
      <button type="button" onClick={onBack} className="mb-1.5 cursor-pointer text-muted-foreground hover:text-foreground">
        Proyectos
      </button>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display flex items-center gap-4 text-3xl leading-tight sm:text-[40px]">
          <ClientLogo src={client.logo} className="h-12 w-12 rounded-xl" />
          {client.name}
          {!!client.hidden && <EyeOff className="h-5 w-5 text-muted-foreground" aria-label="Cliente oculto" />}
        </h1>
        {onCreateProject && (
          <button type="button" onClick={onCreateProject} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground">
            <Plus className="h-4 w-4" aria-hidden /> Crear proyecto
          </button>
        )}
      </div>
      {sorted.length === 0 ? (
        <p className="text-muted-foreground">Este cliente todavía no tiene proyectos.</p>
      ) : (
        <ul>
          {sorted.map((p) => (
            <ProjectRow
              key={p.id}
              project={p}
              pinned={p.id === pinned}
              showClient={false}
              favorite={favoriteIds.has(p.id)}
              onOpen={() => onOpenProject(p)}
              onToggleFavorite={() => onToggleFavorite(p.id)}
            />
          ))}
        </ul>
      )}
      {children && <div className="mt-10">{children}</div>}
    </div>
  );
}
