// Datos de una novedad, validados antes de guardarla.

export interface ChangelogInput {
  version: string;
  title: string;
  content: string;
  /** undefined: no se toca la imagen que ya tiene. */
  image_url?: string | null;
}

const hasText = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() !== "";

/** Devuelve los datos limpios o el mensaje de error. */
export function parseChangelog(body: unknown): ChangelogInput | string {
  const input = (body ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof input[key] === "string" ? (input[key] as string).trim() : "");
  const version = text("version").replace(/^v/i, "");
  const title = text("title");
  const content = text("content");
  if (!version || !title || !hasText(content)) return "Completa la versión, el título y el contenido.";
  if (version.length > 20) return "La versión puede tener hasta 20 caracteres.";
  if (title.length > 255) return "El título puede tener hasta 255 caracteres.";
  if (input.image_url === undefined) return { version, title, content };
  return { version, title, content, image_url: text("image_url") || null };
}
