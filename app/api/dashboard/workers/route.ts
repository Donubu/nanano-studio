import { NextResponse } from "next/server";
import { Queue, type Job } from "bullmq";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { IMAGEN_QUEUE_NAME, STREAM_QUEUE_NAME } from "@/lib/queue";
import { getRedisConnection, isRedisConfigured } from "@/lib/redis";

// Lo que se lee de un trabajo. Al terminar, el worker borra el resto para liberar memoria.
interface JobInfo {
  modelId?: string;
  conversationId?: string;
  generationType?: string;
  labels?: { user_name?: string; project_name?: string };
  workerName?: string;
}

export interface QueueJob {
  key: string;
  model: string;
  type: string;
  user: string | null;
  project: string | null;
  worker: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  error: string | null;
}

export interface WorkersStatus {
  /** "off": sin configurar; "down": configurado, pero no responde. */
  redis: "ok" | "off" | "down";
  workers: number;
  waiting: number;
  active: QueueJob[];
  finished: QueueJob[];
}

const RECENT = 20;
const TIMEOUT_MS = 4000;

// Las colas se reutilizan entre pedidos para no abrir conexiones de más.
let queues: Queue<JobInfo>[] | null = null;
const getQueues = () => (queues ??= [STREAM_QUEUE_NAME, IMAGEN_QUEUE_NAME].map((name) => new Queue<JobInfo>(name, { connection: getRedisConnection() as never })));

const empty = (redis: WorkersStatus["redis"]): WorkersStatus => ({ redis, workers: 0, waiting: 0, active: [], finished: [] });

function describe(job: Job<JobInfo>, queue: string): QueueJob {
  const { modelId, generationType, labels, workerName } = job.data;
  return {
    key: `${queue}-${job.id}`,
    model: modelId ?? "Sin modelo",
    type: generationType ?? (queue === IMAGEN_QUEUE_NAME ? "image" : "text"),
    user: labels?.user_name || null,
    project: labels?.project_name || null,
    worker: workerName || null,
    startedAt: job.processedOn ?? null,
    finishedAt: job.finishedOn ?? null,
    error: job.failedReason || null,
  };
}

async function readQueues(): Promise<WorkersStatus> {
  const connection = getRedisConnection();
  const [perQueue, clients] = await Promise.all([
    Promise.all(
      getQueues().map(async (queue) => {
        const [counts, active, completed, failed] = await Promise.all([
          queue.getJobCounts("waiting", "delayed", "prioritized"),
          queue.getJobs(["active"]),
          queue.getJobs(["completed"], 0, RECENT - 1),
          queue.getJobs(["failed"], 0, RECENT - 1),
        ]);
        const list = (jobs: Job<JobInfo>[]) => jobs.filter((j) => j?.data).map((j) => describe(j, queue.name));
        return {
          waiting: Object.values(counts).reduce((a, b) => a + b, 0),
          active: list(active),
          // Un trabajo que falló y después terminó bien conserva el error anterior.
          finished: [...list(completed).map((j) => ({ ...j, error: null })), ...list(failed).map((j) => ({ ...j, error: j.error ?? "Error sin detalle" }))],
        };
      }),
    ),
    connection.client("LIST") as Promise<string>,
  ]);

  // Cada proceso espera trabajo con una conexión bloqueada por cola: son dos por worker.
  const names = [STREAM_QUEUE_NAME, IMAGEN_QUEUE_NAME].map((n) => `name=bull:${Buffer.from(n).toString("base64")}`);
  const waiting = clients.split("\n").filter((line) => line.includes("cmd=bzpopmin") && names.some((n) => line.includes(n))).length;

  return {
    redis: "ok",
    workers: Math.ceil(waiting / 2),
    waiting: perQueue.reduce((sum, q) => sum + q.waiting, 0),
    active: perQueue.flatMap((q) => q.active).sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0)),
    finished: perQueue.flatMap((q) => q.finished).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)),
  };
}

/** El catálogo tiene el nombre que ve la gente; el trabajo guarda el id del proveedor. */
async function nameModels(status: WorkersStatus) {
  const jobs = [...status.active, ...status.finished];
  if (!jobs.length) return;
  const [rows] = await pool.query<RowDataPacket[]>("SELECT model_id, display_name AS name FROM models WHERE model_id IN (?)", [[...new Set(jobs.map((j) => j.model))]]);
  const names = new Map(rows.map((r) => [r.model_id, r.name]));
  for (const job of jobs) job.model = names.get(job.model) ?? job.model;
}

// GET - Workers conectados y trabajos de texto e imagen (solo administradores)
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    if (!isRedisConfigured()) return NextResponse.json(empty("off"));

    // Con Redis caído, BullMQ reintenta sin fin: se corta para poder avisar.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), TIMEOUT_MS);
    });
    const status = await Promise.race([
      readQueues().catch((error) => {
        console.error("Error al leer las colas:", error);
        return null;
      }),
      timeout,
    ]);
    clearTimeout(timer);
    if (!status) return NextResponse.json(empty("down"));
    await nameModels(status);
    return NextResponse.json(status);
  } catch (error) {
    console.error("Error al obtener el estado de los workers:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
