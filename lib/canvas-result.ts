// Resultado de una generación que termina cuando quien la pidió ya no tiene el
// turno del canvas: se guarda igual (ya se pagó), pero solo el resultado. Lo
// que la otra persona haya cambiado en el nodo no se toca.

const RESULT_COLUMNS = ["status", "output_message_id", "output_url", "output_text", "error_message"] as const;
const RESULT_CONFIG = [
  "outputHistory", "inputStamps", "delegatedTo", "toolsUsed", "files", "tokensUsed", "estimatedCost", "conversationId", "dryRunResponse",
] as const;

/** Lo que se puede guardar de este cambio sin tener el turno, o null si no es un resultado. */
export function resultOnly<T extends Record<string, unknown>>(update: T, currentConfig: Record<string, unknown>): T | null {
  if (update.status !== "completed" && update.status !== "error") return null;
  const result: Record<string, unknown> = { id: update.id };
  for (const key of RESULT_COLUMNS) if (key in update) result[key] = update[key];
  const config = update.config as Record<string, unknown> | undefined;
  if (config) {
    const fresh = Object.fromEntries(RESULT_CONFIG.filter((k) => k in config).map((k) => [k, config[k]]));
    result.config = { ...currentConfig, ...fresh };
  }
  return result as T;
}
