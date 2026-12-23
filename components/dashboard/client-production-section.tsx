"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn, formatDateLocal } from "@/lib/utils";
import { load, send } from "./send";
import { ConfirmDialog, FormError, ListRow, PageLoading, QuietButton, RowMenu, Section, fieldClass, type ConfirmRequest } from "./ui";

interface ProductionProject {
  id: number;
  client_id: number;
  title: string;
  description: string | null;
  status: "active" | "paused" | "completed" | "archived";
  hidden: number;
  created_at: string;
  updated_at: string;
  template_count: number;
}

const URL = "/api/production/projects";

export default function ClientProductionSection({ clientId }: { clientId: number }) {
  const [projects, setProjects] = useState<ProductionProject[] | null>(null);
  const [form, setForm] = useState<{ title: string; description: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const refresh = useCallback(async () => {
    const list = await load<ProductionProject[]>(`${URL}?client_id=${clientId}`);
    setProjects(list ?? []);
    if (!list) setError("No se pudieron cargar los proyectos de producción. Recarga la página.");
  }, [clientId]);

  useEffect(() => {
    void (async () => refresh())();
  }, [refresh]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form?.title.trim()) return;
    setCreating(true);
    const failed = await send(URL, "POST", { client_id: clientId, title: form.title.trim(), description: form.description.trim() || null });
    setError(failed);
    if (!failed) {
      setForm(null);
      await refresh();
    }
    setCreating(false);
  };

  return (
    <Section
      title="Proyectos de producción"
      description="Piezas maestras con sus adaptaciones, para producir banners en lote."
      actions={
        !form && (
          <QuietButton onClick={() => setForm({ title: "", description: "" })}>
            <Plus aria-hidden /> Crear proyecto de producción
          </QuietButton>
        )
      }
    >
      <FormError>{error}</FormError>
      {form && (
        <form onSubmit={create} className="mb-6 max-w-xl space-y-2">
          <input autoFocus aria-label="Nombre" placeholder="Nombre" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={fieldClass} />
          <textarea rows={2} aria-label="Descripción (opcional)" placeholder="Descripción (opcional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={cn(fieldClass, "h-auto resize-none py-2.5")} />
          <div className="flex gap-2">
            <QuietButton type="submit" disabled={!form.title.trim() || creating}>
              {creating && <Loader2 className="animate-spin" aria-hidden />}
              Crear
            </QuietButton>
            <QuietButton type="button" variant="ghost" onClick={() => setForm(null)} disabled={creating}>Cancelar</QuietButton>
          </div>
        </form>
      )}
      {!projects ? (
        <PageLoading />
      ) : projects.length === 0 ? (
        !error && <p className="py-4 text-muted-foreground">Este cliente todavía no tiene proyectos de producción.</p>
      ) : (
        <ul>
          {projects.map((p) => (
            <ListRow
              key={p.id}
              actions={
                <RowMenu label={`Acciones de ${p.title}`}>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() =>
                      setConfirm({
                        title: `¿Eliminar ${p.title}?`,
                        description: "Dejarás de ver este proyecto de producción y sus piezas.",
                        action: "Eliminar",
                        run: async () => {
                          const failed = await send(`${URL}/${p.id}`, "DELETE");
                          if (!failed) await refresh();
                          return failed;
                        },
                      })
                    }
                  >
                    <Trash2 aria-hidden /> Eliminar
                  </DropdownMenuItem>
                </RowMenu>
              }
            >
              <Link href={`/produccion/proyecto/${p.id}`} className="group block py-1">
                <span className="block truncate font-semibold group-hover:underline">{p.title}</span>
                <span className="block text-[13px] text-muted-foreground">
                  {p.template_count} {p.template_count === 1 ? "pieza" : "piezas"}, actualizado el {formatDateLocal(p.updated_at)}
                </span>
              </Link>
            </ListRow>
          ))}
        </ul>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </Section>
  );
}
