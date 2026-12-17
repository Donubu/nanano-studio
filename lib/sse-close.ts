/**
 * Cierra un stream SSE sin lanzar si ya estaba cerrado.
 *
 * Cuando el cliente se desconecta (recarga la página, cierra la pestaña) el
 * runtime llama a `cancel()` y el controller queda cerrado. Un `close()`
 * posterior lanza `ERR_INVALID_STATE`; si eso ocurre dentro del `try` de una
 * generación ya guardada, el `catch` marcaba el mensaje como error y se perdía
 * el resultado.
 */
export function closeController(controller: ReadableStreamDefaultController): void {
  try {
    controller.close();
  } catch {
    // Ya cerrado por el cliente: no hay nada que hacer.
  }
}
