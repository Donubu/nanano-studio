// Resolver proyectos y modelos por como los nombra una persona ("lipigas
// gráfica libro", "nano banana pro"). Puro, con tests.

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();
}

function tokens(text: string): string[] {
  return normalize(text).split(" ").filter(Boolean);
}

const STOPWORDS = new Set(["de", "del", "la", "el", "los", "las", "proyecto", "cliente", "para", "en", "y"]);

/**
 * Los elementos cuyo nombre contiene TODAS las palabras del pedido (una
 * palabra también calza con el comienzo de otra: "caps" → "cápsulas"). Si
 * alguno es exactamente eso, solo los exactos.
 */
export function searchByName<T>(items: T[], query: string, nameOf: (item: T) => string[]): T[] {
  const q = normalize(query);
  if (!q) return items;
  const exact = items.filter((it) => nameOf(it).some((n) => normalize(n) === q));
  if (exact.length > 0) return exact;
  const words = tokens(query).filter((w) => !STOPWORDS.has(w));
  if (words.length === 0) return [];
  return items.filter((it) => {
    const own = tokens(nameOf(it).join(" "));
    return words.every((w) => own.some((o) => o === w || (w.length >= 3 && o.startsWith(w))));
  });
}

/**
 * Enlace de la app pegado por el usuario: /cliente/proyecto[/conversation/ID].
 * null si no es una dirección; `foreign` si es de otro sitio.
 */
export function parseAppLink(text: string, baseUrl: string): { clientSlug?: string; projectSlug?: string; conversationId?: number; foreign?: true } | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (url.host !== new URL(baseUrl).host) return { foreign: true };
  const [clientSlug, projectSlug, section, id] = url.pathname.split("/").filter(Boolean);
  return {
    clientSlug,
    projectSlug,
    ...(section === "conversation" && /^\d+$/.test(id ?? "") ? { conversationId: Number(id) } : {}),
  };
}

export interface ModelOption {
  id: number;
  model_id: string;
  display_name: string;
  label?: string | null;
  is_default: boolean;
  api_backend: string | null;
}

export interface CatalogModel {
  id: number;
  model_id: string;
  display_name: string;
  is_obsolete: boolean;
  replaced_by: number | null;
}

export type ModelResolution = { model: ModelOption; note?: string } | { error: string };

function namesOf(m: ModelOption): string[] {
  return [m.display_name, m.model_id, m.model_id.replace(/^models\//, ""), m.label ?? ""].filter(Boolean);
}

function listNames(models: ModelOption[]): string {
  return models.map((m) => `${m.display_name}${m.is_default ? " (predeterminado)" : ""}`).join(", ");
}

/** Sigue la cadena de reemplazos hasta el modelo vigente. */
function currentVersion(model: CatalogModel, catalog: CatalogModel[]): CatalogModel | undefined {
  let next: CatalogModel | undefined = model;
  for (let i = 0; next?.is_obsolete && next.replaced_by !== null && i < 10; i++) {
    const id: number = next.replaced_by;
    next = catalog.find((m) => m.id === id);
  }
  return next;
}

/**
 * Modelo con que se hicieron las imágenes de referencia, para que un ajuste no
 * cambie de estilo ni de costo sin pedirlo. undefined si no se sabe, si son de
 * modelos distintos o si ya no está disponible.
 */
export function modelOfReferences(enabled: ModelOption[], modelIds: (number | null)[], catalog: CatalogModel[]): ModelOption | undefined {
  const current = new Set(modelIds.filter((id): id is number => id !== null).map((id) => {
    const known = catalog.find((m) => m.id === id);
    return known ? currentVersion(known, catalog)?.id : id;
  }));
  if (current.size !== 1) return undefined;
  const [id] = current;
  return enabled.find((m) => m.id === id);
}

/**
 * Modelo del proyecto que corresponde a lo pedido. Nunca cambia de modelo en
 * silencio: si el pedido fue reemplazado por otro, lo dice en `note`; si no
 * está habilitado o es ambiguo, devuelve un error con las opciones.
 */
export function resolveModel(enabled: ModelOption[], query: string | number | undefined, catalog: CatalogModel[]): ModelResolution {
  if (enabled.length === 0) return { error: "No tienes modelos disponibles para este tipo de generación." };
  const fallback = enabled.find((m) => m.is_default) ?? enabled[0];
  if (query === undefined || String(query).trim() === "") return { model: fallback };

  const raw = String(query).trim();
  if (/^\d+$/.test(raw)) {
    const byId = enabled.find((m) => m.id === Number(raw));
    if (byId) return { model: byId };
  }
  // "nano banana pro 4k": la resolución no es parte del nombre del modelo.
  const name = raw.replace(/\b(1k|2k|4k|480p|720p|1080p)\b/gi, " ").trim() || raw;
  const q = normalize(name);
  const available = `Habilitados en el proyecto: ${listNames(enabled)}.`;

  const exact = enabled.find((m) => namesOf(m).some((n) => normalize(n) === q));
  if (exact) return { model: exact };

  const known = catalog.filter((m) => normalize(m.display_name) === q || normalize(m.model_id) === q);
  const retired = known.find((m) => m.is_obsolete && m.replaced_by !== null);
  if (retired) {
    const next = currentVersion(retired, catalog);
    const replacement = next && enabled.find((m) => m.id === next.id);
    if (replacement) {
      return { model: replacement, note: `${retired.display_name} ya no está disponible: lo reemplazó ${replacement.display_name}, que es el que se usa.` };
    }
    return { error: `${retired.display_name} ya no está disponible${next ? ` (lo reemplazó ${next.display_name}, que no tienes disponible)` : ""}. ${available}` };
  }
  if (known.length > 0) return { error: `${known[0].display_name} existe pero no lo tienes disponible. ${available}` };

  const partial = searchByName(enabled, name, namesOf);
  if (partial.length === 1) return { model: partial[0] };
  // "omni" es Gemini Omni, aunque Kling también lleve la palabra en el nombre.
  const family = partial.length > 1 ? partial.filter((m) => m.api_backend === q) : [];
  if (family.length === 1) {
    return { model: family[0], note: `Se usó ${family[0].display_name}. También existe ${listNames(partial.filter((m) => m !== family[0]))}.` };
  }
  if (partial.length > 1) return { error: `"${raw}" puede ser más de un modelo: ${listNames(partial)}. Indica cuál.` };
  return { error: `No encontré el modelo "${raw}". ${available}` };
}
