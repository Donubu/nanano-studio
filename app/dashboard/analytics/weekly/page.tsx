"use client";

import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { AudioLines, FileDown, ImageIcon, MessageSquareText, Music, Video, type LucideIcon } from "lucide-react";
import { Figure, count, usd } from "@/components/dashboard/activity";
import { load } from "@/components/dashboard/send";
import { EmptyRow, FilterTabs, PageHeader, PageLoading, QuietButton, Section, SortHead, fieldClass } from "@/components/dashboard/ui";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PIECES, sumCells, weekYear, type Cell, type Piece, type PieceCounts, type ReportRow, type Week, type WeeklyReport } from "@/lib/weekly-report";

interface Report extends WeeklyReport {
  spent: number;
  infraUntil: string | null;
}
interface Finance {
  available_balance_usd: number | null;
  usd_clp_rate: number | null;
}

const GROUPS = [
  { id: "clients", label: "Clientes", head: "Cliente" },
  { id: "projects", label: "Proyectos", head: "Proyecto" },
  { id: "users", label: "Personas", head: "Persona" },
] as const;
type GroupId = (typeof GROUPS)[number]["id"];

const PIECE: Record<Piece, { label: string; icon: LucideIcon }> = {
  image: { label: "Imágenes", icon: ImageIcon },
  video: { label: "Videos", icon: Video },
  text: { label: "Textos", icon: MessageSquareText },
  audio: { label: "Voz", icon: AudioLines },
  music: { label: "Música", icon: Music },
};

const THIS_YEAR = weekYear(new Date().toLocaleDateString("en-CA"));
const YEARS = [THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2];
/** Semanas que se muestran al abrir: las últimas. */
const RECENT = 8;

const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
const weekLabel = (w: Week) => `S${w.index}, ${day(w.start)} al ${day(w.end)}`;

function PieceList({ pieces }: { pieces: PieceCounts }) {
  return (
    <span className="mt-0.5 flex justify-end gap-2 text-xs font-normal text-muted-foreground">
      {PIECES.map((p) => {
        const Icon = PIECE[p].icon;
        return pieces[p] ? (
          <span key={p} title={PIECE[p].label} className="inline-flex items-center gap-1">
            <Icon className="h-3 w-3" aria-hidden />
            <span className="sr-only">{PIECE[p].label}</span>
            {count(pieces[p])}
          </span>
        ) : null;
      })}
    </span>
  );
}

type SortKey = "name" | "total" | "range";

