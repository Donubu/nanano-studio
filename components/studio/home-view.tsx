"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { EyeOff, Lock, Pin, Plus, Search, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { ClientLogo } from "./client-logo";
import { Composer } from "./composer";
import { matchesProject } from "./search";
import { WorkCard, WorkGrid } from "./work-card";
import type { CreateRequest, HomeScreen, RecentWork, StudioClient, StudioProject } from "./types";

const page = "mx-auto w-full max-w-[1240px] px-4 pb-16 sm:px-6";
const LIST_LIMIT = 12;

interface HomeViewProps {
  screen: HomeScreen;
  projects: StudioProject[];
  projectsLoading: boolean;
  clients: StudioClient[];
  favoriteIds: Set<number>;
  onToggleFavorite: (projectId: number) => void;
  onOpenProject: (project: StudioProject) => void;
  onOpenClient: (clientId: number) => void;
  onOpenWork: (work: RecentWork) => void;
  onShowProjects: () => void;
  onCreate: (request: CreateRequest) => void;
  onCreateProject?: () => void;
  busy: boolean;
  isAdmin: boolean;
}

export function ProjectRow({ project, favorite, pinned, showClient = true, onOpen, onToggleFavorite }: {
  project: StudioProject;
  favorite: boolean;
  pinned?: boolean;
  showClient?: boolean;
  onOpen: () => void;
  onToggleFavorite: () => void;
}) {
  const count = project.conversation_count ?? 0;
  return (
    <li className="flex items-center border-b">
      {project.is_personal ? (
        <span className="flex h-11 w-9 items-center text-muted-foreground" title="Espacio personal privado">
          <Lock className="h-4 w-4" aria-label="Espacio personal privado" />
        </span>
      ) : (
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-pressed={favorite}
          aria-label={favorite ? `Quitar ${project.title} de favoritos` : `Agregar ${project.title} a favoritos`}
          className="flex h-11 w-9 cursor-pointer items-center text-muted-foreground hover:text-foreground"
        >
          <Star className={cn("h-4 w-4", favorite && "fill-brand text-brand")} aria-hidden />
        </button>
      )}
      <button type="button" onClick={onOpen} className="flex min-h-[60px] min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left">
        <span className="truncate font-semibold">{project.title}</span>
        {pinned && <Pin className="h-3.5 w-3.5 shrink-0" aria-label="Proyecto principal" />}
        {showClient && <span className="truncate text-muted-foreground">{project.client_name ?? "Sin cliente"}</span>}
        <span className="ml-auto shrink-0 text-[13px] tabular-nums text-muted-foreground">
          {count} {count === 1 ? "trabajo" : "trabajos"}
        </span>
      </button>
    </li>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-11 items-center gap-2 rounded-xl bg-card px-3.5 text-muted-foreground">
      <Search className="h-4 w-4 shrink-0" aria-hidden />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Buscar proyecto o cliente"
        aria-label="Buscar proyecto o cliente"
        className="w-52 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] gap-x-10">{children}</ul>
);

/** Trabajos propios recientes; null mientras cargan. */
function useRecentWorks(onlyCanvas: boolean) {
  const [result, setResult] = useState<{ onlyCanvas: boolean; works: RecentWork[] | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/conversations/recent?limit=${onlyCanvas ? 48 : 8}${onlyCanvas ? "&type=canvas" : ""}`)
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((works) => !cancelled && setResult({ onlyCanvas, works }));
    return () => {
      cancelled = true;
    };
  }, [onlyCanvas]);
  const loading = result?.onlyCanvas !== onlyCanvas;
  return { loading, failed: !loading && !result?.works, works: loading ? [] : (result?.works ?? []) };
}

export function HomeView(props: HomeViewProps) {
  if (props.screen === "proyectos") return <ProjectsScreen {...props} />;
  if (props.screen === "canvas") return <CanvasScreen {...props} />;
  return <StartScreen {...props} />;
}

function StartScreen({ projects, projectsLoading, favoriteIds, onToggleFavorite, onOpenProject, onOpenWork, onShowProjects, onCreate, busy, isAdmin }: HomeViewProps) {
  const { works, loading } = useRecentWorks(false);
  const [picked, setPicked] = useState<StudioProject | null>(null);
  const [query, setQuery] = useState("");
  // Sin elección, el proyecto del último trabajo.
  const project = picked ?? projects.find((p) => p.id === works[0]?.project_id) ?? null;

  const found = useMemo(() => {
    const rank = (p: StudioProject) => (favoriteIds.has(p.id) ? 0 : 1);
    return projects.filter((p) => matchesProject(p, query)).sort((a, b) => rank(a) - rank(b));
  }, [projects, query, favoriteIds]);

  return (
    <div className={cn(page, "pt-12 sm:pt-[72px]")}>
      <div className="mx-auto flex max-w-[860px] flex-col gap-7">
        <h1 className="font-display text-balance text-center text-4xl leading-[1.05] sm:text-[52px]">¿Qué vas a crear hoy?</h1>
        <Composer projects={projects} project={project} onProjectChange={setPicked} onCreate={onCreate} busy={busy} isAdmin={isAdmin} />
      </div>

      {(loading || works.length > 0) && (
        <section className="mt-16">
          <h2 className="font-display mb-5 text-[22px]">Sigue donde quedaste</h2>
          <WorkGrid>
            {loading
              ? Array.from({ length: 4 }, (_, i) => <div key={i} className="aspect-[16/10] animate-pulse rounded-2xl bg-card motion-reduce:animate-none" />)
              : works.map((w) => (
                  <WorkCard key={w.id} title={w.title} type={w.generation_type} meta={w.project_title} cover={w.cover} onOpen={() => onOpenWork(w)} />
                ))}
          </WorkGrid>
        </section>
      )}

      <section className="mt-14">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-[22px]">Proyectos</h2>
          <SearchBox value={query} onChange={setQuery} />
        </div>
        <Rows>
          {found.slice(0, LIST_LIMIT).map((p) => (
            <ProjectRow key={p.id} project={p} favorite={favoriteIds.has(p.id)} onOpen={() => onOpenProject(p)} onToggleFavorite={() => onToggleFavorite(p.id)} />
          ))}
        </Rows>
        {found.length === 0 && !projectsLoading && <p className="py-6 text-muted-foreground">{query ? "Ningún proyecto coincide." : "Todavía no tienes proyectos."}</p>}
        {found.length > LIST_LIMIT && (
          <button type="button" onClick={onShowProjects} className="mt-4 h-11 cursor-pointer rounded-xl bg-card px-4 text-sm font-semibold hover:bg-accent">
            Ver los {projects.length} proyectos
          </button>
        )}
      </section>
    </div>
  );
}

function ProjectsScreen({ projects, projectsLoading, clients, favoriteIds, onToggleFavorite, onOpenProject, onOpenClient, onCreateProject }: HomeViewProps) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => {
    const byClient = new Map<number | null, StudioProject[]>();
    for (const p of projects) {
      if (!matchesProject(p, query)) continue;
      byClient.set(p.client_id, [...(byClient.get(p.client_id) ?? []), p]);
    }
    return [...byClient.entries()]
      .map(([id, list]) => ({ id, name: list[0].client_name ?? "Sin cliente", logo: list[0].client_logo, list }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [projects, query]);
  const hidden = new Set(clients.filter((c) => c.hidden).map((c) => c.id));

  return (
    <div className={cn(page, "pt-10")}>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[40px] leading-tight">Proyectos</h1>
        <div className="flex flex-wrap gap-2">
          <SearchBox value={query} onChange={setQuery} />
          {onCreateProject && (
            <button type="button" onClick={onCreateProject} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-foreground">
              <Plus className="h-4 w-4" aria-hidden /> Crear proyecto
            </button>
          )}
        </div>
      </div>
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-2">
        {groups.map((g) => (
          <section key={g.id ?? "sin-cliente"} aria-label={g.name}>
            <h2 className="mb-1">
              <button
                type="button"
                disabled={g.id === null}
                onClick={() => g.id !== null && onOpenClient(g.id)}
                className="flex min-h-11 cursor-pointer items-center gap-3 text-lg font-bold disabled:cursor-default"
              >
                <ClientLogo src={g.logo} className="h-8 w-8 rounded-lg" />
                {g.name}
                {g.id !== null && hidden.has(g.id) && <EyeOff className="h-4 w-4 text-muted-foreground" aria-label="Cliente oculto" />}
              </button>
            </h2>
            <Rows>
              {g.list.map((p) => (
                <ProjectRow key={p.id} project={p} showClient={false} favorite={favoriteIds.has(p.id)} onOpen={() => onOpenProject(p)} onToggleFavorite={() => onToggleFavorite(p.id)} />
              ))}
            </Rows>
          </section>
        ))}
        {groups.length === 0 && !projectsLoading && <p className="text-muted-foreground">{query ? "Ningún proyecto coincide." : "Todavía no hay proyectos."}</p>}
      </div>
    </div>
  );
}

function CanvasScreen({ onOpenWork, onShowProjects }: HomeViewProps) {
  const { works, loading, failed } = useRecentWorks(true);
  return (
    <div className={cn(page, "pt-10")}>
      <h1 className="font-display text-[40px] leading-tight">Tus canvas</h1>
      <p className="mb-8 mt-2 text-muted-foreground">Para crear uno, entra a su proyecto y elige “Nuevo canvas”.</p>
      <WorkGrid>
        {works.map((w) => (
          <WorkCard
            key={w.id}
            title={w.title}
            type="canvas"
            meta={w.client_name ? `${w.client_name} · ${w.project_title}` : w.project_title}
            cover={w.cover}
            onOpen={() => onOpenWork(w)}
          />
        ))}
      </WorkGrid>
      {!loading && works.length === 0 && (
        <div className="space-y-4 text-muted-foreground">
          <p>{failed ? "No se pudieron cargar tus canvas. Recarga la página." : "Todavía no tienes canvas."}</p>
          <button type="button" onClick={onShowProjects} className="h-11 cursor-pointer rounded-xl bg-card px-4 text-sm font-semibold text-foreground hover:bg-accent">
            Ver proyectos
          </button>
        </div>
      )}
    </div>
  );
}
