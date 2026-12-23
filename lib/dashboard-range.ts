// Período pedido por las pantallas de Uso (Estadísticas y Generaciones).
// Mismas reglas que el uso por MCP: días completos en hora de Chile, ambos incluidos.

import { resolveRange, todayInChile, type DateRange, type Period } from "@/lib/mcp/usage";

const NAMED: Record<string, Period> = {
  "1": "hoy",
  "7": "ultimos_7_dias",
  "30": "ultimos_30_dias",
  "90": "ultimos_90_dias",
  all: "todo",
};

/** `date_from`/`date_to` (AAAA-MM-DD) mandan sobre `period`. Una fecha inválida lanza AppError. */
export function requestRange(params: URLSearchParams, fallback: string, today = todayInChile()): DateRange {
  return resolveRange(
    {
      period: NAMED[params.get("period") ?? ""] ?? NAMED[fallback],
      from: params.get("date_from") || undefined,
      to: params.get("date_to") || undefined,
    },
    today,
  );
}

export function rangeSql(column: string, range: DateRange): { sql: string; params: string[] } {
  const until = `${column} < ? + INTERVAL 1 DAY`;
  return range.from
    ? { sql: `${column} >= ? AND ${until}`, params: [`${range.from} 00:00:00`, `${range.to} 00:00:00`] }
    : { sql: until, params: [`${range.to} 00:00:00`] };
}
