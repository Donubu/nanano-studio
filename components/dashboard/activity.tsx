"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

// Actividad y gasto: lo comparten el Resumen, Estadísticas y la ficha de un proyecto.

export interface Pieces {
  estimatedCost: number;
  imageCount: number;
  videoCount: number;
}

export interface Period {
  dailyStats: { date: string; estimatedCost: number }[];
  userBreakdown: (Pieces & { userId: number; userName: string })[];
  projectBreakdown: (Pieces & { projectId: number | null; projectName: string; clientName: string | null })[];
  summary: Pieces & { conversationCount: number };
}

export const TOP = 6;
export const DAYS = 30;
export const count = (n: unknown) => (Number(n) || 0).toLocaleString("es-CL");
export const usd = (n: unknown) => `US$${(Number(n) || 0).toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const compact = (n: unknown) => new Intl.NumberFormat("es-CL", { notation: "compact", maximumFractionDigits: 1 }).format(Number(n) || 0);
export const pieces = (p: Pieces) => `${count(p.imageCount)} ${p.imageCount === 1 ? "imagen" : "imágenes"}, ${count(p.videoCount)} ${p.videoCount === 1 ? "video" : "videos"}`;

export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display mt-1 text-xl leading-tight tabular-nums sm:text-[28px] 2xl:text-4xl">{value}</dd>
    </div>
  );
}

export function Totals({ rows }: { rows: [string, ReactNode][] }) {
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

export interface DayRange {
  // AAAA-MM-DD, ambos incluidos.
  from: string;
  to: string;
}

// Con más días las barras no se distinguen: se suman por mes.
const MAX_DAILY_BARS = 120;
const localDate = (d: Date) => d.toLocaleDateString("en-CA");
const parseDate = (date: string) => new Date(`${date}T12:00:00`);

/** Un valor por día, con los días sin actividad en cero. Los períodos largos van por mes. */
export function TimeChart({ days, range, title, format, empty }: {
  days: { date: string; value: number }[];
  range: DayRange;
  title: string;
  format: (value: number) => string;
  empty: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const { bars, monthly } = useMemo(() => {
    const byDate = new Map(days.map((d) => [String(d.date).slice(0, 10), d.value]));
    const list: { day: Date; value: number }[] = [];
    for (const day = parseDate(range.from); localDate(day) <= range.to; day.setDate(day.getDate() + 1)) {
      list.push({ day: new Date(day), value: byDate.get(localDate(day)) ?? 0 });
    }
    if (list.length <= MAX_DAILY_BARS) return { bars: list, monthly: false };
    const months = new Map<string, { day: Date; value: number }>();
    for (const { day, value } of list) {
      const key = localDate(day).slice(0, 7);
      const month = months.get(key);
      if (month) month.value += value;
      else months.set(key, { day, value });
    }
    return { bars: [...months.values()], monthly: true };
  }, [days, range.from, range.to]);
  const max = Math.max(...bars.map((b) => b.value), 0);
  const peak = bars.findIndex((b) => b.value === max);
  // Al cambiar de período puede quedar marcada una barra que ya no existe.
  const active = hovered !== null && hovered < bars.length ? hovered : null;
  const shown = bars[active ?? peak];
  const long = (d: Date) => d.toLocaleDateString("es-CL", monthly ? { month: "long", year: "numeric" } : { weekday: "long", day: "numeric", month: "long" });
  const short = (d: Date) => d.toLocaleDateString("es-CL", monthly ? { month: "short", year: "numeric" } : { day: "numeric", month: "short" });

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-display text-[22px]">{title}</h2>
        {max > 0 && (
          <p className="text-sm text-muted-foreground">
            {active === null && (monthly ? "Mes más alto: " : "Día más alto: ")}
            {long(shown.day)}, <span className="font-semibold tabular-nums text-foreground">{format(shown.value)}</span>
          </p>
        )}
      </div>
      {max > 0 ? (
        <>
          <div role="img" aria-label={`${title}. Lo más alto fue ${long(bars[peak].day)}, con ${format(max)}.`} className="flex h-44 border-b" onMouseLeave={() => setHovered(null)}>
            {bars.map((b, i) => (
              <div key={i} onMouseEnter={() => setHovered(i)} className={cn("flex h-full min-w-0 flex-1 items-end", bars.length > 45 ? "px-px" : "px-px sm:px-0.5")}>
                <div
                  className={cn("mx-auto w-full max-w-16 rounded-t", i === (active ?? peak) ? "bg-brand" : "bg-foreground/25")}
                  style={{ height: b.value > 0 ? `max(2px, ${(b.value / max) * 100}%)` : 0 }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[13px] text-muted-foreground">
            <span>{short(bars[0].day)}</span>
            <span>{!monthly && range.to === localDate(new Date()) ? "Hoy" : short(bars[bars.length - 1].day)}</span>
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}

/** Gasto por día de los últimos `DAYS` días. */
export function DailyCost({ days, title = "Gasto por día" }: { days: Period["dailyStats"]; title?: string }) {
  const from = new Date();
  from.setDate(from.getDate() - (DAYS - 1));
  return (
    <TimeChart
      title={title}
      days={days.map((d) => ({ date: d.date, value: d.estimatedCost }))}
      range={{ from: localDate(from), to: localDate(new Date()) }}
      format={usd}
      empty="No hubo gasto en este período."
    />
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

export function Ranking({ title, rows, more }: { title: string; rows: RankingRow[]; more?: { href: string; label: string } }) {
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
      {more && (
        <Link href={more.href} className="mt-3 inline-flex h-11 items-center text-sm font-semibold text-muted-foreground hover:text-foreground">
          {more.label}
        </Link>
      )}
    </section>
  );
}
