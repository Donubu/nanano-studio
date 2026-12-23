// Generación en curso que se conoce por la BD (la empezó Claude por MCP, otra
// pestaña u otra persona), no por el stream de esta pantalla.

// Más viejo que esto quedó colgado (reinicio del servidor a medio generar).
const STALE_MS = 15 * 60 * 1000;

export function isRemoteGenerating(m: { status?: string; created_at?: string }): boolean {
  return m.status === "generating" && (!m.created_at || Date.now() - new Date(m.created_at).getTime() < STALE_MS);
}
