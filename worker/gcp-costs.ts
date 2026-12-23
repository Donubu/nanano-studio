import { Queue, Worker } from "bullmq";
import pool from "@/lib/db";
import { isBillingConfigured, syncGcpCostsIfPending } from "@/lib/gcp-billing";
import type { createLogger } from "@/lib/logger";
import { createRedisConnection } from "@/lib/redis";

export const GCP_COSTS_QUEUE_NAME = "gcp-costs";

// Cada hora desde las 7, pero solo trabaja si falta la del día: así un error de Google o
// un deploy a esa hora se recuperan solos en la siguiente.
const SCHEDULE = { pattern: "0 7-23 * * *", tz: "America/Santiago" };

/**
 * Actualización diaria de los costos de Google. Todos los workers la agendan con el mismo
 * id, así que hay una sola tarea y la toma uno. Devuelve cómo cerrarla.
 */
export function startGcpCosts(log: ReturnType<typeof createLogger>): () => Promise<void> {
  if (!isBillingConfigured()) return async () => {};

  const connections = [createRedisConnection(), createRedisConnection()];
  const queue = new Queue(GCP_COSTS_QUEUE_NAME, { connection: connections[0] as never });
  const worker = new Worker(
    GCP_COSTS_QUEUE_NAME,
    async () => {
      const result = await syncGcpCostsIfPending();
      if (!result) return "al día";
      if (!result.success) throw new Error(result.error);
      log.info("gcp_costs_synced", { records: result.records });
      return result.records;
    },
    { connection: connections[1] as never, concurrency: 1, lockDuration: 120_000 },
  );
  worker.on("failed", (_job, err) => log.error("gcp_costs_failed", { errorMessage: err.message }));
  worker.on("error", (err) => log.error("gcp_costs_worker_error", { errorMessage: err.message }));
  queue.on("error", (err) => log.error("gcp_costs_queue_error", { errorMessage: err.message }));

  queue
    .upsertJobScheduler("daily-gcp-costs", SCHEDULE, { name: "sync", opts: { removeOnComplete: 5, removeOnFail: 5 } })
    .catch((err: Error) => log.error("gcp_costs_schedule_failed", { errorMessage: err.message }));

  return async () => {
    await worker.close();
    await queue.close();
    connections.forEach((c) => c.disconnect());
    await pool.end();
  };
}
