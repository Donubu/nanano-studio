"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Loader2, Lock, Pencil, Plus } from "lucide-react";
import {
  BrandButton,
  ClientMark,
  EmptyRow,
  Field,
  FilterTabs,
  FormError,
  PageHeader,
  PageLoading,
  QuietButton,
  SearchField,
  SortHead,
  StatusTag,
  SwitchRow,
  dialogClass,
  fieldClass,
} from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

interface Client {
  id: number;
  name: string;
  logo: string | null;
}

interface Project {
  id: number;
  title: string;
  description: string | null;
  client_id: number | null;
  client_name: string | null;
  client_logo: string | null;
  status: string;
  hidden: boolean;
  is_personal?: number;
  conversation_count: number;
  last_message_at: string | null;
  estimated_cost: number;
  created_at: string;
}

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  active: { label: "Activo", tone: "ok" },
  paused: { label: "Pausado", tone: "warn" },
  completed: { label: "Completado", tone: "neutral" },
  cancelled: { label: "Cancelado", tone: "bad" },
};
const TABS = [
  { id: "all", label: "Todos" },
  { id: "active", label: "Activos" },
  { id: "paused", label: "Pausados" },
  { id: "completed", label: "Completados" },
  { id: "cancelled", label: "Cancelados" },
];

type SortKey = "title" | "client_name" | "status" | "conversation_count" | "estimated_cost" | "last_message_at" | "created_at";
const NUMERIC: SortKey[] = ["conversation_count", "estimated_cost"];
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "last_message_at", dir: "desc" });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    client_id: "",
    status: "active",
    hidden: false,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchProjects = useCallback(async () => {
    try {
      const res = await fetch("/api/projects");
      if (res.ok) {
        const data = await res.json();
        setProjects(data);
      }
    } catch (err) {
      console.error("Error fetching projects:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      if (res.ok) {
        const data = await res.json();
        setClients(data);
      }
    } catch (err) {
      console.error("Error fetching clients:", err);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
    fetchClients();
  }, [fetchProjects, fetchClients]);

  const openCreateDialog = () => {
    setEditingProject(null);
    setFormData({ title: "", description: "", client_id: "", status: "active", hidden: false });
    setError("");
    setIsDialogOpen(true);
  };

  const openEditDialog = (project: Project) => {
    setEditingProject(project);
    setFormData({
      title: project.title,
      description: project.description || "",
      client_id: project.client_id?.toString() || "",
      status: project.status,
      hidden: !!project.hidden,
    });
    setError("");
    setIsDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const url = editingProject
        ? `/api/projects/${editingProject.id}`
        : "/api/projects";
      const method = editingProject ? "PUT" : "POST";

      const payload = {
        ...formData,
        client_id: formData.client_id ? Number(formData.client_id) : null,
      };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Error al guardar");
        return;
      }

      setIsDialogOpen(false);
      fetchProjects();
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const matching = useMemo(
    () => projects.filter((p) => plain(`${p.title} ${p.client_name ?? ""} ${p.description ?? ""}`).includes(plain(query.trim()))),
    [projects, query],
  );
  const rows = useMemo(() => {
    const { key, dir } = sort;
    return matching
      .filter((p) => status === "all" || p.status === status)
      .sort((a, b) => {
        const [x, y] = [a[key], b[key]];
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
        // El costo llega como texto desde la base: se compara como número.
        const diff = NUMERIC.includes(key) ? Number(x) - Number(y) : String(x).localeCompare(String(y), "es");
        return dir === "asc" ? diff : -diff;
      });
  }, [matching, status, sort]);
  const tabs = TABS.map((t) => ({ ...t, count: t.id === "all" ? matching.length : matching.filter((p) => p.status === t.id).length }));

  const onSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key.endsWith("_at") || NUMERIC.includes(key) ? "desc" : "asc" },
    );

  if (loading) return <PageLoading />;

  return (
    <div className="space-y-6">
      <PageHeader title="Proyectos" description="Todo lo que se está haciendo, por cliente">
        <BrandButton onClick={openCreateDialog}>
          <Plus aria-hidden /> Crear proyecto
        </BrandButton>
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs label="Filtrar por estado" value={status} onChange={setStatus} options={tabs} />
        <SearchField value={query} onChange={setQuery} label="Buscar proyecto o cliente" />
      </div>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <SortHead id="title" sort={sort} onSort={onSort}>Proyecto</SortHead>
            <SortHead id="client_name" sort={sort} onSort={onSort}>Cliente</SortHead>
            <SortHead id="status" sort={sort} onSort={onSort}>Estado</SortHead>
            <SortHead id="conversation_count" sort={sort} onSort={onSort} align="right">Conversaciones</SortHead>
            <SortHead id="estimated_cost" sort={sort} onSort={onSort} align="right">Costo aprox. (US$)</SortHead>
            <SortHead id="last_message_at" sort={sort} onSort={onSort}>Última actividad</SortHead>
            <SortHead id="created_at" sort={sort} onSort={onSort}>Creado</SortHead>
            <TableHead className="w-14"><span className="sr-only">Editar</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={8}>{projects.length === 0 ? "Todavía no hay proyectos." : "Ningún proyecto coincide."}</EmptyRow>}
          {rows.map((project) => {
            const state = STATUS[project.status] ?? { label: project.status, tone: "neutral" as const };
            const cost = Number(project.estimated_cost) || 0;
            return (
              <TableRow key={project.id} onClick={() => router.push(`/dashboard/projects/${project.id}`)} className="cursor-pointer">
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Link href={`/dashboard/projects/${project.id}`} onClick={(e) => e.stopPropagation()} className="max-w-[360px] truncate font-semibold hover:underline">
                      {project.title}
                    </Link>
                    {!!project.is_personal && <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Espacio personal" />}
                    {!!project.hidden && <EyeOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Oculto" />}
                  </div>
                  {project.description && <div className="max-w-[360px] truncate text-[13px] text-muted-foreground">{project.description}</div>}
                </TableCell>
                <TableCell>
                  {project.client_name ? (
                    <div className="flex items-center gap-2.5">
                      <ClientMark name={project.client_name} logo={project.client_logo} />
                      {project.client_name}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">Sin cliente</span>
                  )}
                </TableCell>
                <TableCell><StatusTag tone={state.tone}>{state.label}</StatusTag></TableCell>
                <TableCell className={cn("text-right tabular-nums", !project.conversation_count && "text-muted-foreground")}>
                  {Number(project.conversation_count).toLocaleString("es-CL")}
                </TableCell>
                <TableCell className={cn("text-right tabular-nums", !cost && "text-muted-foreground")}>
                  {cost.toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </TableCell>
                <TableCell className={cn(!project.last_message_at && "text-muted-foreground")}>
                  {project.last_message_at ? formatDateLocal(project.last_message_at) : "Sin actividad"}
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDateLocal(project.created_at)}</TableCell>
                <TableCell onClick={(e) => e.stopPropagation()} className="cursor-default text-right">
                  <Button variant="ghost" size="icon" aria-label={`Editar ${project.title}`} onClick={() => openEditDialog(project)} className="h-10 w-10 cursor-pointer rounded-xl text-muted-foreground">
                    <Pencil aria-hidden />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>{editingProject ? "Editar proyecto" : "Crear proyecto"}</DialogTitle>
            <DialogDescription className="sr-only">Datos del proyecto</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-5">
            <FormError>{error}</FormError>
            <Field label="Nombre">
              <input required value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={fieldClass} />
            </Field>
            <Field label="Descripción (opcional)">
              <textarea rows={3} value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} className={cn(fieldClass, "h-auto resize-none py-2.5")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Cliente">
                <select value={formData.client_id} onChange={(e) => setFormData({ ...formData, client_id: e.target.value })} className={fieldClass}>
                  <option value="">Sin cliente</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Estado">
                <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className={fieldClass}>
                  {Object.entries(STATUS).map(([id, { label }]) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </select>
              </Field>
            </div>
            <SwitchRow label="Ocultar proyecto" hint="Solo lo ven los administradores" checked={formData.hidden} onChange={(hidden) => setFormData({ ...formData, hidden })} />
            <DialogFooter>
              <QuietButton type="button" onClick={() => setIsDialogOpen(false)}>Cancelar</QuietButton>
              <BrandButton type="submit" disabled={saving}>
                {saving && <Loader2 className="animate-spin" aria-hidden />}
                {editingProject ? "Guardar" : "Crear proyecto"}
              </BrandButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
