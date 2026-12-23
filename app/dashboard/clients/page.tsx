"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import {
  BrandButton,
  ClientMark,
  EmptyRow,
  Field,
  FormError,
  PageHeader,
  PageLoading,
  QuietButton,
  RowMenu,
  SearchField,
  SwitchRow,
  dialogClass,
  fieldClass,
} from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

interface Client {
  id: number;
  name: string;
  slug: string | null;
  logo: string | null;
  hidden: boolean;
  is_internal: boolean;
  default_project_id: number | null;
  monthly_image_limit: number | null;
  monthly_video_limit: number | null;
  created_at: string;
  project_count: number;
}

interface ProjectOption {
  id: number;
  title: string;
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const quota = (limit: number | null) => (limit === null ? "Sin límite" : limit === 0 ? "Bloqueado" : `${limit.toLocaleString("es-CL")} al mes`);

export default function ClientsPage() {
  const router = useRouter();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [formData, setFormData] = useState({ name: "", slug: "", logo: "", hidden: false, is_internal: false, default_project_id: null as number | null });
  const [clientProjects, setClientProjects] = useState<ProjectOption[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      if (res.ok) {
        const data = await res.json();
        setClients(data);
      }
    } catch (err) {
      console.error("Error fetching clients:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const fetchClientProjects = useCallback(async (clientId: number) => {
    try {
      const res = await fetch(`/api/projects?client_id=${clientId}`);
      if (res.ok) {
        const data = await res.json();
        setClientProjects(data.map((p: { id: number; title: string }) => ({ id: p.id, title: p.title })));
      }
    } catch (err) {
      console.error("Error fetching projects:", err);
    }
  }, []);

  const openCreateDialog = () => {
    setEditingClient(null);
    setFormData({ name: "", slug: "", logo: "", hidden: false, is_internal: false, default_project_id: null });
    setClientProjects([]);
    setError("");
    setIsDialogOpen(true);
  };

  const openEditDialog = (client: Client) => {
    setEditingClient(client);
    setFormData({ name: client.name, slug: client.slug || "", logo: client.logo || "", hidden: !!client.hidden, is_internal: !!client.is_internal, default_project_id: client.default_project_id });
    setError("");
    fetchClientProjects(client.id);
    setIsDialogOpen(true);
  };

  const openDeleteDialog = (client: Client) => {
    setDeletingClient(client);
    setError("");
    setIsDeleteDialogOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "logos");

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setFormData((prev) => ({ ...prev, logo: data.url }));
      } else {
        setError("Error al subir imagen");
      }
    } catch (err) {
      console.error("Upload error:", err);
      setError("Error al subir imagen");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const url = editingClient
        ? `/api/clients/${editingClient.id}`
        : "/api/clients";
      const method = editingClient ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Error al guardar");
        return;
      }

      setIsDialogOpen(false);
      fetchClients();
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingClient) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/clients/${deletingClient.id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setIsDeleteDialogOpen(false);
        fetchClients();
      } else {
        const data = await res.json();
        setError(data.error || "No se pudo eliminar");
      }
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;

  const rows = clients.filter((c) => plain(`${c.name} ${c.slug ?? ""}`).includes(plain(query.trim())));

  return (
    <div className="space-y-6">
      <PageHeader title="Clientes" description="Marcas, cuotas y kits de cada cliente">
        <SearchField value={query} onChange={setQuery} label="Buscar cliente" />
        <BrandButton onClick={openCreateDialog}>
          <Plus aria-hidden /> Crear cliente
        </BrandButton>
      </PageHeader>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Cliente</TableHead>
            <TableHead className="text-right">Proyectos</TableHead>
            <TableHead>Cuota de imágenes</TableHead>
            <TableHead>Cuota de videos</TableHead>
            <TableHead>Creado</TableHead>
            <TableHead className="w-14"><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={6}>{clients.length === 0 ? "Todavía no hay clientes." : "Ningún cliente coincide."}</EmptyRow>}
          {rows.map((client) => (
            <TableRow key={client.id} onClick={() => router.push(`/dashboard/clients/${client.id}`)} className="cursor-pointer">
              <TableCell>
                <div className="flex items-center gap-3">
                  <ClientMark name={client.name} logo={client.logo} className="h-10 w-10" />
                  <Link href={`/dashboard/clients/${client.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">
                    {client.name}
                  </Link>
                  {!!client.is_internal && <span className="text-[13px] text-muted-foreground">Interno</span>}
                  {!!client.hidden && <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-label="Oculto" />}
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{client.project_count}</TableCell>
              {[client.monthly_image_limit, client.monthly_video_limit].map((limit, i) => (
                <TableCell key={i} className={cn("tabular-nums", limit === null && "text-muted-foreground", limit === 0 && "font-semibold text-destructive")}>
                  {quota(limit)}
                </TableCell>
              ))}
              <TableCell className="text-muted-foreground">{formatDateLocal(client.created_at)}</TableCell>
              <TableCell onClick={(e) => e.stopPropagation()} className="cursor-default text-right">
                <RowMenu label={`Acciones de ${client.name}`}>
                  <DropdownMenuItem onClick={() => openEditDialog(client)}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => openDeleteDialog(client)}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                </RowMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>{editingClient ? "Editar cliente" : "Crear cliente"}</DialogTitle>
            <DialogDescription className="sr-only">Datos del cliente</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-5">
            <FormError>{error}</FormError>
            <div className="flex items-center gap-4">
              <ClientMark name={formData.name || "?"} logo={formData.logo || null} className="h-16 w-16 rounded-xl text-xl" />
              <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="image/*" className="hidden" />
              <QuietButton type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                {uploading ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
                {formData.logo ? "Cambiar logo" : "Subir logo"}
              </QuietButton>
            </div>
            <Field label="Nombre">
              <input required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={fieldClass} />
            </Field>
            <Field label="Identificador (slug)" hint="El mismo que usa la marca en Practicante. Con él se trae su guía de marca.">
              <input placeholder="ej: lipigas" value={formData.slug} onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase() })} className={cn(fieldClass, "font-mono")} />
            </Field>
            {editingClient && clientProjects.length > 0 && (
              <Field label="Proyecto día a día" hint="Aparece destacado y primero en la lista de proyectos.">
                <select
                  value={formData.default_project_id ?? ""}
                  onChange={(e) => setFormData({ ...formData, default_project_id: e.target.value ? Number(e.target.value) : null })}
                  className={fieldClass}
                >
                  <option value="">Ninguno</option>
                  {clientProjects.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
              </Field>
            )}
            <div>
              <SwitchRow label="Ocultar cliente" hint="Solo lo ven los administradores" checked={formData.hidden} onChange={(hidden) => setFormData({ ...formData, hidden })} />
              <SwitchRow label="Cliente interno" hint="Acá se crean los espacios personales de los usuarios" checked={formData.is_internal} onChange={(is_internal) => setFormData({ ...formData, is_internal })} />
            </div>
            <DialogFooter>
              <QuietButton type="button" onClick={() => setIsDialogOpen(false)}>Cancelar</QuietButton>
              <BrandButton type="submit" disabled={saving}>
                {saving && <Loader2 className="animate-spin" aria-hidden />}
                {editingClient ? "Guardar" : "Crear cliente"}
              </BrandButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>¿Eliminar a {deletingClient?.name}?</DialogTitle>
            <DialogDescription>Sus proyectos quedarán sin cliente.</DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <DialogFooter>
            <QuietButton onClick={() => setIsDeleteDialogOpen(false)}>Cancelar</QuietButton>
            <Button variant="destructive" onClick={handleDelete} disabled={saving} className="h-11 rounded-xl px-4 font-semibold">
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              Eliminar cliente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
