"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LayoutGrid, List, X } from "lucide-react";
import { count } from "@/components/dashboard/activity";
import { Choice, ClientProjectChoices, Pages, options, type Option, type ProjectOption } from "@/components/dashboard/filters";
import { GenerationTile, GenerationViewer, KIND_LABEL, credits, money, type Generation } from "@/components/dashboard/generation";
import { PeriodPicker, periodQuery, type PeriodValue } from "@/components/dashboard/period";
import { load } from "@/components/dashboard/send";
import { EmptyRow, FilterTabs, PageHeader, PageLoading, QuietButton, SearchField, StatusTag } from "@/components/dashboard/ui";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateTimeLocal } from "@/lib/utils";

interface Result {
  data: Generation[];
  total: number;
  limit: number;
  offset: number;
  totals: { cost: number; images: number; videos: number; audios: number; songs: number; topaz: number; topazCredits: number };
  filters: { projects: ProjectOption[]; clients: Option[]; users: Option[]; models: Option[] };
}

const TYPES = [
  { id: "", label: "Todas" },
  { id: "image", label: "Imágenes" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Voz" },
  { id: "music", label: "Música" },
  { id: "text", label: "Texto" },
  { id: "topaz", label: "Topaz" },
  { id: "failed", label: "Fallidas" },
];

const PAGE = 48;
const EMPTY = { type: "", client: "", project: "", user: "", model: "", origin: "", deleted: false };
type Filters = typeof EMPTY;

export default function GenerationsPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Generations />
    </Suspense>
  );
}

