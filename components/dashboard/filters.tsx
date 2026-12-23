"use client";

import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { count } from "@/components/dashboard/activity";
import { QuietButton, fieldClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

// Filtros y páginas de los listados largos (Generaciones, Conversaciones).

export interface Option {
  id: number;
  name: string;
}
export interface ProjectOption extends Option {
  client_id: number | null;
  client: string | null;
}

export function Choice({ label, all = "todos", value, onChange, children }: { label: string; all?: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, "w-full min-w-0 sm:w-[168px]", !value && "text-muted-foreground")}>
      <option value="">{label}: {all}</option>
      {children}
    </select>
  );
}

export const options = (list: Option[] | undefined) => list?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>);
export const projectLabel = (p: ProjectOption) => `${p.client ?? "Sin cliente"}: ${p.name}`;

/** Cliente y proyecto: al elegir un cliente, solo se ofrecen (y se conservan) sus proyectos. */
export function ClientProjectChoices({ client, project, clients, projects, onChange }: {
  client: string;
  project: string;
  clients: Option[] | undefined;
  projects: ProjectOption[] | undefined;
  onChange: (value: { client: string; project: string }) => void;
}) {
  return (
    <>
      <Choice
        label="Cliente"
        value={client}
        onChange={(next) => {
          const current = projects?.find((p) => String(p.id) === project);
          onChange({ client: next, project: next && String(current?.client_id) !== next ? "" : project });
        }}
      >
        {options(clients)}
      </Choice>
      <Choice label="Proyecto" value={project} onChange={(next) => onChange({ client, project: next })}>
        {projects?.filter((p) => !client || String(p.client_id) === client).map((p) => <option key={p.id} value={p.id}>{client ? p.name : projectLabel(p)}</option>)}
      </Choice>
    </>
  );
}

export function Pages({ page, size, shown, total, busy, onPage }: { page: number; size: number; shown: number; total: number; busy: boolean; onPage: (page: number) => void }) {
  if (total <= size) return null;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-between gap-3 pt-2 text-sm text-muted-foreground">
      <span className="tabular-nums">
        {shown ? `${count(page * size + 1)} a ${count(page * size + shown)} de ${count(total)}` : `${count(total)} en total`}
      </span>
      <div className="flex gap-2">
        <QuietButton aria-label="Página anterior" disabled={page === 0 || busy} onClick={() => onPage(page - 1)}><ChevronLeft aria-hidden /></QuietButton>
        <QuietButton aria-label="Página siguiente" disabled={(page + 1) * size >= total || busy} onClick={() => onPage(page + 1)}><ChevronRight aria-hidden /></QuietButton>
      </div>
    </nav>
  );
}