function WeeklyTable({ head, rows, weeks, partial, money, showPieces }: {
  head: string;
  rows: ReportRow[];
  weeks: Week[];
  /** Se ven solo algunas semanas: agrega la columna con su suma. */
  partial: boolean;
  money: (usd: number) => string;
  showPieces: boolean;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "total", dir: "desc" });
  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" ? "asc" : "desc" }));
  const { lines, totals, max } = useMemo(() => {
    const list = rows.map((row) => ({ ...row, range: sumCells(weeks.map((w) => row.weeks[w.start])) }));
    list.sort((a, b) => {
      const diff = sort.key === "name" ? a.name.localeCompare(b.name, "es") : a[sort.key].cost - b[sort.key].cost;
      return sort.dir === "asc" ? diff : -diff;
    });
    return {
      lines: list,
      totals: { total: sumCells(list.map((r) => r.total)), range: sumCells(list.map((r) => r.range)), weeks: weeks.map((w) => sumCells(list.map((r) => r.weeks[w.start]))) },
      max: Math.max(0, ...list.flatMap((r) => weeks.map((w) => r.weeks[w.start]?.cost ?? 0))),
    };
  }, [rows, weeks, sort]);

  const amount = (cell: Cell | undefined, strong = false) => (
    <>
      <span className={cn("tabular-nums", strong && "font-semibold", !cell?.cost && "text-muted-foreground")}>{cell?.cost ? money(cell.cost) : "0"}</span>
      {showPieces && cell && <PieceList pieces={cell.pieces} />}
    </>
  );
  const sticky = "sticky left-0 z-10 bg-background";

  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent [&>th:first-child]:sticky [&>th:first-child]:left-0 [&>th:first-child]:z-10 [&>th:first-child]:bg-background">
          <SortHead id="name" sort={sort} onSort={onSort}>{head}</SortHead>
          <SortHead id="total" sort={sort} onSort={onSort} align="right">Total del año</SortHead>
          {partial && <SortHead id="range" sort={sort} onSort={onSort} align="right">Estas semanas</SortHead>}
          {weeks.map((w) => (
            <TableHead key={w.start} title={weekLabel(w)} className="text-right">
              S{w.index}
              <span className="block text-xs font-normal">{day(w.start)}</span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.length === 0 && <EmptyRow colSpan={weeks.length + 3}>Sin actividad en este año.</EmptyRow>}
        {lines.map((row) => (
          <TableRow key={row.id} className="hover:bg-transparent">
            <TableCell className={sticky}>
              <div className="max-w-[140px] truncate font-semibold sm:max-w-[240px]" title={row.name}>{row.name}</div>
              {row.detail && <div className="max-w-[140px] truncate text-[13px] text-muted-foreground sm:max-w-[240px]">{row.detail}</div>}
            </TableCell>
            <TableCell className="text-right">{amount(row.total, true)}</TableCell>
            {partial && <TableCell className="text-right">{amount(row.range, true)}</TableCell>}
            {weeks.map((w) => {
              const cell = row.weeks[w.start];
              // Más gasto, más amarillo: el número siempre está escrito.
              const heat = cell && max > 0 ? Math.round((cell.cost / max) * 35) : 0;
              return (
                <TableCell key={w.start} className="text-right" style={heat ? { backgroundColor: `color-mix(in oklab, var(--brand) ${heat}%, transparent)` } : undefined}>
                  {amount(cell)}
                </TableCell>
              );
            })}
          </TableRow>
        ))}
        {lines.length > 0 && (
          <TableRow className="border-t-2 font-semibold hover:bg-transparent">
            <TableCell className={sticky}>Total</TableCell>
            <TableCell className="text-right">{amount(totals.total, true)}</TableCell>
            {partial && <TableCell className="text-right">{amount(totals.range, true)}</TableCell>}
            {totals.weeks.map((cell, i) => <TableCell key={weeks[i].start} className="text-right">{amount(cell, true)}</TableCell>)}
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}

// El PDF es la impresión de esta página: siempre en claro y sin menús.
const PRINT_CSS = `
@media print {
  @page { size: A4 landscape; margin: 10mm; }
  :root, .dark { --background: #fff; --foreground: #111; --muted-foreground: #555; --border: #ccc; color-scheme: light; }
  body { background: #fff !important; }
  header, aside, nav, [data-no-print] { display: none !important; }
  main { padding: 0 !important; }
  [data-weekly] + [data-weekly] { break-before: page; }
  [data-weekly] [data-slot="table-container"] { overflow: visible !important; }
  [data-weekly] table { font-size: 8px !important; }
  [data-weekly] th, [data-weekly] td { padding: 2px 4px !important; height: auto !important; font-size: 8px !important; }
  [data-weekly] td *, [data-weekly] th * { font-size: inherit !important; }
  [data-weekly] svg { width: 7px !important; height: 7px !important; }
  [data-weekly] * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

export default function WeeklyReportPage() {
  const [year, setYear] = useState(THIS_YEAR);
  const [result, setResult] = useState<{ year: number; report: Report | null } | null>(null);
  const [finance, setFinance] = useState<Finance | null>(null);
  const [currency, setCurrency] = useState<"USD" | "CLP">("USD");
  const [typedRate, setTypedRate] = useState<string | null>(null);
  const [showPieces, setShowPieces] = useState(true);
  const [group, setGroup] = useState<GroupId>("clients");
  // null: las últimas semanas del año elegido.
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [printAll, setPrintAll] = useState(false);

  useEffect(() => {
    load<Finance>("/api/settings/finance").then(setFinance);
  }, []);
  useEffect(() => {
    let cancelled = false;
    load<Report>(`/api/dashboard/analytics/weekly?year=${year}`).then((report) => !cancelled && setResult({ year, report }));
    return () => {
      cancelled = true;
    };
  }, [year]);

  const report = result?.report;
  const updating = result?.year !== year;
  const all = useMemo(() => report?.weeks ?? [], [report]);
  const from = range?.from ?? all[Math.max(0, all.length - RECENT)]?.start ?? "";
  const to = range?.to ?? all[all.length - 1]?.start ?? "";
  const weeks = useMemo(() => all.filter((w) => w.start >= from && w.start <= to), [all, from, to]);
  const partial = weeks.length < all.length;
  // Si una punta cruza a la otra, se mueven juntas.
  const pick = (end: "from" | "to", value: string) =>
    setRange(end === "from" ? { from: value, to: value > to ? value : to } : { from: value < from ? value : from, to: value });

  const rateText = typedRate ?? (finance?.usd_clp_rate ? String(finance.usd_clp_rate) : "");
  const rate = Number(rateText) > 0 ? Number(rateText) : 0;
  const inPesos = currency === "CLP" && rate > 0;
  const money = (n: number) => (inPesos ? `$${count(Math.round(n * rate))}` : n > 0 && n < 0.01 ? `US$${n.toLocaleString("es-CL", { maximumFractionDigits: 4 })}` : usd(n));
  const balance = finance?.available_balance_usd ?? null;

  const print = (everything: boolean) => {
    // El navegador imprime lo que está en pantalla al llamar: las tablas tienen que estar listas.
    flushSync(() => setPrintAll(everything));
    window.addEventListener("afterprint", () => setPrintAll(false), { once: true });
    window.print();
  };

  const weekOptions = (prefix: string) => all.map((w) => <option key={w.start} value={w.start}>{prefix} {weekLabel(w)}</option>);

  return (
    <div className="space-y-10">
      <style>{PRINT_CSS}</style>
      <div data-no-print className="space-y-4">
        <PageHeader title="Semanal por cliente" description="Lo que gastó cada cliente, proyecto y persona, con su parte de la infraestructura">
          <QuietButton asChild><Link href="/dashboard/settings/finance">Ajustes financieros</Link></QuietButton>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <QuietButton disabled={!report || updating}><FileDown aria-hidden /> Descargar PDF</QuietButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-2xl p-2 [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-xl">
              {/* Con el menú ya cerrado, para que no salga en el PDF. */}
              <DropdownMenuItem onSelect={() => setTimeout(() => print(false), 200)}>La tabla de {GROUPS.find((g) => g.id === group)!.label.toLowerCase()}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setTimeout(() => print(true), 200)}>Las tres tablas</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </PageHeader>
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <select aria-label="Año" value={year} onChange={(e) => { setYear(Number(e.target.value)); setRange(null); }} className={cn(fieldClass, "sm:w-28")}>
            {YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
          <FilterTabs label="Moneda" value={currency} onChange={setCurrency} options={[{ id: "USD", label: "Dólares" }, { id: "CLP", label: "Pesos" }]} />
          <select aria-label="Desde la semana" value={from} disabled={!all.length} onChange={(e) => pick("from", e.target.value)} className={cn(fieldClass, "min-w-0 sm:w-64")}>{weekOptions("Desde")}</select>
          <select aria-label="Hasta la semana" value={to} disabled={!all.length} onChange={(e) => pick("to", e.target.value)} className={cn(fieldClass, "min-w-0 sm:w-64")}>{weekOptions("Hasta")}</select>
          {partial ? (
            <QuietButton onClick={() => setRange({ from: all[0].start, to: all[all.length - 1].start })}>Todo el año</QuietButton>
          ) : (
            all.length > RECENT && <QuietButton onClick={() => setRange(null)}>Últimas {RECENT} semanas</QuietButton>
          )}
          <label className="flex h-11 cursor-pointer items-center gap-2.5 px-1 text-sm">
            <Switch checked={showPieces} onCheckedChange={setShowPieces} />
            Mostrar piezas
          </label>
          {currency === "CLP" && (
            <label className="col-span-2 flex items-center gap-2.5 text-sm">
              Pesos por dólar
              <input type="number" min="0" step="0.01" value={rateText} onChange={(e) => setTypedRate(e.target.value)} className={cn(fieldClass, "w-28")} />
              {!rate && <span role="alert" className="text-destructive">Escribe el valor del dólar para ver pesos.</span>}
            </label>
          )}
        </div>
      </div>

      {!result && <PageLoading />}
      {result && !report && !updating && <p className="text-muted-foreground">No se pudo cargar el reporte. Recarga la página.</p>}
      {report && (
        <div aria-busy={updating} className={cn("space-y-12 transition-opacity", updating && "opacity-50")}>
          <div data-no-print>
            {balance === null ? (
              <p className="text-sm text-muted-foreground">
                Para ver cuánto queda, ingresa el saldo en <Link href="/dashboard/settings/finance" className="font-semibold text-foreground underline underline-offset-4">Ajustes financieros</Link>.
              </p>
            ) : (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
                <Figure label={`Gastado en ${report.year}`} value={money(report.totals.total + report.unassignedInfra)} />
                <Figure label="Gastado desde el comienzo" value={money(report.spent)} />
                <Figure label="Saldo cargado" value={money(balance)} />
                <Figure label={balance < report.spent ? "Falta por cubrir" : "Saldo restante"} value={money(Math.abs(balance - report.spent))} />
              </dl>
            )}
          </div>

          <div>
            <div data-no-print className="mb-3">
              <FilterTabs label="Agrupar por" value={group} onChange={setGroup} options={GROUPS.map(({ id, label }) => ({ id, label }))} />
            </div>
            {GROUPS.filter((g) => g.id === group || printAll).map((g) => (
              <section key={g.id} data-weekly aria-label={g.label}>
                <h2 className="mb-3 hidden text-lg font-semibold print:block">
                  {g.label}, {report.year}{weeks.length > 0 && `, ${day(weeks[0].start)} al ${day(weeks[weeks.length - 1].end)}`}
                </h2>
                <WeeklyTable head={g.head} rows={report[g.id]} weeks={weeks} partial={partial} money={money} showPieces={showPieces} />
              </section>
            ))}
            <p className="mt-4 max-w-3xl text-sm text-muted-foreground">
              En el año: {money(report.totals.generation)} en generaciones y {money(report.totals.infra)} de infraestructura de Google, repartida cada semana según lo que generó cada uno.
              {report.unassignedInfra > 0 && ` Otros ${money(report.unassignedInfra)} son de semanas sin generaciones y no se reparten.`}
              {report.infraUntil && ` Hay costos de Google cargados hasta el ${new Date(`${report.infraUntil}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}.`}
            </p>
          </div>

          <div data-no-print>
            <Section title="Costo promedio por pieza" description={`En ${report.year}, con su parte de la infraestructura. Sirve para estimar lo que costará un trabajo.`}>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Promedio</TableHead>
                    <TableHead className="text-right">Piezas</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PIECES.map((p) => {
                    const { count: n, average, total } = report.averages[p];
                    const Icon = PIECE[p].icon;
                    return (
                      <TableRow key={p} className={cn("hover:bg-transparent", !n && "text-muted-foreground")}>
                        <TableCell><span className="flex items-center gap-2.5"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden />{PIECE[p].label}</span></TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{money(average)}</TableCell>
                        <TableCell className="text-right tabular-nums">{count(n)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(total)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}
