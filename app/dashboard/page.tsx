"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PageHeader, PageLoading } from "@/components/dashboard/ui";

interface DashboardStats {
  totalUsers: number;
  totalProjects: number;
  totalConversations: number;
  totalImages: number;
  totalVideos: number;
  totalMusic: number;
  totalAudio: number;
  totalAudioHd: number;
  totalTokensInput: number;
  totalTokensOutput: number;
  totalEstimatedCost: number;
  topazImageCredits: number;
  topazVideoCredits: number;
  totalModels: number;
  activeModels: number;
  totalBudgets: number;
  draftBudgets: number;
  acceptedBudgets: number;
}

interface Pieces {
  estimatedCost: number;
  imageCount: number;
  videoCount: number;
}

interface Period {
  dailyStats: { date: string; estimatedCost: number }[];
  userBreakdown: (Pieces & { userId: number; userName: string })[];
  projectBreakdown: (Pieces & { projectId: number | null; projectName: string; clientName: string | null })[];
  summary: Pieces & { conversationCount: number };
}

const TOP = 6;
const DAYS = 30;
const count = (n: unknown) => (Number(n) || 0).toLocaleString("es-CL");
const usd = (n: unknown) => `US$${(Number(n) || 0).toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const compact = (n: unknown) => new Intl.NumberFormat("es-CL", { notation: "compact", maximumFractionDigits: 1 }).format(Number(n) || 0);
const pieces = (p: Pieces) => `${count(p.imageCount)} ${p.imageCount === 1 ? "imagen" : "imágenes"}, ${count(p.videoCount)} ${p.videoCount === 1 ? "video" : "videos"}`;

const load = <T,>(url: string): Promise<T | null> =>
  fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
    .catch(() => null);

export default function DashboardPage() {
  const [data, setData] = useState<{ stats: DashboardStats | null; period: Period | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([load<DashboardStats>("/api/dashboard/stats"), load<Period>(`/api/dashboard/analytics?period=${DAYS}`)]).then(
      ([stats, period]) => !cancelled && setData({ stats, period }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return <PageLoading />;
  const { stats, period } = data;

  return (
    <div className="space-y-12">
      <PageHeader title="Resumen" description={`Los últimos ${DAYS} días en Puerto Studio`} />

      {period ? (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            <Figure label="Costo estimado" value={usd(period.summary.estimatedCost)} />
            <Figure label="Imágenes" value={count(period.summary.imageCount)} />
            <Figure label="Videos" value={count(period.summary.videoCount)} />
            <Figure label="Conversaciones con actividad" value={count(period.summary.conversationCount)} />
          </dl>
          <DailyCost days={period.dailyStats} />
          <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
            <Ranking
              title="Proyectos con más gasto"
              rows={period.projectBreakdown.slice(0, TOP).map((p) => ({
                key: String(p.projectId ?? "sin-proyecto"),
                name: p.projectName,
                detail: p.clientName ?? undefined,
                href: p.projectId ? `/dashboard/projects/${p.projectId}` : undefined,
                pieces: pieces(p),
                cost: p.estimatedCost,
              }))}
              more={{ href: "/dashboard/projects", label: "Ver todos los proyectos" }}
            />
            <Ranking
              title="Personas con más gasto"
              rows={period.userBreakdown.slice(0, TOP).map((u) => ({ key: String(u.userId), name: u.userName, pieces: pieces(u), cost: u.estimatedCost }))}
              more={{ href: "/dashboard/analytics", label: "Ver estadísticas" }}
            />
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">No se pudo cargar la actividad reciente. Recarga la página.</p>
      )}

      {stats ? (
        <section>
          <h2 className="font-display mb-4 text-[22px]">Desde el comienzo</h2>
          <div className="grid gap-x-12 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
            <Totals
              rows={[
                ["Costo estimado", usd(stats.totalEstimatedCost)],
                ["Usuarios", count(stats.totalUsers)],
                ["Proyectos", count(stats.totalProjects)],
                ["Conversaciones", count(stats.totalConversations)],
                ["Modelos activos", `${count(stats.activeModels)} de ${count(stats.totalModels)}`],
              ]}
            />
            <Totals
              rows={[
                ["Imágenes", count(stats.totalImages)],
                ["Videos", count(stats.totalVideos)],
                ["Música", count(stats.totalMusic)],
                ["Audio", count(stats.totalAudio)],
                ["Audio Chirp 3 HD", count(stats.totalAudioHd)],
              ]}
            />
            <Totals
              rows={[
                ["Tokens de entrada", compact(stats.totalTokensInput)],
                ["Tokens de salida", compact(stats.totalTokensOutput)],
                ["Créditos Topaz en imágenes", count(stats.topazImageCredits)],
                ["Créditos Topaz en videos", count(stats.topazVideoCredits)],
                ["Cotizaciones", `${count(stats.totalBudgets)} (${count(stats.acceptedBudgets)} aprobadas, ${count(stats.draftBudgets)} en borrador)`],
              ]}
            />
          </div>
        </section>
      ) : (
        <p className="text-muted-foreground">No se pudieron cargar los totales. Recarga la página.</p>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display mt-1 text-[28px] leading-tight tabular-nums sm:text-4xl">{value}</dd>
    </div>
  );
}

function Totals({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label} className="flex min-h-11 items-center justify-between gap-4 border-b py-2 text-sm">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Gasto por día, con los días sin actividad en cero. */
function DailyCost({ days }: { days: Period["dailyStats"] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const bars = useMemo(() => {
    const byDate = new Map(days.map((d) => [String(d.date).slice(0, 10), d.estimatedCost]));
    return Array.from({ length: DAYS }, (_, i) => {
      const day = new Date();
      day.setDate(day.getDate() - (DAYS - 1 - i));
      return { day, cost: byDate.get(day.toLocaleDateString("en-CA")) ?? 0 };
    });
  }, [days]);
  const max = Math.max(...bars.map((b) => b.cost), 0);
  const peak = bars.findIndex((b) => b.cost === max);
  const shown = bars[hovered ?? peak];
  const long = (d: Date) => d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" });
  const short = (d: Date) => d.toLocaleDateString("es-CL", { day: "numeric", month: "short" });

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-display text-[22px]">Gasto por día</h2>
        {max > 0 && (
          <p className="text-sm text-muted-foreground">
            {hovered === null && "Día más alto: "}
            {long(shown.day)}, <span className="font-semibold tabular-nums text-foreground">{usd(shown.cost)}</span>
          </p>
        )}
      </div>
      {max > 0 ? (
        <>
          <div role="img" aria-label={`Gasto por día. El más alto fue el ${long(bars[peak].day)}, con ${usd(max)}.`} className="flex h-44 border-b" onMouseLeave={() => setHovered(null)}>
            {bars.map((b, i) => (
              <div key={i} onMouseEnter={() => setHovered(i)} className="flex h-full flex-1 items-end px-px sm:px-0.5">
                <div
                  className={i === (hovered ?? peak) ? "w-full rounded-t bg-brand" : "w-full rounded-t bg-foreground/25"}
                  style={{ height: b.cost > 0 ? `max(2px, ${(b.cost / max) * 100}%)` : 0 }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[13px] text-muted-foreground">
            <span>{short(bars[0].day)}</span>
            <span>Hoy</span>
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">No hubo gasto en este período.</p>
      )}
    </section>
  );
}

interface RankingRow {
  key: string;
  name: string;
  detail?: string;
  href?: string;
  pieces: string;
  cost: number;
}

function Ranking({ title, rows, more }: { title: string; rows: RankingRow[]; more: { href: string; label: string } }) {
  return (
    <section>
      <h2 className="font-display mb-2 text-[22px]">{title}</h2>
      {rows.length === 0 && <p className="py-4 text-muted-foreground">Sin actividad en este período.</p>}
      <ol>
        {rows.map((row) => (
          <li key={row.key} className="flex min-h-[60px] items-center gap-4 border-b py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">
                {row.href ? (
                  <Link href={row.href} className="hover:underline">
                    {row.name}
                  </Link>
                ) : (
                  row.name
                )}
                {row.detail && <span className="ml-2 font-normal text-muted-foreground">{row.detail}</span>}
              </div>
              <div className="truncate text-[13px] text-muted-foreground">{row.pieces}</div>
            </div>
            <span className="shrink-0 font-semibold tabular-nums">{usd(row.cost)}</span>
          </li>
        ))}
      </ol>
      <Link href={more.href} className="mt-3 inline-flex h-11 items-center text-sm font-semibold text-muted-foreground hover:text-foreground">
        {more.label}
      </Link>
    </section>
  );
}
