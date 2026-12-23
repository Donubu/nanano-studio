"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Lock, Plus, Search } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { matchesProject } from "./search";
import type { StudioProject } from "./types";

interface ProjectPickerProps {
  projects: StudioProject[];
  value: StudioProject | null;
  onSelect: (project: StudioProject) => void;
  onCreateProject?: () => void;
  className?: string;
}

/** Selector "Cliente Proyecto ▾" con buscador. */
export function ProjectPicker({ projects, value, onSelect, onCreateProject, className }: ProjectPickerProps) {
  const [query, setQuery] = useState("");
  const found = useMemo(() => projects.filter((p) => matchesProject(p, query)), [projects, query]);

  return (
    <DropdownMenu modal={false} onOpenChange={(open) => !open && setQuery("")}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={value ? `Proyecto: ${value.title}. Cambiar` : "Elegir proyecto"}
          className={cn(
            "inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors",
            className,
          )}
        >
          {value?.client_name && (
            <span className="hidden max-w-32 truncate font-medium text-muted-foreground sm:block">{value.client_name}</span>
          )}
          <span className="max-w-48 truncate">{value?.title ?? "Elige un proyecto"}</span>
          <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 rounded-2xl p-2">
        <label className="mb-1 flex h-11 items-center gap-2 rounded-xl bg-muted px-3 text-muted-foreground">
          <Search className="h-4 w-4 shrink-0" aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // El menú usa las letras para saltar entre opciones: acá son texto.
            onKeyDown={(e) => {
              if (e.key !== "Escape" && e.key !== "ArrowDown" && e.key !== "Tab") e.stopPropagation();
            }}
            placeholder="Buscar proyecto o cliente"
            aria-label="Buscar proyecto o cliente"
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div className="max-h-80 overflow-y-auto">
          {found.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => onSelect(p)} className="min-h-11 cursor-pointer gap-2 rounded-xl px-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.client_name ?? "Sin cliente"}</span>
              </span>
              {!!p.is_personal && <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Privado" />}
              {p.id === value?.id && <Check className="h-4 w-4" aria-label="Seleccionado" />}
            </DropdownMenuItem>
          ))}
          {found.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">Ningún proyecto coincide.</p>}
        </div>
        {onCreateProject && (
          <DropdownMenuItem onSelect={onCreateProject} className="mt-1 min-h-11 cursor-pointer gap-2 rounded-xl px-3 font-medium">
            <Plus className="h-4 w-4" aria-hidden /> Crear proyecto
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
