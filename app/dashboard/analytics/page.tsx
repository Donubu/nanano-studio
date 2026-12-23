"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Figure, TimeChart, Totals, compact, count, usd, type DayRange } from "@/components/dashboard/activity";
import { PeriodPicker, periodQuery, type PeriodValue } from "@/components/dashboard/period";
import { load } from "@/components/dashboard/send";
import { EmptyRow, FilterTabs, PageHeader, PageLoading, Section, SortHead } from "@/components/dashboard/ui";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface Usage {
  tokensInput: number;
  tokensOutput: number;
  totalTokens: number;
  estimatedCost: number;
  imageCount: number;
  videoCount: number;
  musicCount: number;
  audioCount: number;
  audioHdCount: number;
  messageCount: number;
  conversationCount: number;
}

interface Analytics {
  range: DayRange;
  dailyStats: (Usage & { date: string })[];
  modelBreakdown: (Usage & { modelId: number | null; modelName: string })[];
  modelQualityBreakdown: { modelId: number | null; imageSize: string; estimatedCost: number; imageCount: number }[];
  userBreakdown: (Usage & { userId: number; userName: string })[];
  projectBreakdown: (Usage & { projectId: number | null; projectName: string; clientId: number | null; clientName: string | null })[];
  summary: Usage & { topazImageCredits: number; topazVideoCredits: number };
  generationTypes: { type: string; count: number; cost: number }[];
  budgetStats: { total: number; draft: number; accepted: number; rejected: number; totalAmount: number; acceptedAmount: number };
}

const voices = (u: Usage) => u.audioCount + u.audioHdCount;

const METRICS = [
  { id: "cost", label: "Gasto", value: (u: Usage) => u.estimatedCost, format: usd },
  { id: "images", label: "Imágenes", value: (u: Usage) => u.imageCount, format: count },
  { id: "videos", label: "Videos", value: (u: Usage) => u.videoCount, format: count },
  { id: "audio", label: "Voz", value: voices, format: count },
  { id: "music", label: "Música", value: (u: Usage) => u.musicCount, format: count },
  { id: "tokens", label: "Tokens", value: (u: Usage) => u.totalTokens, format: compact },
] as const;
type MetricId = (typeof METRICS)[number]["id"];

const TYPES: [string, string][] = [
  ["image", "Imágenes"],
  ["video", "Videos"],
  ["audio", "Voz"],
  ["audio_hd", "Voz Chirp 3 HD"],
  ["music", "Música"],
  ["text", "Texto"],
  ["failed", "Fallidas"],
  ["pending", "Sin terminar"],
];

type GroupId = "projects" | "clients" | "users" | "models";
const GROUPS: { id: GroupId; label: string; head: string }[] = [
  { id: "projects", label: "Proyectos", head: "Proyecto" },
  { id: "clients", label: "Clientes", head: "Cliente" },
  { id: "users", label: "Personas", head: "Persona" },
  { id: "models", label: "Modelos", head: "Modelo" },
];

interface Row extends Usage {
  key: string;
  name: string;
  detail?: string;
  href?: string;
}

const USAGE_KEYS = ["tokensInput", "tokensOutput", "totalTokens", "estimatedCost", "imageCount", "videoCount", "musicCount", "audioCount", "audioHdCount", "messageCount", "conversationCount"] as const satisfies (keyof Usage)[];

function rowsOf(data: Analytics, group: GroupId): Row[] {
  switch (group) {
    case "projects":
      return data.projectBreakdown.map((p) => ({
        ...p,
        key: String(p.projectId),
        name: p.projectName,
        detail: p.clientName ?? undefined,
        href: p.projectId ? `/dashboard/projects/${p.projectId}` : undefined,
      }));
    case "clients": {
      const clients = new Map<string, Row>();
      for (const p of data.projectBreakdown) {
        const key = String(p.clientId);
        const row = clients.get(key);
        if (row) for (const k of USAGE_KEYS) row[k] += p[k];
        else clients.set(key, { ...p, key, name: p.clientName ?? "Sin cliente", href: p.clientId ? `/dashboard/clients/${p.clientId}` : undefined });
      }
      return [...clients.values()];
    }
    case "users":
      return data.userBreakdown.map((u) => ({ ...u, key: String(u.userId), name: u.userName }));
    case "models":
      return data.modelBreakdown.map((m) => ({
        ...m,
        key: String(m.modelId),
        name: m.modelName,
        detail: data.modelQualityBreakdown
          .filter((q) => q.modelId === m.modelId)
          .map((q) => `${q.imageSize}: ${count(q.imageCount)} (${usd(q.estimatedCost)})`)
          .join(", ") || undefined,
      }));
  }
}

const COLUMNS = [
  { id: "cost", label: "Costo", value: (u: Usage) => u.estimatedCost, format: usd },
  { id: "images", label: "Imágenes", value: (u: Usage) => u.imageCount, format: count },
  { id: "videos", label: "Videos", value: (u: Usage) => u.videoCount, format: count },
  { id: "audio", label: "Voz", value: voices, format: count },
  { id: "music", label: "Música", value: (u: Usage) => u.musicCount, format: count },
  { id: "tokens", label: "Tokens", value: (u: Usage) => u.totalTokens, format: compact },
  { id: "conversations", label: "Conversaciones", value: (u: Usage) => u.conversationCount, format: count },
] as const;
type SortKey = "name" | (typeof COLUMNS)[number]["id"];

