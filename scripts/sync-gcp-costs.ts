/**
 * Trae los costos de Google desde BigQuery, igual que el botón de Costos de Google.
 *
 *   set -a; . ./.env.local; set +a; npx tsx --tsconfig tsconfig.json scripts/sync-gcp-costs.ts [días]
 */
import pool from "@/lib/db";
import { syncGcpCosts } from "@/lib/gcp-billing";

async function main() {
  const result = await syncGcpCosts(Number(process.argv[2]) || undefined);
  console.log(result.success ? `Listo: ${result.records} registros.` : `Error: ${result.error}`);
  await pool.end();
  process.exit(result.success ? 0 : 1);
}

void main();
