// Reporte semanal: costo y piezas por cliente, proyecto y persona. Puro, con tests.
// La infraestructura de Google (lo que no es IA) se reparte dentro de cada semana
// según cuánto generó cada uno.

export const PIECES = ["image", "video", "text", "audio", "music"] as const;
export type Piece = (typeof PIECES)[number];
export type PieceCounts = Partial<Record<Piece, number>>;

export interface Week {
  index: number;
  // AAAA-MM-DD: lunes y domingo.
  start: string;
  end: string;
}

/** Lo generado en una semana por una persona en un proyecto, de un tipo. */
export interface UsageRow {
  week: string;
  clientId: number | null;
  client: string | null;
  internal: boolean;
  projectId: number | null;
  project: string | null;
  userId: number | null;
  user: string | null;
  /** Un tipo de pieza, o "failed" / "pending": suman su costo, pero no son piezas. */
  kind: string;
  cost: number;
  count: number;
}

export interface Cell {
  cost: number;
  pieces: PieceCounts;
}

export interface ReportRow {
  id: number;
  name: string;
  detail?: string;
  weeks: Record<string, Cell>;
  total: Cell;
}

export interface WeeklyReport {
  year: number;
  weeks: Week[];
  clients: ReportRow[];
  projects: ReportRow[];
  users: ReportRow[];
  /** Costo medio por pieza del año, con su parte de infraestructura. */
  averages: Record<Piece, { count: number; total: number; average: number }>;
  totals: { generation: number; infra: number; total: number };
  /** Infraestructura de semanas en que nadie generó: no hay a quién repartirla. */
  unassignedInfra: number;
}

const DAY = 86_400_000;
const parse = (date: string) => new Date(`${date}T00:00:00Z`);
const shift = (date: string, days: number) => new Date(parse(date).getTime() + days * DAY).toISOString().slice(0, 10);
const mondayOf = (date: string) => shift(date, -((parse(date).getUTCDay() + 6) % 7));

/** Año al que pertenece la semana de una fecha: el de su jueves (ISO). */
export const weekYear = (date: string) => Number(shift(mondayOf(date), 3).slice(0, 4));

/** Semanas de lunes a domingo de un año, hasta la de hoy. Cada semana es de un solo año. */
export function weeksOf(year: number, today: string): Week[] {
  const weeks: Week[] = [];
  for (let start = mondayOf(`${year}-01-04`); weekYear(start) === year && start <= today; start = shift(start, 7)) {
    weeks.push({ index: weeks.length + 1, start, end: shift(start, 6) });
  }
  return weeks;
}

export function addPieces(into: PieceCounts, from: PieceCounts): PieceCounts {
  for (const p of PIECES) if (from[p]) into[p] = (into[p] ?? 0) + from[p];
  return into;
}

export function sumCells(cells: (Cell | undefined)[]): Cell {
  const sum: Cell = { cost: 0, pieces: {} };
  for (const c of cells) {
    if (!c) continue;
    sum.cost += c.cost;
    addPieces(sum.pieces, c.pieces);
  }
  return sum;
}

const isPiece = (kind: string): kind is Piece => (PIECES as readonly string[]).includes(kind);

export function buildReport(year: number, weeks: Week[], usage: UsageRow[], infraByWeek: ReadonlyMap<string, number>): WeeklyReport {
  const inYear = new Set(weeks.map((w) => w.start));
  const rows = usage.filter((r) => inYear.has(r.week));
  const generated = new Map<string, number>();
  for (const r of rows) generated.set(r.week, (generated.get(r.week) ?? 0) + r.cost);
  const infraShare = (r: UsageRow) => {
    const week = generated.get(r.week) ?? 0;
    return week > 0 ? (r.cost / week) * (infraByWeek.get(r.week) ?? 0) : 0;
  };

  const group = (describe: (r: UsageRow) => { id: number | null; name: string; detail?: string }): ReportRow[] => {
    const groups = new Map<number, ReportRow>();
    for (const r of rows) {
      const { id, name, detail } = describe(r);
      let row = groups.get(id ?? 0);
      if (!row) groups.set(id ?? 0, (row = { id: id ?? 0, name, detail, weeks: {}, total: { cost: 0, pieces: {} } }));
      const cell = (row.weeks[r.week] ??= { cost: 0, pieces: {} });
      const cost = r.cost + infraShare(r);
      const pieces = isPiece(r.kind) ? { [r.kind]: r.count } : {};
      for (const c of [cell, row.total]) {
        c.cost += cost;
        addPieces(c.pieces, pieces);
      }
    }
    return [...groups.values()];
  };

  const averages = Object.fromEntries(PIECES.map((p) => [p, { count: 0, total: 0, average: 0 }])) as WeeklyReport["averages"];
  let generation = 0;
  let infra = 0;
  for (const r of rows) {
    const share = infraShare(r);
    generation += r.cost;
    infra += share;
    if (isPiece(r.kind)) {
      averages[r.kind].count += r.count;
      averages[r.kind].total += r.cost;
    }
  }
  // Acá la infraestructura se reparte sobre el año entero: por semana, un tipo de pieza
  // quedaría caro solo por haberse generado en semanas de poca actividad.
  for (const a of Object.values(averages)) {
    if (generation > 0) a.total *= 1 + infra / generation;
    a.average = a.count ? a.total / a.count : 0;
  }

  return {
    year,
    weeks,
    clients: group((r) => ({ id: r.clientId, name: r.client ?? "Sin cliente", detail: r.internal ? "Interno" : undefined })),
    projects: group((r) => ({ id: r.projectId, name: r.project ?? "Sin proyecto", detail: r.projectId ? r.client ?? "Sin cliente" : undefined })),
    users: group((r) => ({ id: r.userId, name: r.user ?? "Sin persona registrada" })),
    averages,
    totals: { generation, infra, total: generation + infra },
    unassignedInfra: weeks.reduce((sum, w) => ((generated.get(w.start) ?? 0) > 0 ? sum : sum + (infraByWeek.get(w.start) ?? 0)), 0),
  };
}
