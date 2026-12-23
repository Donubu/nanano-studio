"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useTheme } from "next-themes";
import { Calculator, FolderKanban, LogOut, Monitor, Moon, Plug, Settings, Sparkles, Sun } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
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
const THEMES = [
  { id: "light", label: "Claro", icon: Sun },
  { id: "dark", label: "Oscuro", icon: Moon },
  { id: "system", label: "Auto", icon: Monitor },
];

export function TopNav({ screen, onScreen, onCreate, projects, project, onSelectProject, onCreateProject, hasCalculator }: TopNavProps) {
  const { data: session } = useSession();
  const { theme, setTheme } = useTheme();
  const isAdmin = session?.user?.role === "admin";
  const name = session?.user?.name || session?.user?.email || "";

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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Tu cuenta" className="cursor-pointer rounded-full">
              <Avatar className="h-10 w-10">
                <AvatarImage src={session?.user?.image || undefined} alt="" />
                <AvatarFallback className="bg-muted font-bold">{name.charAt(0).toUpperCase() || "U"}</AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 rounded-2xl p-2 [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-xl">
            <div className="px-2 pb-2 pt-1">
              <div className="truncate text-sm font-semibold">{name}</div>
              <div className="text-xs text-muted-foreground">Puerto Studio v{process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0"}</div>
            </div>
            {isAdmin && (
              <>
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/projects"><FolderKanban aria-hidden /> Administrar proyectos</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/dashboard/settings"><Settings aria-hidden /> Configuración</Link>
                </DropdownMenuItem>
              </>
            )}
            {hasCalculator && (
              <DropdownMenuItem asChild>
                <Link href="/calculadora"><Calculator aria-hidden /> Calculadora IA</Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href="/conectar"><Plug aria-hidden /> Conectar con Claude</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="https://aistudio.google.com/status" target="_blank" rel="noopener noreferrer">
                <Sparkles aria-hidden /> Estado de los modelos de Google
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div role="group" aria-label="Tema" className="flex gap-1 py-1">
              {THEMES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  aria-pressed={theme === id}
                  className={cn(
                    "flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-medium",
                    theme === id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
                </button>
              ))}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
              <LogOut aria-hidden /> Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
