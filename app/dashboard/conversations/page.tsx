"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArchiveRestore, ArrowRightLeft, ExternalLink, Images, Loader2 } from "lucide-react";
import { count, usd } from "@/components/dashboard/activity";
import { Choice, ClientProjectChoices, Pages, options, projectLabel, type Option, type ProjectOption } from "@/components/dashboard/filters";
import { load, send } from "@/components/dashboard/send";
import { BrandButton, EmptyRow, Field, FilterTabs, FormError, PageHeader, PageLoading, QuietButton, RowMenu, SearchField, dialogClass, fieldClass } from "@/components/dashboard/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

interface Conversation {
  id: number;
  title: string | null;
  type: string;
  projectId: number | null;
  project: string | null;
  client: string | null;
  user: string | null;
  messages: number;
  pieces: number;
  cost: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  href: string | null;
}

interface Result {
  data: Conversation[];
  total: number;
  filters: { projects: ProjectOption[]; clients: Option[]; users: Option[] };
}

const TYPES = [
  { id: "", label: "Todas" },
  { id: "text", label: "Texto" },
  { id: "image", label: "Imagen" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Voz" },
  { id: "music", label: "Música" },
  { id: "full", label: "Estudio" },
  { id: "canvas", label: "Canvas" },
];
const typeLabel = (type: string) => TYPES.find((t) => t.id === (type === "audio_hd" ? "audio" : type))?.label ?? type;

const PAGE = 50;
const EMPTY = { type: "", client: "", project: "", user: "", archived: "" };

function MoveDialog({ conversation: c, projects, onClose, onMoved }: { conversation: Conversation; projects: ProjectOption[]; onClose: () => void; onMoved: () => void }) {
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const move = async () => {
    setSaving(true);
    const failed = await send(`/api/conversations/${c.id}/move`, "PUT", { project_id: Number(target) });
    setSaving(false);
    if (failed) setError(failed);
    else onMoved();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle>Mover a otro proyecto</DialogTitle>
          <DialogDescription>
            “{c.title || "Sin título"}” está en {c.project ?? "ningún proyecto"}. Se mueve con todos sus mensajes y piezas.
          </DialogDescription>
        </DialogHeader>
        <Field label="Proyecto de destino">
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={fieldClass}>
            <option value="">Elige un proyecto</option>
            {projects.filter((p) => p.id !== c.projectId).map((p) => <option key={p.id} value={p.id}>{projectLabel(p)}</option>)}
          </select>
        </Field>
        <FormError>{error}</FormError>
        <DialogFooter>
          <QuietButton onClick={onClose} disabled={saving}>Cancelar</QuietButton>
          <BrandButton onClick={move} disabled={!target || saving}>{saving && <Loader2 className="animate-spin" aria-hidden />} Mover</BrandButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ConversationsPage() {
  const [filters, setFilters] = useState(EMPTY);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Result | null } | null>(null);
  const [moving, setMoving] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = (patch: Partial<typeof EMPTY>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE) });
    const values = { type: filters.type, client_id: filters.client, project_id: filters.project, user_id: filters.user, archived: filters.archived, search };
    for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
    return params.toString();
  }, [filters, search, page]);
  const key = `${query}#${version}`;

  useEffect(() => {
    let cancelled = false;
    load<Result>(`/api/dashboard/conversations?${query}`).then((data) => {
      if (!cancelled) setResult((old) => ({ key: `${query}#${version}`, data: data ?? old?.data ?? null }));
    });
    return () => {
      cancelled = true;
    };
  }, [query, version]);

  const restore = async (c: Conversation) => {
    const failed = await send(`/api/conversations/${c.id}/restore`, "POST");
    setError(failed);
    if (!failed) reload();
  };

  const data = result?.data;
  const updating = result?.key !== key;
  const filtered = typed !== "" || JSON.stringify(filters) !== JSON.stringify(EMPTY);

  return (
    <div className="space-y-6">
      <PageHeader title="Conversaciones" description="Todas las conversaciones, de cualquier persona y proyecto">
        <FilterTabs label="Estado" value={filters.archived} onChange={(archived) => update({ archived })} options={[{ id: "", label: "Activas" }, { id: "true", label: "Archivadas" }]} />
      </PageHeader>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterTabs label="Tipo" value={filters.type} onChange={(type) => update({ type })} options={TYPES} />
          <SearchField value={typed} onChange={setTyped} label="Buscar título, proyecto o persona" />
        </div>
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <ClientProjectChoices client={filters.client} project={filters.project} clients={data?.filters.clients} projects={data?.filters.projects} onChange={update} />
          <Choice label="Persona" all="todas" value={filters.user} onChange={(user) => update({ user })}>{options(data?.filters.users)}</Choice>
          {filtered && <QuietButton onClick={() => { setFilters(EMPTY); setTyped(""); setPage(0); }}>Limpiar filtros</QuietButton>}
        </div>
      </div>

      <FormError>{error}</FormError>
      {!result && <PageLoading />}
      {result && !data && <p className="text-muted-foreground">No se pudieron cargar las conversaciones. Recarga la página.</p>}
      {data && (
        <div aria-busy={updating} className={cn("space-y-4 transition-opacity", updating && "opacity-50")}>
          <p className="text-sm font-semibold" aria-live="polite">{count(data.total)} {data.total === 1 ? "conversación" : "conversaciones"}</p>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Conversación</TableHead>
                <TableHead className="text-right">Costo</TableHead>
                <TableHead>Proyecto</TableHead>
                <TableHead>Creada por</TableHead>
                <TableHead className="text-right">Piezas</TableHead>
                <TableHead className="text-right">Mensajes</TableHead>
                <TableHead>{filters.archived ? "Archivada" : "Último cambio"}</TableHead>
                <TableHead className="w-14"><span className="sr-only">Acciones</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.length === 0 && <EmptyRow colSpan={8}>Ninguna conversación coincide.</EmptyRow>}
              {data.data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="max-w-[180px] truncate font-semibold sm:max-w-[280px]" title={c.title ?? undefined}>
                      {c.href ? <Link href={c.href} className="hover:underline">{c.title || "Sin título"}</Link> : c.title || "Sin título"}
                    </div>
                    <div className="text-[13px] text-muted-foreground">{typeLabel(c.type)}</div>
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", !c.cost && "text-muted-foreground")}>{usd(c.cost)}</TableCell>
                  <TableCell>
                    <div className="max-w-[200px] truncate">{c.project ?? "Sin proyecto"}</div>
                    {c.client && <div className="max-w-[200px] truncate text-[13px] text-muted-foreground">{c.client}</div>}
                  </TableCell>
                  <TableCell>{c.user}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", !c.pieces && "text-muted-foreground")}>
                    {c.pieces ? <Link href={`/dashboard/generations?conversation_id=${c.id}`} className="underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-foreground">{count(c.pieces)}</Link> : 0}
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", !c.messages && "text-muted-foreground")}>{count(c.messages)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDateLocal(c.archivedAt ?? c.updatedAt)}</TableCell>
                  <TableCell className="text-right">
                    <RowMenu label={`Acciones de ${c.title || "la conversación"}`}>
                      {c.href && <DropdownMenuItem asChild><Link href={c.href}><ExternalLink aria-hidden /> Abrir</Link></DropdownMenuItem>}
                      {c.pieces > 0 && <DropdownMenuItem asChild><Link href={`/dashboard/generations?conversation_id=${c.id}`}><Images aria-hidden /> Ver piezas</Link></DropdownMenuItem>}
                      {c.archivedAt ? (
                        <DropdownMenuItem onSelect={() => restore(c)}><ArchiveRestore aria-hidden /> Restaurar</DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onSelect={() => setMoving(c)}><ArrowRightLeft aria-hidden /> Mover a otro proyecto</DropdownMenuItem>
                      )}
                    </RowMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pages page={page} size={PAGE} shown={data.data.length} total={data.total} busy={updating} onPage={setPage} />
        </div>
      )}

      {moving && data && (
        <MoveDialog conversation={moving} projects={data.filters.projects} onClose={() => setMoving(null)} onMoved={() => { setMoving(null); reload(); }} />
      )}
    </div>
  );
}
