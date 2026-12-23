/**
 * Costos de Google Cloud: se copian desde el export de facturación en BigQuery a
 * `gcp_daily_costs` (una fila por día y producto).
 */

import { BigQuery } from "@google-cloud/bigquery";
import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import type { DateRange } from "@/lib/mcp/usage";

const PROJECT = process.env.GCP_BILLING_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;

// Se trae siempre más de un año: la consulta pesa pocos MB y así cada sincronización
// llena los días que faltaban y corrige los que Google ajustó después.
const SYNC_DAYS = 400;
const INSERT_ROWS = 500;

interface BillingRow {
  cost_date: { value: string };
  service_id: string;
  service_description: string;
  sku_id: string | null;
  sku_description: string | null;
  project_id: string | null;
  location: string | null;
  cost: number;
  credits: number | null;
  net_cost: number;
  usage_amount: number | null;
  usage_unit: string | null;
  currency: string | null;
}

export function isBillingConfigured(): boolean {
  return Boolean(process.env.GCP_BILLING_ACCOUNT_ID && process.env.GCP_BILLING_DATASET && PROJECT);
}

export type SyncResult = { success: true; records: number } | { success: false; error: string };

export async function syncGcpCosts(days = SYNC_DAYS): Promise<SyncResult> {
  const startedAt = new Date();
  try {
    if (!isBillingConfigured()) throw new Error("Falta configurar GCP_BILLING_ACCOUNT_ID, GCP_BILLING_DATASET o GCP_BILLING_PROJECT");
    const account = process.env.GCP_BILLING_ACCOUNT_ID!.replace(/-/g, "_");
    const bigquery = new BigQuery({ projectId: PROJECT, keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS });
    // Una fila por día, servicio y producto: la misma clave única de la tabla. Con
    // proyecto o región en el GROUP BY, una región pisaría el costo de la otra.
    const [rows] = await bigquery.query({
      query: `
        SELECT DATE(usage_start_time, "America/Santiago") AS cost_date,
               service.id AS service_id, ANY_VALUE(service.description) AS service_description,
               IFNULL(sku.id, "") AS sku_id, ANY_VALUE(sku.description) AS sku_description,
               ANY_VALUE(project.id) AS project_id, ANY_VALUE(location.location) AS location,
               SUM(cost) AS cost,
               SUM((SELECT SUM(c.amount) FROM UNNEST(credits) c)) AS credits,
               SUM(cost) + IFNULL(SUM((SELECT SUM(c.amount) FROM UNNEST(credits) c)), 0) AS net_cost,
               SUM(usage.amount) AS usage_amount, ANY_VALUE(usage.unit) AS usage_unit, ANY_VALUE(currency) AS currency
        FROM \`${PROJECT}.${process.env.GCP_BILLING_DATASET}.gcp_billing_export_v1_${account}\`
        WHERE DATE(usage_start_time, "America/Santiago") >= DATE_SUB(CURRENT_DATE("America/Santiago"), INTERVAL @days DAY)
        GROUP BY cost_date, service_id, sku_id
        HAVING net_cost != 0`,
      params: { days },
      location: process.env.GCP_BILLING_LOCATION || "US",
    });

    const values = (rows as BillingRow[]).map((r) => [
      r.cost_date.value, r.service_id, r.service_description, r.sku_id, r.sku_description, r.project_id, r.location,
      r.cost || 0, r.credits || 0, r.net_cost, r.usage_amount, r.usage_unit, r.currency || "USD",
    ]);
    // Lo que esta pasada no toca dentro del tramo ya no existe en Google (lo movió de día
    // o de producto): se quita, o quedaría contado dos veces.
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[clock]] = await connection.query<RowDataPacket[]>("SELECT NOW() AS now");
      for (let i = 0; i < values.length; i += INSERT_ROWS) {
        await connection.query(
          `INSERT INTO gcp_daily_costs
             (cost_date, service_id, service_description, sku_id, sku_description, project_id, location,
              cost, credits, net_cost, usage_amount, usage_unit, currency)
           VALUES ?
           ON DUPLICATE KEY UPDATE
             service_description = VALUES(service_description), sku_description = VALUES(sku_description),
             project_id = VALUES(project_id), location = VALUES(location),
             cost = VALUES(cost), credits = VALUES(credits), net_cost = VALUES(net_cost),
             usage_amount = VALUES(usage_amount), usage_unit = VALUES(usage_unit), currency = VALUES(currency),
             synced_at = CURRENT_TIMESTAMP`,
          [values.slice(i, i + INSERT_ROWS)],
        );
      }
      if (values.length) {
        const first = values.reduce((min, v) => (String(v[0]) < min ? String(v[0]) : min), String(values[0][0]));
        await connection.query("DELETE FROM gcp_daily_costs WHERE cost_date >= ? AND synced_at < ?", [first, clock.now]);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    await logSync(startedAt, values.length, values.reduce((sum, v) => sum + Number(v[9]), 0));
    return { success: true, records: values.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Error al traer los costos de Google:", error);
    await logSync(startedAt, 0, 0, message);
    return { success: false, error: message };
  }
}

/** Trae los costos si hoy (hora de Chile) todavía no se han traído bien; si no, null. */
export async function syncGcpCostsIfPending(): Promise<SyncResult | null> {
  const [done] = await pool.query<RowDataPacket[]>("SELECT 1 FROM gcp_sync_log WHERE sync_date = CURDATE() AND status = 'success' LIMIT 1");
  return done.length ? null : syncGcpCosts();
}

async function logSync(startedAt: Date, records: number, totalCost: number, error?: string) {
  try {
    await pool.execute(
      `INSERT INTO gcp_sync_log (sync_date, records_synced, total_cost, status, error_message, started_at, completed_at)
       VALUES (CURDATE(), ?, ?, ?, ?, ?, NOW())`,
      [records, totalCost, error ? "error" : "success", error ?? null, startedAt],
    );
  } catch (err) {
    console.error("Error al registrar la sincronización:", err);
  }
}

export interface GoogleCosts {
  range: { from: string; to: string };
  total: number;
  days: { date: string; cost: number }[];
  services: { name: string; cost: number }[];
  /** Lo que más costó, por producto facturado. */
  products: { name: string; service: string; cost: number }[];
  thisMonth: number;
  lastMonth: number;
  /** Último día con costos cargados. */
  until: string | null;
  lastSync: { at: string; ok: boolean; error: string | null } | null;
}

export async function getGoogleCosts(range: DateRange, months: { current: DateRange; previous: DateRange }): Promise<GoogleCosts> {
  const select = async (sql: string, params: (string | null)[] = []) => (await pool.query<RowDataPacket[]>(sql, params))[0];
  const when = range.from ? "cost_date BETWEEN ? AND ?" : "cost_date <= ?";
  const params = range.from ? [range.from, range.to] : [range.to];
  const monthTotal = "COALESCE(SUM(CASE WHEN cost_date BETWEEN ? AND ? THEN net_cost END), 0)";
  const [days, services, products, totals, syncs] = await Promise.all([
    select(`SELECT cost_date AS date, SUM(net_cost) AS cost FROM gcp_daily_costs WHERE ${when} GROUP BY cost_date ORDER BY cost_date`, params),
    select(`SELECT MAX(service_description) AS name, SUM(net_cost) AS cost FROM gcp_daily_costs WHERE ${when} GROUP BY service_id ORDER BY cost DESC`, params),
    select(
      `SELECT MAX(sku_description) AS name, MAX(service_description) AS service, SUM(net_cost) AS cost
       FROM gcp_daily_costs WHERE ${when} GROUP BY service_id, sku_id ORDER BY cost DESC LIMIT 30`,
      params,
    ),
    select(`SELECT ${monthTotal} AS current, ${monthTotal} AS previous, MAX(cost_date) AS until FROM gcp_daily_costs`, [
      months.current.from, months.current.to, months.previous.from, months.previous.to,
    ]),
    select("SELECT completed_at, status, error_message FROM gcp_sync_log ORDER BY id DESC LIMIT 1"),
  ]);
  const daily = days.map((d) => ({ date: String(d.date).slice(0, 10), cost: Number(d.cost) }));
  return {
    range: { from: range.from ?? daily[0]?.date ?? range.to, to: range.to },
    total: daily.reduce((sum, d) => sum + d.cost, 0),
    days: daily,
    services: services.map((s) => ({ name: s.name, cost: Number(s.cost) })),
    products: products.map((p) => ({ name: p.name || "Sin detalle", service: p.service, cost: Number(p.cost) })),
    thisMonth: Number(totals[0].current),
    lastMonth: Number(totals[0].previous),
    until: totals[0].until ? String(totals[0].until).slice(0, 10) : null,
    lastSync: syncs[0] ? { at: syncs[0].completed_at, ok: syncs[0].status === "success", error: syncs[0].error_message } : null,
  };
}
