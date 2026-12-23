// Uso de la plataforma para las herramientas administrativas del MCP: cuántas
// piezas, cuánto tiempo y cuánto costo, por cliente, proyecto, usuario, modelo,
// tipo o fecha. Una sola consulta agregada; los totales, rankings y desgloses
// se arman acá (puro, con tests) para no recorrer `messages` una vez por cada uno.

import type { RowDataPacket } from "mysql2";
import { getCostMultiplier } from "@/lib/cost-calculator";
import pool from "@/lib/db";
import { AppError } from "./app-client";
import { normalize, searchByName } from "./resolve";

export const PERIODS = ["hoy", "ayer", "ultimos_7_dias", "ultimos_30_dias", "ultimos_90_dias", "este_mes", "mes_anterior", "este_año", "todo"] as const;
export type Period = (typeof PERIODS)[number];
export const KINDS = ["imagen", "video", "audio", "musica", "texto"] as const;
export const DIMENSIONS = ["cliente", "proyecto", "usuario", "modelo", "tipo", "dia", "semana", "mes"] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export const METRICS = ["costo", "piezas", "imagenes", "videos", "audios", "canciones", "textos", "segundos_video", "fallidas"] as const;
export type Metric = (typeof METRICS)[number];

const DATE_DIMENSIONS: ReadonlySet<Dimension> = new Set(["dia", "semana", "mes"]);

export interface DateRange {
  // YYYY-MM-DD, ambos incluidos. null = desde el principio.
  from: string | null;
  to: string;
}

export interface UsageRow {
  project_id: number | null;
  client_id: number | null;
  user_id: number | null;
  model_id: number | null;
  kind: string;
  date: string | null;
  results: number;
  failed: number;
  no_cost: number;
  guessed_model: number;
  video_s: number;
  audio_s: number;
  music_s: number;
  cost: number;
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (date: string, days: number) => iso(new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY));

