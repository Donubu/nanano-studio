// Buscar lo ya generado y ordenarlo (favoritos, etiquetas, colecciones). Las
// rutas de la app para ordenar no revisan el acceso al proyecto: acá siempre
// se parte de resultados que el usuario puede ver (loadResults).

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { accessSql, projectName } from "./access";
import { AppError, type AppClient } from "./app-client";
import type { McpUser } from "./oauth";
import { normalize } from "./resolve";
import type { DateRange } from "./usage";

export const RESULT_KINDS = ["imagen", "video", "audio", "musica"] as const;
export type ResultKind = (typeof RESULT_KINDS)[number];

const FILE_COLUMN: Record<ResultKind, string> = { imagen: "image_url", video: "video_url", audio: "audio_url", musica: "music_url" };
export const UPLOADED = "Archivo subido:";
// Lo que la app agrega al prompt cuando hay referencias: no es del usuario.
export const REFERENCE_NOTE = "[Imágenes de referencia adjuntas";
// Tope por consulta: una búsqueda muy amplia no puede cargar la base.
const HINT = "/*+ MAX_EXECUTION_TIME(12000) */";
const MAX_PROMPTS = 1500;

export interface SearchFilters {
  text?: string;
  projectIds?: number[];
  conversationId?: number;
  userIds?: number[];
  modelIds?: number[];
  kind?: ResultKind;
  favorites?: boolean;
  tag?: string;
  collection?: string;
  range?: DateRange;
  /** Solo resultados con id menor (para seguir la lista). */
  before?: number;
  limit: number;
}

const FILLER = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "lo", "los", "para", "por", "que", "un", "una", "y"]);

/** Palabras que deben estar en el prompt; sin conectores ("la foto de un faro" exige "foto" y "faro"). */
export function searchWords(text: string): string[] {
  const all = text.trim().split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean);
  const words = all.filter((w) => !FILLER.has(normalize(w)));
  return [...new Set((words.length ? words : all).map((w) => w.toLowerCase()))].slice(0, 8);
}

export interface PromptRow { id: number; conversation_id: number }
export interface ResultRow extends PromptRow { prompt_message_id: number | null }

/**
 * Resultados cuyo prompt está en `matched`. El prompt es el que guardó el
 * resultado o, si no lo guardó, el último mensaje del usuario antes de él.
 */
export function resultsOfPrompts(results: ResultRow[], prompts: PromptRow[], matched: ReadonlySet<number>): number[] {
  const byConversation = new Map<number, number[]>();
  for (const p of [...prompts].sort((a, b) => a.id - b.id)) {
    const list = byConversation.get(p.conversation_id);
    if (list) list.push(p.id);
    else byConversation.set(p.conversation_id, [p.id]);
  }
  return results.filter((r) => {
    if (r.prompt_message_id) return matched.has(r.prompt_message_id);
    const list = byConversation.get(r.conversation_id) ?? [];
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < r.id) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && matched.has(list[lo - 1]);
  }).map((r) => r.id);
}

type Clause = { where: string[]; params: (string | number)[] };
const FROM = "FROM messages m JOIN conversations c ON c.id = m.conversation_id AND c.deleted_at IS NULL LEFT JOIN projects p ON p.id = c.project_id";
const marks = (list: unknown[]) => list.map(() => "?").join(", ");
const likeWord = (w: string) => `%${w.replace(/[\\%_]/g, "\\$&")}%`;

function add(c: Clause, sql: string, ...params: (string | number)[]): void {
  c.where.push(sql);
  c.params.push(...params);
}

/** Dónde buscar: vale tanto para prompts como para resultados. */
function placeClause(user: McpUser, f: SearchFilters): Clause {
  const c: Clause = { where: [], params: [] };
  const access = accessSql(user);
  add(c, access.sql, ...access.params);
  if (f.projectIds) add(c, `c.project_id IN (${marks(f.projectIds)})`, ...f.projectIds);
  if (f.conversationId) add(c, "m.conversation_id = ?", f.conversationId);
  if (f.range) add(c, "m.created_at < ? + INTERVAL 1 DAY", `${f.range.to} 00:00:00`);
  return c;
}

