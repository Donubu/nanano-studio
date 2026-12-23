"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { load, send } from "./send";
import { BrandButton, Field, FormError, QuietButton, StatusTag, SwitchRow, dialogClass, fieldClass } from "./ui";

export const PROJECT_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  active: { label: "Activo", tone: "ok" },
  paused: { label: "Pausado", tone: "warn" },
  completed: { label: "Completado", tone: "neutral" },
  cancelled: { label: "Cancelado", tone: "bad" },
};

export function ProjectStatus({ status }: { status: string }) {
  const { label, tone } = PROJECT_STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

interface EditableProject {
  id: number;
  title: string;
  description: string | null;
  client_id: number | null;
  status: string;
  hidden: boolean | number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = crear */
  project: EditableProject | null;
  /** Cliente ya elegido al crear */
  clientId?: number;
  onSaved: () => void;
}

export function ProjectFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle>{form.project ? "Editar proyecto" : "Crear proyecto"}</DialogTitle>
          <DialogDescription className="sr-only">Datos del proyecto</DialogDescription>
        </DialogHeader>
        <ProjectForm {...form} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Se monta al abrir la ventana, así parte siempre con los datos vigentes. */
function ProjectForm({ project, clientId, onSaved, close }: Omit<Props, "open" | "onOpenChange"> & { close: () => void }) {
  const [data, setData] = useState({
    title: project?.title ?? "",
    description: project?.description ?? "",
    client_id: String(project?.client_id ?? clientId ?? ""),
    status: project?.status ?? "active",
    hidden: !!project?.hidden,
  });
  const [clients, setClients] = useState<{ id: number; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load<{ id: number; name: string }[]>("/api/clients").then((list) => setClients(list ?? []));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const failed = await send(project ? `/api/projects/${project.id}` : "/api/projects", project ? "PUT" : "POST", {
      ...data,
      client_id: data.client_id ? Number(data.client_id) : null,
    });
    setSaving(false);
    setError(failed);
    if (failed) return;
    onSaved();
    close();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <FormError>{error}</FormError>
      <Field label="Nombre">
        <input required value={data.title} onChange={(e) => setData({ ...data, title: e.target.value })} className={fieldClass} />
      </Field>
      <Field label="Descripción (opcional)">
        <textarea rows={3} value={data.description} onChange={(e) => setData({ ...data, description: e.target.value })} className={cn(fieldClass, "h-auto resize-none py-2.5")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Cliente">
          <select disabled={!clients} value={data.client_id} onChange={(e) => setData({ ...data, client_id: e.target.value })} className={fieldClass}>
            <option value="">{clients ? "Sin cliente" : "Cargando…"}</option>
            {clients?.map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Estado">
          <select value={data.status} onChange={(e) => setData({ ...data, status: e.target.value })} className={fieldClass}>
            {Object.entries(PROJECT_STATUS).map(([id, { label }]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </Field>
      </div>
      <SwitchRow label="Ocultar proyecto" hint="Solo lo ven los administradores" checked={data.hidden} onChange={(hidden) => setData({ ...data, hidden })} />
      <DialogFooter>
        <QuietButton type="button" onClick={close}>Cancelar</QuietButton>
        <BrandButton type="submit" disabled={saving || !clients}>
          {saving && <Loader2 className="animate-spin" aria-hidden />}
          {project ? "Guardar" : "Crear proyecto"}
        </BrandButton>
      </DialogFooter>
    </form>
  );
}