function Breakdown({ data }: { data: Analytics }) {
  const [group, setGroup] = useState<GroupId>("projects");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "cost", dir: "desc" });
  const rows = useMemo(() => {
    const value = COLUMNS.find((c) => c.id === sort.key)?.value;
    return rowsOf(data, group).sort((a, b) => {
      const diff = value ? value(a) - value(b) : a.name.localeCompare(b.name, "es");
      return sort.dir === "asc" ? diff : -diff;
    });
  }, [data, group, sort]);
  const total = rows.reduce((sum, r) => sum + r.estimatedCost, 0);
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" }));

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[22px]">Quién y qué generó</h2>
        <FilterTabs label="Agrupar por" value={group} onChange={setGroup} options={GROUPS} />
      </div>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <SortHead id="name" sort={sort} onSort={onSort}>{GROUPS.find((g) => g.id === group)!.head}</SortHead>
            {COLUMNS.map((c) => (
              <SortHead key={c.id} id={c.id} sort={sort} onSort={onSort} align="right">{c.label}</SortHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={COLUMNS.length + 1}>Sin actividad en este período.</EmptyRow>}
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell>
                <div className="max-w-[180px] truncate font-semibold sm:max-w-[360px]">
                  {row.href ? <Link href={row.href} className="hover:underline">{row.name}</Link> : row.name}
                </div>
                {row.detail && <div className="max-w-[180px] truncate text-[13px] text-muted-foreground sm:max-w-[360px]" title={row.detail}>{row.detail}</div>}
              </TableCell>
              {COLUMNS.map((c) => {
                const value = c.value(row);
                return (
                  <TableCell key={c.id} className={cn("text-right tabular-nums", !value && "text-muted-foreground")}>
                    {c.format(value)}
                    {c.id === "cost" && total > 0 && (
                      <div className="text-[13px] text-muted-foreground">{((value / total) * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%</div>
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState<PeriodValue>({ id: "30", from: "", to: "" });
  const [result, setResult] = useState<{ query: string; data: Analytics | null } | null>(null);
  const [metricId, setMetricId] = useState<MetricId>("cost");
  const params = periodQuery(period);
  const query = params && new URLSearchParams(params).toString();

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    load<Analytics>(`/api/dashboard/analytics?${query}`).then((data) => !cancelled && setResult({ query, data }));
    return () => {
      cancelled = true;
    };
  }, [query]);

  const data = result?.data;
  const metric = METRICS.find((m) => m.id === metricId)!;
  // Mientras llega el período nuevo se deja el anterior, atenuado.
  const updating = !!query && result?.query !== query;

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <PageHeader title="Estadísticas" description="Cuánto se genera, cuánto cuesta y quién lo usa" />
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>

      {!result && <PageLoading />}
      {result && !data && !updating && <p className="text-muted-foreground">No se pudieron cargar las estadísticas. Recarga la página.</p>}
      {data && (
        <div aria-busy={updating} className={cn("space-y-12 transition-opacity", updating && "opacity-50")}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            <Figure label="Costo estimado" value={usd(data.summary.estimatedCost)} />
            <Figure label="Imágenes" value={count(data.summary.imageCount)} />
            <Figure label="Videos" value={count(data.summary.videoCount)} />
            <Figure label="Conversaciones con actividad" value={count(data.summary.conversationCount)} />
          </dl>

          {data.range.from !== data.range.to && (
            <div className="space-y-4">
              <FilterTabs label="Qué mostrar en el gráfico" value={metricId} onChange={setMetricId} options={METRICS.map(({ id, label }) => ({ id, label }))} />
              <TimeChart
                title={`${metric.label} en el período`}
                days={data.dailyStats.map((d) => ({ date: d.date, value: metric.value(d) }))}
                range={data.range}
                format={metric.format}
                empty="Sin actividad en este período."
              />
            </div>
          )}

          <Breakdown data={data} />

          <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
            <Section title="Por tipo">
              <Totals
                rows={TYPES.flatMap(([type, label]): [string, string][] => {
                  const t = data.generationTypes.find((g) => g.type === type);
                  return t ? [[label, `${count(t.count)} (${usd(t.cost)})`]] : [];
                })}
              />
            </Section>
            <Section title="Otros totales">
              <Totals
                rows={[
                  ["Tokens de entrada", compact(data.summary.tokensInput)],
                  ["Tokens de salida", compact(data.summary.tokensOutput)],
                  ["Créditos Topaz en imágenes", count(data.summary.topazImageCredits)],
                  ["Créditos Topaz en videos", count(data.summary.topazVideoCredits)],
                  ...(data.budgetStats.total > 0
                    ? ([
                        ["Cotizaciones", `${count(data.budgetStats.total)} (${count(data.budgetStats.accepted)} aprobadas, ${count(data.budgetStats.draft)} en borrador)`],
                        ["Monto cotizado", `$${count(data.budgetStats.totalAmount)}`],
                        ["Monto aprobado", `$${count(data.budgetStats.acceptedAmount)}`],
                      ] as [string, string][])
                    : []),
                ]}
              />
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}
