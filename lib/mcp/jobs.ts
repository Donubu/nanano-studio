// Generaciones pedidas por MCP. Un video tarda minutos y Claude corta una
// llamada a los 4: la herramienta parte el trabajo, espera un rato y, si no
// alcanza, devuelve su id para consultarlo con ver_trabajo. El trabajo sigue en
// el proceso web; su estado queda en mcp_jobs.

import { randomBytes } from "crypto";
import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { AppError } from "./app-client";
import type { McpUser } from "./oauth";

export type JobKind = "text" | "image" | "video" | "audio" | "music" | "canvas" | "topaz";

export interface JobItem {
  label: string;
  status: "pending" | "running" | "completed" | "error";
  model?: string;
  /** Formato con que se pidió, ej. "9:16 · 2K". */
  settings?: string;
  node_id?: string;
  message_id?: number;
  url?: string;
  text?: string;
  cost_usd?: number;
  error?: string;
}

export interface Job {
  id: string;
  user_id: number;
  conversation_id: number;
  kind: JobKind;
  status: "running" | "completed" | "error";
  items: JobItem[];
}

const HEARTBEAT_MS = 20_000;
// Sin latido por este rato, el proceso que lo corría se reinició (deploy).
const STALE_S = 90;
const MAX_RUNNING_PER_USER = 6;

// En globalThis: Next puede cargar este módulo más de una vez en el proceso.
const g = globalThis as unknown as { __mcpJobs?: Map<string, Promise<void>> };
const running = (g.__mcpJobs ??= new Map());

/** Corre `worker` sobre los índices con un máximo de tareas a la vez. */
export async function runPool(count: number, concurrency: number, worker: (index: number) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, count) }, async () => {
      while (next < count) await worker(next++);
    }),
  );
}

export async function startJob(params: {
  user: McpUser;
  conversationId: number;
  kind: JobKind;
  items: Omit<JobItem, "status">[];
  concurrency: number;
  run: (index: number, item: JobItem) => Promise<Partial<JobItem>>;
}): Promise<string> {
  const { user, conversationId, kind, concurrency, run } = params;
  const items = params.items.map((it): JobItem => ({ ...it, status: "pending" }));
  const id = await insertJob(user, conversationId, kind, items);
  track(id, items, async (save) => {
    await runPool(items.length, concurrency, async (i) => {
      items[i].status = "running";
      try {
        Object.assign(items[i], await run(i, items[i]), { status: "completed" });
      } catch (err) {
        Object.assign(items[i], { status: "error", error: err instanceof Error ? err.message : "Error desconocido" });
      }
      await save();
    });
  });
  return id;
}

/** Trabajo que maneja sus propios ítems (el canvas, donde el orden lo da el grafo). */
export async function startManagedJob(params: {
  user: McpUser;
  conversationId: number;
  kind: JobKind;
  items: JobItem[];
  run: (save: () => Promise<void>) => Promise<void>;
}): Promise<string> {
  const id = await insertJob(params.user, params.conversationId, params.kind, params.items);
  track(id, params.items, params.run);
  return id;
}

async function insertJob(user: McpUser, conversationId: number, kind: JobKind, items: JobItem[]): Promise<string> {
  const [rows] = await pool.execute<(RowDataPacket & { n: number })[]>(
    `SELECT COUNT(*) AS n FROM mcp_jobs WHERE user_id = ? AND status = 'running' AND heartbeat_at > NOW() - INTERVAL ${STALE_S} SECOND`,
    [user.id],
  );
  if (rows[0].n >= MAX_RUNNING_PER_USER) {
    throw new AppError(`Ya tienes ${rows[0].n} trabajos generando. Espera a que termine alguno (ver_trabajo).`);
  }
  const id = randomBytes(8).toString("hex");
  await pool.execute("INSERT INTO mcp_jobs (id, user_id, conversation_id, kind, items) VALUES (?, ?, ?, ?, ?)", [
    id, user.id, conversationId, kind, JSON.stringify(items),
  ]);
  return id;
}

function track(id: string, items: JobItem[], run: (save: () => Promise<void>) => Promise<void>): void {
  const save = async () => {
    await pool
      .execute("UPDATE mcp_jobs SET items = ?, heartbeat_at = NOW() WHERE id = ?", [JSON.stringify(items), id])
      .catch((err) => console.error(`[MCP] No se pudo guardar el avance del trabajo ${id}:`, err));
  };
  const heartbeat = setInterval(() => void save(), HEARTBEAT_MS);
  const task = (async () => {
    try {
      await run(save);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error desconocido";
      console.error(`[MCP] Trabajo ${id} falló:`, err);
      for (const it of items) if (it.status !== "completed" && it.status !== "error") Object.assign(it, { status: "error", error: message });
    } finally {
      clearInterval(heartbeat);
      const status = items.some((it) => it.status === "error") ? "error" : "completed";
      await pool
        .execute("UPDATE mcp_jobs SET items = ?, status = ?, heartbeat_at = NOW(), finished_at = NOW() WHERE id = ?", [JSON.stringify(items), status, id])
        .catch((err) => console.error(`[MCP] No se pudo cerrar el trabajo ${id}:`, err));
      running.delete(id);
    }
  })();
  running.set(id, task);
}

interface JobRow extends RowDataPacket, Omit<Job, "items"> {
  items: JobItem[] | string;
  vivo: number;
}

async function loadJob(user: McpUser, id: string): Promise<Job> {
  const [rows] = await pool.execute<JobRow[]>(
    `SELECT id, user_id, conversation_id, kind, status, items, heartbeat_at > NOW() - INTERVAL ${STALE_S} SECOND AS vivo
       FROM mcp_jobs WHERE id = ? AND user_id = ?`,
    [id, user.id],
  );
  const row = rows[0];
  if (!row) throw new AppError(`No existe el trabajo ${id}.`);
  const items = typeof row.items === "string" ? (JSON.parse(row.items) as JobItem[]) : row.items;
  if (row.status === "running" && !row.vivo) {
    for (const it of items) {
      if (it.status === "pending" || it.status === "running") {
        Object.assign(it, { status: "error", error: "Se interrumpió porque Puerto Studio se reinició. Revisa la conversación antes de repetirlo: puede haber alcanzado a generarse." });
      }
    }
    row.status = "error";
    await pool.execute("UPDATE mcp_jobs SET status = 'error', items = ?, finished_at = NOW() WHERE id = ? AND status = 'running'", [JSON.stringify(items), id]);
  }
  return { id: row.id, user_id: row.user_id, conversation_id: row.conversation_id, kind: row.kind, status: row.status, items };
}

/** Estado del trabajo, esperando hasta `seconds` a que termine. */
export async function waitForJob(user: McpUser, id: string, seconds: number): Promise<Job> {
  const job = await loadJob(user, id);
  const task = running.get(id);
  if (job.status !== "running" || !task || seconds <= 0) return job;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([task, new Promise<void>((resolve) => { timer = setTimeout(resolve, seconds * 1000); })]);
  clearTimeout(timer);
  return loadJob(user, id);
}

export async function canvasIsRunning(conversationId: number): Promise<boolean> {
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id FROM mcp_jobs WHERE conversation_id = ? AND kind = 'canvas' AND status = 'running'
        AND heartbeat_at > NOW() - INTERVAL ${STALE_S} SECOND LIMIT 1`,
    [conversationId],
  );
  return rows.length > 0;
}
