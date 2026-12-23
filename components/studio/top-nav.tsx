"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { ProjectPicker } from "./project-picker";
import type { HomeScreen, StudioProject } from "./types";
import { UploadReference } from "./upload-reference";

interface TopNavProps {
  /** Pantalla activa; null dentro de un proyecto. */
  screen: HomeScreen | null;
  onScreen: (screen: HomeScreen) => void;
  onCreate: () => void;
  projects: StudioProject[];
  project: StudioProject | null;
  onSelectProject: (project: StudioProject) => void;
  onCreateProject?: () => void;
  hasCalculator: boolean;
}

const item = "flex h-11 cursor-pointer items-center rounded-xl px-3 text-[15px] font-semibold transition-colors sm:px-3.5";
const idle = "text-muted-foreground hover:text-foreground";

export function TopNav({ screen, onScreen, onCreate, projects, project, onSelectProject, onCreateProject, hasCalculator }: TopNavProps) {
  const { data: session } = useSession();
  const isAdmin = session?.user?.role === "admin";

  const tab = (id: HomeScreen, label: string) => (
    <button
      type="button"
      onClick={() => onScreen(id)}
      aria-current={screen === id ? "page" : undefined}
      className={cn(item, screen === id ? "bg-accent text-foreground" : idle)}
    >
      {label}
    </button>
  );

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-b px-4 py-2 sm:px-6">
      <button
        type="button"
        onClick={() => onScreen("inicio")}
        aria-label="Puerto Studio, inicio"
        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-brand text-[15px] font-extrabold text-brand-foreground"
      >
        PS
      </button>
      <nav aria-label="Principal" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
        {tab("inicio", "Inicio")}
        <button type="button" onClick={onCreate} className={cn(item, idle)}>
          Crear
        </button>
        {tab("canvas", "Canvas")}
        {tab("proyectos", "Proyectos")}
      </nav>
      <div className="ml-auto flex min-w-0 items-center gap-2">
        {project && <UploadReference key={project.id} projectId={project.id} className={cn(item, idle, "shrink-0 gap-2")} />}
        <ProjectPicker
          projects={projects}
          value={project}
          onSelect={onSelectProject}
          onCreateProject={onCreateProject}
          className="bg-card hover:bg-accent"
        />
        {isAdmin && (
          <Link href="/dashboard" className={cn(item, idle, "hidden md:flex")}>
            Administración
          </Link>
        )}
        <AccountMenu hasCalculator={hasCalculator} />
      </div>
    </header>
  );
}