function resultClause(user: McpUser, f: SearchFilters): Clause {
  const c = placeClause(user, f);
  const kinds = f.kind ? [f.kind] : RESULT_KINDS;
  add(c, "m.role = 'model' AND m.status = 'completed' AND m.deleted_at IS NULL");
  add(c, `(${kinds.map((k) => `m.${FILE_COLUMN[k]} <> ''`).join(" OR ")})`);
  if (f.range?.from) add(c, "m.created_at >= ?", `${f.range.from} 00:00:00`);
  if (f.userIds) add(c, `COALESCE(m.user_id, c.user_id) IN (${marks(f.userIds)})`, ...f.userIds);
  if (f.modelIds) add(c, `m.model_id IN (${marks(f.modelIds)})`, ...f.modelIds);
  if (f.favorites) add(c, "m.is_favorite = 1");
  if (f.tag) add(c, "EXISTS (SELECT 1 FROM message_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.message_id = m.id AND t.name = ?)", f.tag.trim());
  if (f.collection) add(c, "EXISTS (SELECT 1 FROM collection_items ci JOIN collections co ON co.id = ci.collection_id WHERE ci.message_id = m.id AND co.name LIKE ?)", likeWord(f.collection.trim()));
  if (f.before) add(c, "m.id < ?", f.before);
  return c;
}

