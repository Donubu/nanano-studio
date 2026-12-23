"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Lock, Pencil, Plus } from "lucide-react";
import { ProjectFormDialog, ProjectStatus } from "@/components/dashboard/project-form";
import { BrandButton, ClientMark, EmptyRow, FilterTabs, PageHeader, PageLoading, SearchField, SortHead } from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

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
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "last_message_at", dir: "desc" });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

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

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const openCreateDialog = () => {
    setEditingProject(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (project: Project) => {
    setEditingProject(project);
    setIsDialogOpen(true);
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
                <TableCell><ProjectStatus status={project.status} /></TableCell>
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

      <ProjectFormDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} project={editingProject} onSaved={fetchProjects} />
    </div>
  );
}
