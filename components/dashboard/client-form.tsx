"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { load, send } from "./send";
import { BrandButton, ClientMark, Field, FormError, QuietButton, SwitchRow, dialogClass, fieldClass, type ConfirmRequest } from "./ui";

export interface EditableClient {
  id: number;
  name: string;
  slug: string | null;
  logo: string | null;
  hidden: boolean | number;
  is_internal: boolean | number;
  default_project_id: number | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = crear */
  client: EditableClient | null;
  onSaved: () => void;
}

/** Borrar un cliente arrastra lo suyo (ON DELETE CASCADE); los proyectos y cotizaciones quedan. */
export const deleteClientRequest = (client: { id: number; name: string }, onDeleted: () => void): ConfirmRequest => ({
  title: `¿Eliminar a ${client.name}?`,
  description:
    "Se borran sus kits de marca, cuotas, permisos de cotización y proyectos de producción, y no se pueden recuperar. Sus proyectos y cotizaciones se conservan, pero quedan sin cliente.",
  action: "Eliminar cliente",
  run: async () => {
    const failed = await send(`/api/clients/${client.id}`, "DELETE");
    if (!failed) onDeleted();
    return failed;
  },
});

export function ClientFormDialog({ open, onOpenChange, client, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle>{client ? "Editar cliente" : "Crear cliente"}</DialogTitle>
          <DialogDescription className="sr-only">Datos del cliente</DialogDescription>
        </DialogHeader>
        <ClientForm client={client} onSaved={onSaved} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Se monta al abrir la ventana, así parte siempre con los datos vigentes. */
function ClientForm({ client, onSaved, close }: { client: EditableClient | null; onSaved: () => void; close: () => void }) {
  const [data, setData] = useState({
    name: client?.name ?? "",
    slug: client?.slug ?? "",
    logo: client?.logo ?? "",
    hidden: !!client?.hidden,
    is_internal: !!client?.is_internal,
    default_project_id: client?.default_project_id ?? null,
  });
  const [projects, setProjects] = useState<{ id: number; title: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const clientId = client?.id;

  useEffect(() => {
    if (clientId) load<{ id: number; title: string }[]>(`/api/projects?client_id=${clientId}`).then((list) => setProjects(list ?? []));
  }, [clientId]);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    const body = new FormData();
    body.append("file", file);
    body.append("folder", "logos");
    const saved: { url: string } | null = await fetch("/api/upload", { method: "POST", body })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    if (saved) setData((d) => ({ ...d, logo: saved.url }));
    else setError("No se pudo subir el logo. Vuelve a intentarlo.");
    setUploading(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const failed = await send(client ? `/api/clients/${client.id}` : "/api/clients", client ? "PUT" : "POST", data);
    setSaving(false);
    setError(failed);
    if (failed) return;
    onSaved();
    close();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <FormError>{error}</FormError>
      <div className="flex items-center gap-4">
        <ClientMark name={data.name || "?"} logo={data.logo || null} className="h-16 w-16 rounded-xl text-xl" />
        <input type="file" ref={fileRef} onChange={(e) => upload(e.target.files?.[0])} accept="image/*" className="hidden" />
        <QuietButton type="button" onClick={() => fileRef.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
          {data.logo ? "Cambiar logo" : "Subir logo"}
        </QuietButton>
      </div>
      <Field label="Nombre">
        <input required value={data.name} onChange={(e) => setData({ ...data, name: e.target.value })} className={fieldClass} />
      </Field>
      <Field label="Identificador (slug)" hint="El mismo que usa la marca en Practicante. Con él se trae su guía de marca.">
        <input placeholder="ej: lipigas" value={data.slug} onChange={(e) => setData({ ...data, slug: e.target.value.toLowerCase() })} className={cn(fieldClass, "font-mono")} />
      </Field>
      {projects.length > 0 && (
        <Field label="Proyecto día a día" hint="Aparece destacado y primero en la lista de proyectos.">
          <select
            value={data.default_project_id ?? ""}
            onChange={(e) => setData({ ...data, default_project_id: e.target.value ? Number(e.target.value) : null })}
            className={fieldClass}
          >
            <option value="">Ninguno</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.title}</option>
            ))}
          </select>
        </Field>
      )}
      <div>
        <SwitchRow label="Ocultar cliente" hint="Solo lo ven los administradores" checked={data.hidden} onChange={(hidden) => setData({ ...data, hidden })} />
        <SwitchRow label="Cliente interno" hint="Acá se crean los espacios personales de los usuarios" checked={data.is_internal} onChange={(is_internal) => setData({ ...data, is_internal })} />
      </div>
      <DialogFooter>
        <QuietButton type="button" onClick={close}>Cancelar</QuietButton>
        <BrandButton type="submit" disabled={saving || uploading}>
          {saving && <Loader2 className="animate-spin" aria-hidden />}
          {client ? "Guardar" : "Crear cliente"}
        </BrandButton>
      </DialogFooter>
    </form>
  );
}