async function select<T>(columns: string, c: Clause, tail = ""): Promise<T[]> {
  // query y no execute: la cantidad de "?" cambia en cada búsqueda.
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${HINT} ${columns} ${FROM} WHERE ${c.where.join(" AND ")} ${tail}`, c.params);
  return rows as T[];
}

async function matchingIds(user: McpUser, f: SearchFilters): Promise<{ ids: number[]; partial: boolean }> {
  const words = searchWords(f.text ?? "");
  if (words.length === 0) {
    const rows = await select<{ id: number }>("m.id", resultClause(user, f), `ORDER BY m.id DESC LIMIT ${f.limit + 1}`);
    return { ids: rows.map((r) => r.id), partial: rows.length > f.limit };
  }
  const withWords = (c: Clause) => {
    for (const w of words) add(c, "SUBSTRING_INDEX(m.content, ?, 1) LIKE ?", REFERENCE_NOTE, likeWord(w));
    return c;
  };
  const asked = withWords(placeClause(user, f));
  add(asked, "m.role = 'user'");
  if (f.before) add(asked, "m.id < ?", f.before);
  const uploads = withWords(resultClause(user, f));
  add(uploads, "m.content LIKE ?", `${UPLOADED}%`);
  const [prompts, files] = await Promise.all([
    select<PromptRow>("m.id, m.conversation_id", asked, `ORDER BY m.id DESC LIMIT ${MAX_PROMPTS}`),
    select<{ id: number }>("m.id", uploads, "ORDER BY m.id DESC LIMIT 200"),
  ]);
  let ids = files.map((r) => r.id);
  if (prompts.length) {
    // Los prompts de esas conversaciones se cruzan acá: hacerlo en SQL, con una
    // subconsulta por resultado, tarda minutos con las conversaciones grandes.
    const conversations = [...new Set(prompts.map((p) => p.conversation_id))];
    const oldest = prompts[prompts.length - 1].id;
    const candidates = resultClause(user, f);
    add(candidates, `m.conversation_id IN (${marks(conversations)}) AND m.id > ? AND m.content NOT LIKE ?`, ...conversations, oldest, `${UPLOADED}%`);
    const [results, [all]] = await Promise.all([
      select<ResultRow>("m.id, m.conversation_id, m.prompt_message_id", candidates),
      pool.query<(RowDataPacket & PromptRow)[]>(`SELECT ${HINT} id, conversation_id FROM messages WHERE role = 'user' AND conversation_id IN (${marks(conversations)}) AND id >= ?`, [...conversations, oldest]),
    ]);
    ids = ids.concat(resultsOfPrompts(results, all, new Set(prompts.map((p) => p.id))));
  }
  ids.sort((a, b) => b - a);
  return { ids, partial: ids.length > f.limit || prompts.length === MAX_PROMPTS };
}

export interface ResultDetail extends RowDataPacket {
  id: number; conversation_id: number; conversation_title: string | null; generation_type: string;
  project_id: number | null; project_title: string | null; client_name: string | null;
  image_url: string | null; video_url: string | null; audio_url: string | null; music_url: string | null;
  image_aspect_ratio: string | null; image_size: string | null; video_aspect_ratio: string | null; video_duration: number | null;
  content: string; prompt: string | null; model: string | null; author: string | null; is_favorite: number; created_at: string; tags: string | null;
}

/** Detalle de los resultados que el usuario puede ver, en el orden pedido. */
async function details(user: McpUser, ids: number[]): Promise<ResultDetail[]> {
  if (ids.length === 0) return [];
  const access = accessSql(user);
  const [rows] = await pool.query<ResultDetail[]>(
    `SELECT ${HINT} m.id, m.conversation_id, c.title AS conversation_title, c.generation_type, c.project_id, p.title AS project_title, cl.name AS client_name,
            m.image_url, m.video_url, m.audio_url, m.music_url, m.image_aspect_ratio, m.image_size, m.video_aspect_ratio, m.video_duration, m.content,
            (SELECT q.content FROM messages q WHERE q.id = COALESCE(m.prompt_message_id,
              (SELECT u.id FROM messages u FORCE INDEX (PRIMARY) WHERE u.id < m.id AND u.conversation_id = m.conversation_id AND u.role = 'user' ORDER BY u.id DESC LIMIT 1))) AS prompt,
            mo.display_name AS model, us.name AS author, m.is_favorite, m.created_at,
            (SELECT GROUP_CONCAT(t.name ORDER BY t.name SEPARATOR ', ') FROM message_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.message_id = m.id) AS tags
       ${FROM}
       LEFT JOIN clients cl ON cl.id = p.client_id
       LEFT JOIN models mo ON mo.id = m.model_id
       LEFT JOIN users us ON us.id = COALESCE(m.user_id, c.user_id)
      WHERE m.id IN (${marks(ids)}) AND m.role = 'model' AND m.status = 'completed' AND m.deleted_at IS NULL AND ${access.sql}`,
    [...ids, ...access.params],
  );
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

export async function searchResults(user: McpUser, f: SearchFilters): Promise<{ results: ResultDetail[]; more: boolean }> {
  try {
    const { ids, partial } = await matchingIds(user, f);
    return { results: await details(user, ids.slice(0, f.limit)), more: partial };
  } catch (err) {
    // ER_QUERY_TIMEOUT: pasó el tope de HINT.
    if ((err as { errno?: number }).errno === 3024) throw new AppError("La búsqueda es demasiado amplia. Acótala con un proyecto, un tipo o fechas.");
    throw err;
  }
}

/** Resultados por id, todos visibles para el usuario; si falta alguno, no se toca ninguno. */
export async function loadResults(user: McpUser, ids: number[]): Promise<ResultDetail[]> {
  const unique = [...new Set(ids)];
  const rows = await details(user, unique);
  const missing = unique.filter((id) => !rows.some((r) => r.id === id));
  if (missing.length) throw new AppError(`No existen o no puedes ver estos resultados: ${missing.join(", ")}.`);
  return rows;
}

export function kindOf(r: ResultDetail): ResultKind | null {
  return r.video_url ? "video" : r.image_url ? "imagen" : r.audio_url ? "audio" : r.music_url ? "musica" : null;
}

export function describeResult(r: ResultDetail) {
  const uploaded = r.content.startsWith(UPLOADED);
  const text = (uploaded ? r.content : r.prompt ?? "").split(REFERENCE_NOTE)[0].trim();
  return {
    id: r.id,
    tipo: kindOf(r) ?? "texto",
    prompt: text.length > 400 ? `${text.slice(0, 399)}…` : text,
    ...(uploaded ? { subido: true } : { modelo: r.model ?? undefined }),
    ajustes: (r.video_url ? [r.video_aspect_ratio, r.video_duration && `${r.video_duration}s`] : [r.image_aspect_ratio, r.image_size]).filter(Boolean).join(" · ") || undefined,
    autor: r.author ?? undefined,
    fecha: r.created_at,
    favorito: Boolean(r.is_favorite) || undefined,
    etiquetas: r.tags ?? undefined,
    proyecto: r.project_title ? projectName({ title: r.project_title, client_name: r.client_name }) : undefined,
    conversacion: { id: r.conversation_id, titulo: r.conversation_title },
    url: r.video_url || r.image_url || r.audio_url || r.music_url || undefined,
  };
}

export interface Organize {
  favorite?: boolean;
  addTags?: string[];
  removeTags?: string[];
  addTo?: string;
  removeFrom?: string;
}

interface Tag { id: number; name: string }
interface Collection { id: number; name: string }
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function organizeResults(app: AppClient, results: ResultDetail[], change: Organize): Promise<{ done: string[]; notes: string[] }> {
  const done: string[] = [];
  const notes: string[] = [];
  const groups = (key: "project_id" | "conversation_id") => {
    const map = new Map<number | null, ResultDetail[]>();
    for (const r of results) map.set(r[key], [...(map.get(r[key]) ?? []), r]);
    return map;
  };

  // Lo que no se puede hacer se detecta antes de cambiar nada.
  if ((change.addTags?.length || change.removeTags?.length) && results.some((r) => !r.project_id)) throw new AppError("Las etiquetas son de cada proyecto y alguno de esos resultados no está en uno.");
  if (change.addTo || change.removeFrom) {
    const other = results.find((r) => r.generation_type !== "full");
    if (other) throw new AppError(`Las colecciones solo existen en Estudio y el resultado ${other.id} no es de uno. Puedes usar etiquetas o favoritos.`);
  }

  if (change.favorite !== undefined) {
    // La ruta alterna: solo se llama si hay algo que cambiar.
    const pending = results.filter((r) => Boolean(r.is_favorite) !== change.favorite);
    for (const r of pending) await app.json(`/api/messages/${r.id}/favorite`, { method: "POST" });
    done.push(`${change.favorite ? "marcados como favoritos" : "quitados de favoritos"}: ${pending.length}${pending.length < results.length ? ` (${results.length - pending.length} ya estaban así)` : ""}`);
  }

  if (change.addTags?.length || change.removeTags?.length) {
    for (const [projectId, list] of groups("project_id")) {
      const tags = await app.json<Tag[]>(`/api/projects/${projectId}/tags`);
      for (const name of change.addTags ?? []) {
        let tag = tags.find((t) => sameName(t.name, name));
        if (!tag) {
          tag = await app.json<Tag>(`/api/projects/${projectId}/tags`, { method: "POST", body: { name } });
          tags.push(tag);
          notes.push(`Se creó la etiqueta ${tag.name} en ${list[0].project_title}.`);
        }
        const [has] = await pool.query<(RowDataPacket & { message_id: number })[]>(`SELECT message_id FROM message_tags WHERE tag_id = ? AND message_id IN (${marks(list)})`, [tag.id, ...list.map((r) => r.id)]);
        for (const r of list) if (!has.some((h) => h.message_id === r.id)) await app.json(`/api/messages/${r.id}/tags`, { method: "POST", body: { tag_id: tag.id } });
        done.push(`etiqueta ${tag.name} puesta en ${list.length}`);
      }
      for (const name of change.removeTags ?? []) {
        const tag = tags.find((t) => sameName(t.name, name));
        const tagged = tag ? list.filter((r) => r.tags?.split(", ").some((t) => sameName(t, tag.name))) : [];
        for (const r of tagged) await app.json(`/api/messages/${r.id}/tags?tag_id=${tag!.id}`, { method: "DELETE" });
        if (tagged.length) done.push(`etiqueta ${tag!.name} quitada de ${tagged.length}`);
        else notes.push(`Ninguno tenía la etiqueta "${name}".`);
      }
    }
  }

  if (change.addTo || change.removeFrom) {
    const byConversation = groups("conversation_id");
    if (change.addTo && byConversation.size > 1) notes.push("Las colecciones son de cada conversación: quedó una con ese nombre en cada una.");
    for (const [conversationId, list] of byConversation) {
      const base = `/api/conversations/${conversationId}/collections`;
      const { collections } = await app.json<{ collections: Collection[] }>(base);
      const messageIds = list.map((r) => r.id);
      if (change.addTo) {
        const name = change.addTo.trim();
        const target = collections.find((c) => sameName(c.name, name)) ?? (await app.json<Collection>(base, { method: "POST", body: { name } }));
        await app.json(`${base}/${target.id}/items`, { method: "POST", body: { messageIds } });
        done.push(`${list.length} en la colección "${target.name}" de "${list[0].conversation_title}"`);
      }
      if (change.removeFrom) {
        const source = collections.find((c) => sameName(c.name, change.removeFrom!));
        if (!source) { notes.push(`"${list[0].conversation_title}" no tiene una colección "${change.removeFrom}".`); continue; }
        await app.json(`${base}/${source.id}/items`, { method: "DELETE", body: { messageIds } });
        done.push(`${list.length} fuera de la colección "${source.name}"`);
      }
    }
  }
  return { done, notes };
}
