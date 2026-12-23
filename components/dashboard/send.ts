/** Envía un cambio a la API. Devuelve null si salió bien o el mensaje de error para mostrar. */
export async function send(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => null);
    return data?.error || "No se pudo guardar el cambio. Vuelve a intentarlo.";
  } catch {
    return "Error de conexión. Vuelve a intentarlo.";
  }
}

/** Lee de la API; null si falla. */
export const load = <T,>(url: string): Promise<T | null> =>
  fetch(url)
    .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
    .catch(() => null);