function Generations() {
  const router = useRouter();
  // Desde Conversaciones ("Ver piezas") se llega con una sola conversación.
  const conversation = useSearchParams().get("conversation_id") ?? "";
  const leaveConversation = () => {
    router.replace("/dashboard/generations");
    setPage(0);
  };
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [period, setPeriod] = useState<PeriodValue>({ id: "all", from: "", to: "" });
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [result, setResult] = useState<{ query: string; data: Result | null } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const update = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const query = useMemo(() => {
    const when = periodQuery(period);
    if (!when) return null;
    const params = new URLSearchParams({ ...when, limit: String(PAGE), offset: String(page * PAGE) });
    const values = { type: filters.type, client_id: filters.client, project_id: filters.project, user_id: filters.user, model_id: filters.model, origin: filters.origin, conversation_id: conversation, search };
    for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
    if (filters.deleted) params.set("include_deleted", "true");
    return params.toString();
  }, [filters, period, search, page, conversation]);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    load<Result>(`/api/dashboard/generations?${query}`).then((data) => {
      if (cancelled) return;
      setOpen(null);
      setResult((old) => ({ query, data: data ?? old?.data ?? null }));
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const data = result?.data;
  const items = data?.data ?? [];
  const updating = !!query && result?.query !== query;
  const filtered = conversation !== "" || typed !== "" || period.id !== "all" || JSON.stringify(filters) !== JSON.stringify(EMPTY);
  const step = useCallback((by: number) => setOpen((i) => (i === null ? null : (i + by + items.length) % items.length)), [items.length]);

  const clear = () => {
    setFilters(EMPTY);
    setPeriod({ id: "all", from: "", to: "" });
    setTyped("");
    setPage(0);
    if (conversation) leaveConversation();
  };

  const summary = data && [
    `${count(data.total)} ${data.total === 1 ? "resultado" : "resultados"}`,
    money(data.totals.cost),
    data.totals.topazCredits > 0 && `${credits(data.totals.topazCredits)} Topaz`,
  ].filter(Boolean).join(", ");

  return (
    <div className="space-y-6">
      <PageHeader title="Generaciones" description="Todo lo que se ha generado, de cualquier persona y proyecto">
        <div role="group" aria-label="Vista" className="flex gap-1">
          {([["grid", "Cuadrícula", LayoutGrid], ["list", "Lista", List]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
              className={cn("flex h-11 cursor-pointer items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors", view === id ? "bg-accent" : "text-muted-foreground hover:text-foreground")}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </PageHeader>

      <div className="space-y-3">
        {conversation && (
          <QuietButton onClick={leaveConversation} aria-label="Dejar de ver solo esta conversación" className="max-w-full">
            <span className="truncate">Solo de {items[0]?.conversation.title ? `“${items[0].conversation.title}”` : "una conversación"}</span> <X aria-hidden />
          </QuietButton>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterTabs label="Tipo" value={filters.type} onChange={(type) => update({ type })} options={TYPES} />
          <SearchField value={typed} onChange={setTyped} label="Buscar por texto o persona" />
        </div>
        <PeriodPicker value={period} onChange={(p) => { setPeriod(p); setPage(0); }} />
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <ClientProjectChoices client={filters.client} project={filters.project} clients={data?.filters.clients} projects={data?.filters.projects} onChange={update} />
          <Choice label="Persona" all="todas" value={filters.user} onChange={(user) => update({ user })}>
            {options(data?.filters.users)}
          </Choice>
          <Choice label="Modelo" value={filters.model} onChange={(model) => update({ model })}>
            {options(data?.filters.models)}
          </Choice>
          <Choice label="Origen" value={filters.origin} onChange={(origin) => update({ origin })}>
            <option value="chat">Conversación</option>
            <option value="full">Estudio</option>
            <option value="canvas">Canvas</option>
          </Choice>
          <label className="flex h-11 cursor-pointer items-center gap-2.5 px-1 text-sm">
            <Switch checked={filters.deleted} onCheckedChange={(deleted) => update({ deleted })} />
            Incluir eliminadas
          </label>
          {filtered && <QuietButton onClick={clear} className="col-span-2">Limpiar filtros</QuietButton>}
        </div>
      </div>

      {!result && <PageLoading />}
      {result && !data && <p className="text-muted-foreground">No se pudieron cargar las generaciones. Recarga la página.</p>}
      {data && (
        <div aria-busy={updating} className={cn("space-y-4 transition-opacity", updating && "opacity-50")}>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            <span className="font-semibold text-foreground">{summary}</span>
            {!filters.type && data.total > 0 && (
              <span className="ml-3">
                {count(data.totals.images)} imágenes, {count(data.totals.videos)} videos, {count(data.totals.audios)} de voz, {count(data.totals.songs)} de música
              </span>
            )}
          </p>

          {view === "grid" ? (
            items.length ? (
              <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                {items.map((g, i) => <li key={g.key}><GenerationTile generation={g} onOpen={() => setOpen(i)} /></li>)}
              </ul>
            ) : (
              <p className="py-12 text-center text-muted-foreground">Ninguna generación coincide.</p>
            )
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Generación</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Proyecto</TableHead>
                  <TableHead>Persona</TableHead>
                  <TableHead>Modelo</TableHead>
                  <TableHead>Fecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 && <EmptyRow colSpan={7}>Ninguna generación coincide.</EmptyRow>}
                {items.map((g, i) => (
                  <TableRow key={g.key} onClick={() => setOpen(i)} className={cn("cursor-pointer", g.deleted && "text-muted-foreground")}>
                    <TableCell>
                      <button type="button" className="block max-w-[200px] cursor-pointer truncate text-left font-semibold hover:underline sm:max-w-[240px] 2xl:max-w-[420px]">
                        {g.prompt || g.content || g.conversation.title || KIND_LABEL[g.kind]}
                      </button>
                      <div className="max-w-[200px] truncate text-[13px] text-muted-foreground sm:max-w-[240px] 2xl:max-w-[420px]">{g.conversation.title}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{g.credits !== null ? credits(g.credits) : money(g.cost)}</TableCell>
                    <TableCell>
                      {g.kind === "failed" ? <StatusTag tone="bad">Falló</StatusTag> : g.uploaded ? `${KIND_LABEL[g.kind]} subida` : KIND_LABEL[g.kind]}
                      {g.deleted && <div className="text-[13px]">Eliminada</div>}
                    </TableCell>
                    <TableCell>
                      <div className="max-w-[220px] truncate">{g.project ?? "Sin proyecto"}</div>
                      {g.client && <div className="max-w-[220px] truncate text-[13px] text-muted-foreground">{g.client}</div>}
                    </TableCell>
                    <TableCell>{g.user}</TableCell>
                    <TableCell className="text-muted-foreground">{g.model}</TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTimeLocal(g.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Pages page={page} size={PAGE} shown={items.length} total={data.total} busy={updating} onPage={setPage} />
        </div>
      )}

      {open !== null && items[open] && (
        <GenerationViewer generation={items[open]} position={`${open + 1} de ${items.length}`} onStep={items.length > 1 ? step : undefined} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
