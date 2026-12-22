// Los proveedores devuelven errores como JSON dentro de JSON. Se deja solo el
// mensaje, con una pista cuando el modelo ya no existe.

export function readableError(raw: string): string {
  let text = raw;
  for (let i = 0; i < 5; i++) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      break;
    }
    const obj = parsed as { error?: { message?: unknown } | string; message?: unknown } | null;
    const inner = typeof obj?.error === "string" ? obj.error : (obj?.error?.message ?? obj?.message);
    if (typeof inner !== "string") break;
    text = inner.trim();
  }
  if (text.length > 600) text = `${text.slice(0, 599)}…`;
  const missing = /\bmodels?\b.*\b(was not found|is not found)\b/i.test(text);
  return missing ? `El proveedor ya no ofrece este modelo; usa otro (ver_proyecto) y avisa a un administrador para que lo retire. Detalle: ${text}` : text;
}