export function todayInChile(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function checkDate(value: string): string {
  const t = Date.parse(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(t) || iso(new Date(t)) !== value) throw new AppError(`"${value}" no es una fecha válida: usa AAAA-MM-DD.`);
  return value;
}

/** Fechas pedidas, o el período con nombre. `desde`/`hasta` mandan sobre `period`. */
export function resolveRange(input: { period?: Period; from?: string; to?: string }, today: string): DateRange {
  if (input.from || input.to) {
    const from = input.from ? checkDate(input.from) : null;
    const to = input.to ? checkDate(input.to) : today;
    if (from && from > to) throw new AppError("La fecha desde es posterior a hasta.");
    return { from, to };
  }
  const month = today.slice(0, 7);
  switch (input.period ?? "ultimos_30_dias") {
    case "hoy": return { from: today, to: today };
    case "ayer": return { from: shift(today, -1), to: shift(today, -1) };
    case "ultimos_7_dias": return { from: shift(today, -6), to: today };
    case "ultimos_30_dias": return { from: shift(today, -29), to: today };
    case "ultimos_90_dias": return { from: shift(today, -89), to: today };
    case "este_mes": return { from: `${month}-01`, to: today };
    case "mes_anterior": {
      const last = shift(`${month}-01`, -1);
      return { from: `${last.slice(0, 7)}-01`, to: last };
    }
    case "este_año": return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "todo": return { from: null, to: today };
  }
}

/** El tramo de igual duración justo antes; null si el rango no tiene inicio. */
export function previousRange(range: DateRange): DateRange | null {
  if (!range.from) return null;
  const days = Math.round((Date.parse(range.to) - Date.parse(range.from)) / DAY) + 1;
  return { from: shift(range.from, -days), to: shift(range.from, -1) };
}

export function readableTime(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return s % 60 ? `${min} min ${s % 60} s` : `${min} min`;
  return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 60)} h`;
}

type Totals = Record<Metric, number> & { segundos_audio: number; segundos_musica: number; sin_costo: number; modelo_estimado: number };

function emptyTotals(): Totals {
  return {
    costo: 0, piezas: 0, imagenes: 0, videos: 0, audios: 0, canciones: 0, textos: 0, segundos_video: 0, fallidas: 0,
    segundos_audio: 0, segundos_musica: 0, sin_costo: 0, modelo_estimado: 0,
  };
}

const KIND_FIELD: Record<string, "imagenes" | "videos" | "audios" | "canciones"> = { imagen: "imagenes", video: "videos", audio: "audios", musica: "canciones" };

function add(t: Totals, r: UsageRow): void {
  const field = KIND_FIELD[r.kind];
  if (field) {
    t[field] += r.results;
    t.piezas += r.results;
  } else if (r.kind === "texto") t.textos += r.results;
  t.fallidas += r.failed;
  t.costo += r.cost;
  t.segundos_video += r.video_s;
  t.segundos_audio += r.audio_s;
  t.segundos_musica += r.music_s;
  t.sin_costo += r.no_cost;
  t.modelo_estimado += r.guessed_model;
}

export function totalsOf(rows: UsageRow[]): Totals {
  const t = emptyTotals();
  for (const r of rows) add(t, r);
  return t;
}

const usd = (n: number) => Math.round(n * 100) / 100;

/** Solo lo que no es cero, con los tiempos legibles. */
export function describeTotals(t: Totals): Record<string, number | string> {
  const out: Record<string, number | string> = { piezas: t.piezas, costo_usd: usd(t.costo) };
  if (t.imagenes) out.imagenes = t.imagenes;
  if (t.videos) {
    out.videos = t.videos;
    out.segundos_video = t.segundos_video;
    out.tiempo_video = readableTime(t.segundos_video);
  }
  if (t.audios) {
    out.audios = t.audios;
    out.tiempo_audio = readableTime(t.segundos_audio);
  }
  if (t.canciones) {
    out.canciones = t.canciones;
    out.tiempo_musica = readableTime(t.segundos_musica);
  }
  if (t.textos) out.respuestas_de_texto = t.textos;
  if (t.fallidas) out.intentos_fallidos = t.fallidas;
  return out;
}

export interface UsageNames {
  cliente: Map<number, string>;
  proyecto: Map<number, string>;
  usuario: Map<number, string>;
  modelo: Map<number, string>;
}

function keyOf(r: UsageRow, dim: Dimension): string {
  switch (dim) {
    case "cliente": return String(r.client_id ?? "");
    case "proyecto": return String(r.project_id ?? "");
    case "usuario": return String(r.user_id ?? "");
    case "modelo": return String(r.model_id ?? "");
    case "tipo": return r.kind;
    default: return r.date ?? "";
  }
}

function labelOf(key: string, dim: Dimension, names: UsageNames): string {
  if (dim === "cliente" || dim === "proyecto" || dim === "usuario" || dim === "modelo") {
    if (!key) return `Sin ${dim}`;
    return names[dim].get(Number(key)) ?? `${dim} ${key} (eliminado)`;
  }
  return key;
}

export interface BreakdownOptions {
  by: Dimension[];
  // Sin métrica, las fechas van en orden y lo demás por costo.
  sort?: Metric;
  limit: number;
}

/** Ranking o serie por una o dos dimensiones, con su parte del total. */
export function breakdown(rows: UsageRow[], names: UsageNames, { by, sort, limit }: BreakdownOptions) {
  const groups = new Map<string, { keys: string[]; totals: Totals }>();
  for (const r of rows) {
    const keys = by.map((d) => keyOf(r, d));
    const id = keys.join("|");
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { keys, totals: emptyTotals() }));
    add(g.totals, r);
  }
  const all = totalsOf(rows);
  const metric = sort ?? "costo";
  const list = [...groups.values()];
  const byMetric = (a: (typeof list)[number], b: (typeof list)[number]) => b.totals[metric] - a.totals[metric] || b.totals.piezas - a.totals.piezas;
  const dateAt = by.findIndex((d) => DATE_DIMENSIONS.has(d));
  let shown: typeof list;
  if (!sort && dateAt >= 0) {
    // Serie en el tiempo: si no cabe entera, se queda con lo más reciente, y
    // dentro de cada fecha con lo de mayor costo.
    const recent = [...list].sort((a, b) => b.keys[dateAt].localeCompare(a.keys[dateAt]) || byMetric(a, b)).slice(0, limit);
    shown = recent.sort((a, b) => a.keys[dateAt].localeCompare(b.keys[dateAt]) || byMetric(a, b));
  } else {
    shown = list.sort(byMetric).slice(0, limit);
  }
  const visible = new Set(shown);
  const rest = emptyTotals();
  for (const g of list) {
    if (visible.has(g)) continue;
    for (const k of Object.keys(rest) as (keyof Totals)[]) rest[k] += g.totals[k];
  }
  const share = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
  return {
    total_grupos: list.length,
    grupos: shown.map(({ keys, totals }) => ({
      ...Object.fromEntries(by.map((d, i) => [d, labelOf(keys[i], d, names)])),
      ...describeTotals(totals),
      porcentaje_costo: share(totals.costo, all.costo),
      porcentaje_piezas: share(totals.piezas, all.piezas),
    })),
    ...(list.length > shown.length ? { resto: { grupos: list.length - shown.length, ...describeTotals(rest) } } : {}),
  };
}

/** Qué tener en cuenta al leer estos números. */
export function usageNotes(rows: UsageRow[], usesModel: boolean): string[] {
  const t = totalsOf(rows);
  const notes: string[] = [];
  if (t.sin_costo) notes.push(`${t.sin_costo} piezas no tienen costo registrado: el costo real es algo mayor.`);
  if (usesModel && t.modelo_estimado) notes.push(`${t.modelo_estimado} resultados no guardaron su modelo; se cuentan con el modelo de su conversación, que puede no ser el que se usó.`);
  return notes;
}

// --- Consulta ---

export type FilterValue = string | number | (string | number)[];

export interface UsageFilters {
  client?: FilterValue;
  project?: FilterValue;
  user?: FilterValue;
  model?: FilterValue;
  kinds?: (typeof KINDS)[number][];
}

interface Named { id: number; names: string[]; label: string }

export interface UsageDirectory {
  cliente: Named[];
  proyecto: Named[];
  usuario: Named[];
  modelo: Named[];
}

export async function loadDirectory(): Promise<UsageDirectory> {
  type R = RowDataPacket & { id: number; a: string | null; b: string | null };
  // Todo, también lo oculto, retirado o borrado: sigue teniendo generaciones.
  const [[clients], [projects], [users], [models]] = await Promise.all([
    pool.execute<R[]>("SELECT id, name AS a, NULL AS b FROM clients"),
    pool.execute<R[]>("SELECT p.id, p.title AS a, c.name AS b FROM projects p LEFT JOIN clients c ON c.id = p.client_id"),
    pool.execute<R[]>("SELECT id, name AS a, email AS b FROM users"),
    pool.execute<R[]>("SELECT id, display_name AS a, model_id AS b FROM models"),
  ]);
  return {
    cliente: clients.map((r) => ({ id: r.id, names: [r.a ?? ""], label: r.a ?? `Cliente ${r.id}` })),
    proyecto: projects.map((r) => ({ id: r.id, names: [r.a ?? "", `${r.b ?? ""} ${r.a ?? ""}`], label: r.b ? `${r.b} › ${r.a}` : r.a ?? `Proyecto ${r.id}` })),
    usuario: users.map((r) => ({ id: r.id, names: [r.a ?? "", r.b ?? ""], label: r.a || r.b || `Usuario ${r.id}` })),
    modelo: models.map((r) => ({ id: r.id, names: [r.a ?? "", r.b ?? ""], label: r.a ?? `Modelo ${r.id}` })),
  };
}

export function namesOf(dir: UsageDirectory): UsageNames {
  const map = (list: Named[]) => {
    const repeated = new Set(list.map((x) => x.label).filter((l, i, all) => all.indexOf(l) !== i));
    return new Map(list.map((x) => [x.id, repeated.has(x.label) ? `${x.label} (id ${x.id})` : x.label]));
  };
  return { cliente: map(dir.cliente), proyecto: map(dir.proyecto), usuario: map(dir.usuario), modelo: map(dir.modelo) };
}

/** Todo lo que calza con lo pedido ("veo" suma todas sus versiones); si uno se llama exactamente así, solo ese. */
export function matchFilter(list: Named[], query: string | number, what: keyof UsageDirectory): Named[] {
  const raw = String(query).trim();
  const byId = /^\d+$/.test(raw) ? list.filter((x) => x.id === Number(raw)) : [];
  const loose = byId.length ? byId : raw ? searchByName(list, raw, (x) => x.names) : [];
  // Palabras completas antes que comienzos: "martin" es Martin, no también Martínez.
  const words = normalize(raw).split(" ");
  const whole = loose.filter((x) => { const own = normalize(x.names.join(" ")).split(" "); return words.every((w) => own.includes(w)); });
  const found = whole.length ? whole : loose;
  if (found.length === 0) throw new AppError(`Ningún ${what} calza con "${raw}". ${list.length <= 40 ? `Opciones: ${list.map((x) => x.label).join(", ")}.` : "Prueba con menos palabras."}`);
  return found;
}

const HAS = (col: string) => `(m.${col} IS NOT NULL AND m.${col} <> '')`;
const HAS_FILE = `(${["image_url", "video_url", "audio_url", "music_url"].map(HAS).join(" OR ")})`;
const KIND_SQL = `CASE
  WHEN ${HAS("music_url")} THEN 'musica' WHEN ${HAS("video_url")} THEN 'video' WHEN ${HAS("image_url")} THEN 'imagen' WHEN ${HAS("audio_url")} THEN 'audio'
  WHEN m.content_type = 'image' THEN 'imagen' WHEN m.content_type = 'video' THEN 'video' WHEN m.content_type = 'audio' THEN 'audio' WHEN m.content_type = 'music' THEN 'musica'
  WHEN m.content_type = 'error' THEN 'sin tipo (falló)' ELSE 'texto' END`;
// Falló: terminó en error o debía traer un archivo y no lo trae.
const FAILED_SQL = `(NOT ${HAS_FILE} AND (m.status = 'error' OR m.content_type NOT IN ('text', 'mixed')))`;
const DATE_SQL: Partial<Record<Dimension, string>> = {
  dia: "DATE_FORMAT(m.created_at, '%Y-%m-%d')",
  semana: "DATE_FORMAT(DATE_SUB(DATE(m.created_at), INTERVAL WEEKDAY(m.created_at) DAY), '%Y-%m-%d')",
  mes: "DATE_FORMAT(m.created_at, '%Y-%m')",
};

export interface UsageScope {
  ids: Partial<Record<keyof UsageDirectory, number[]>>;
  kinds?: string[];
}

export function resolveScope(dir: UsageDirectory, f: UsageFilters): { scope: UsageScope; applied: Record<string, string[]>; notes: string[] } {
  const scope: UsageScope = { ids: {} };
  const notes: string[] = [];
  const applied: Record<string, string[]> = {};
  const asked = { cliente: f.client, proyecto: f.project, usuario: f.user, modelo: f.model };
  for (const what of ["cliente", "proyecto", "usuario", "modelo"] as const) {
    const query = asked[what];
    if (query === undefined || query === "") continue;
    const queries = Array.isArray(query) ? query : [query];
    if (queries.length === 0) continue;
    const found = [...new Set(queries.flatMap((q) => matchFilter(dir[what], q, what)))];
    const others = [...new Set(queries.flatMap((q) => similarTo(dir[what], q, found)))];
    if (others.length) notes.push(`Solo se cuenta ${what} ${found.map((x) => x.label).join(", ")}. Hay otros con nombre parecido: ${[...new Set(others.map((x) => x.label))].join(", ")}; para sumarlos, pásalos todos en una lista.`);
    scope.ids[what] = found.map((x) => x.id);
    applied[what] = [...new Set(found.map((x) => x.label))];
  }
  if (f.kinds?.length) {
    scope.kinds = f.kinds;
    applied.tipo = f.kinds;
  }
  return { scope, applied, notes };
}

/** Otros que empiezan igual que lo pedido: "nano banana" es un modelo, pero también el comienzo de otros. */
export function similarTo(list: Named[], query: string | number, found: Named[]): Named[] {
  const q = normalize(String(query));
  if (!q || /^\d+$/.test(q)) return [];
  return list.filter((x) => !found.includes(x) && normalize(x.label).startsWith(`${q} `));
}

export async function queryUsage(range: DateRange, scope: UsageScope, dateBy?: Dimension): Promise<UsageRow[]> {
  const params: (string | number)[] = [];
  // content_type y status completos a propósito: así usa idx_messages_credit_count.
  const where = [
    "m.role = 'model'",
    "m.content_type IN ('text', 'image', 'video', 'audio', 'music', 'mixed', 'error')",
    "m.status IN ('completed', 'error')",
    // Los archivos que sube el equipo también son mensajes del modelo, pero nadie los generó.
    "m.content NOT LIKE 'Archivo subido:%'",
  ];
  if (range.from) {
    where.push("m.created_at >= ?");
    params.push(`${range.from} 00:00:00`);
  }
  where.push("m.created_at < ?");
  params.push(`${shift(range.to, 1)} 00:00:00`);
  const columns = { cliente: "p.client_id", proyecto: "c.project_id", usuario: "COALESCE(m.user_id, c.user_id)", modelo: "COALESCE(m.model_id, c.model_id)" };
  for (const [what, ids] of Object.entries(scope.ids) as [keyof typeof columns, number[]][]) {
    where.push(`${columns[what]} IN (${ids.map(() => "?").join(", ")})`);
    params.push(...ids);
  }
  if (scope.kinds) {
    where.push(`${KIND_SQL} IN (${scope.kinds.map(() => "?").join(", ")})`);
    params.push(...scope.kinds);
  }
  const date = (dateBy && DATE_SQL[dateBy]) ?? "NULL";
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT c.project_id, p.client_id, ${columns.usuario} AS user_id, ${columns.modelo} AS model_id, ${KIND_SQL} AS kind, ${date} AS date,
            SUM(NOT ${FAILED_SQL}) AS results,
            SUM(${FAILED_SQL}) AS failed,
            SUM(${HAS_FILE} AND COALESCE(m.estimated_cost, 0) = 0) AS no_cost,
            SUM(NOT ${FAILED_SQL} AND m.model_id IS NULL) AS guessed_model,
            SUM(IF(${HAS("video_url")}, COALESCE(m.video_duration, 0), 0)) AS video_s,
            SUM(IF(${HAS("audio_url")}, COALESCE(m.audio_duration, 0), 0)) AS audio_s,
            SUM(IF(${HAS("music_url")}, COALESCE(m.music_duration, 0), 0)) AS music_s,
            SUM(COALESCE(m.estimated_cost, 0)) AS cost
       FROM messages m
       JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN projects p ON p.id = c.project_id
      WHERE ${where.join(" AND ")}
      GROUP BY 1, 2, 3, 4, 5, 6`,
    params,
  );
  const multiplier = getCostMultiplier();
  return rows.map((r) => ({
    project_id: r.project_id, client_id: r.client_id, user_id: r.user_id, model_id: r.model_id, kind: r.kind, date: r.date,
    results: Number(r.results), failed: Number(r.failed), no_cost: Number(r.no_cost), guessed_model: Number(r.guessed_model),
    video_s: Number(r.video_s), audio_s: Number(r.audio_s), music_s: Number(r.music_s), cost: Number(r.cost) * multiplier,
  }));
}

/** % de cambio; null si antes no había nada con qué comparar. */
export function change(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null;
}
