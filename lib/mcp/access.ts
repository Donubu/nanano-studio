// Qué proyectos y conversaciones puede ver un usuario por MCP. Varias rutas de
// la app solo revisan que la conversación exista; acá se verifica siempre.
// Misma regla que GET /api/projects: admin ve todo; el resto, proyectos no
// ocultos y sus proyectos personales.

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { generateSlug } from "./slug";
import { publicBaseUrl, type McpUser } from "./oauth";
import { parseAppLink, searchByName } from "./resolve";
import { AppError } from "./app-client";

export type ConversationType = "text" | "image" | "video" | "audio" | "music" | "full" | "canvas";

export const TYPE_LABELS: Record<ConversationType, string> = {
  text: "texto",
  image: "imagen",
  video: "video",
  audio: "audio",
  music: "música",
  full: "estudio",
  canvas: "canvas",
};

export interface ProjectRef extends RowDataPacket {
  id: number;
  title: string;
  client_name: string | null;
  is_personal: number;
}

export interface ConversationRef extends RowDataPacket {
  id: number;
  user_id: number;
  title: string | null;
  generation_type: ConversationType;
  selected_model_id: number | null;
  updated_at: string;
  project_id: number | null;
  project_title: string | null;
  client_name: string | null;
}

export async function visibleProjects(user: McpUser): Promise<ProjectRef[]> {
  const [rows] = await pool.execute<ProjectRef[]>(
    `SELECT p.id, p.title, p.is_personal, c.name AS client_name
       FROM projects p LEFT JOIN clients c ON c.id = p.client_id
      WHERE ${user.isAdmin ? "1=1" : "(p.hidden = 0 OR (p.is_personal = 1 AND p.owner_user_id = ?))"}
      ORDER BY c.name, p.title`,
    user.isAdmin ? [] : [user.id],
  );
  return rows;
}

export function projectName(p: { title: string; client_name: string | null }): string {
  return p.client_name ? `${p.client_name} › ${p.title}` : p.title;
}

/** Proyecto por id, por nombre ("lipigas gráfica libro") o por su enlace. */
export async function findProject(user: McpUser, query: string | number): Promise<ProjectRef> {
  const projects = await visibleProjects(user);
  const raw = String(query).trim();
  const byId = /^\d+$/.test(raw) ? projects.find((p) => p.id === Number(raw)) : undefined;
  if (byId) return byId;
  const link = parseAppLink(raw, publicBaseUrl());
  if (link) {
    if (link.foreign) throw new AppError("Ese enlace no es de Puerto Studio.");
    const bySlug = projects.filter((p) => generateSlug(p.client_name ?? "") === link.clientSlug && generateSlug(p.title) === link.projectSlug);
    if (bySlug.length === 1) return bySlug[0];
    throw new AppError(bySlug.length > 1
      ? `Ese enlace calza con varios proyectos: ${bySlug.map((p) => `${projectName(p)} (id ${p.id})`).join("; ")}. Usa el id.`
      : "Ese enlace no corresponde a un proyecto que puedas ver.");
  }
  const found = searchByName(projects, raw, (p) => [p.title, `${p.client_name ?? ""} ${p.title}`]);
  if (found.length === 1) return found[0];
  const show = (list: ProjectRef[]) => list.slice(0, 15).map((p) => `${projectName(p)} (id ${p.id})`).join("; ");
  if (found.length > 1) throw new AppError(`"${raw}" calza con varios proyectos: ${show(found)}. Usa el id.`);
  throw new AppError(`No encontré el proyecto "${raw}". Busca con listar_proyectos.`);
}

/** Condición SQL de acceso a una conversación `c` con su proyecto `p`. */
export function accessSql(user: McpUser): { sql: string; params: number[] } {
  return user.isAdmin
    ? { sql: "1=1", params: [] }
    : { sql: "(c.user_id = ? OR p.hidden = 0 OR (p.is_personal = 1 AND p.owner_user_id = ?))", params: [user.id, user.id] };
}

/** Conversación por id o por su enlace. */
export async function getConversation(user: McpUser, ref: number | string): Promise<ConversationRef> {
  const raw = String(ref).trim();
  const id = /^\d+$/.test(raw) ? Number(raw) : parseAppLink(raw, publicBaseUrl())?.conversationId;
  if (!id) throw new AppError(`"${raw}" no es una conversación de Puerto Studio: usa su id o su enlace (…/conversation/123).`);
  const access = accessSql(user);
  const [rows] = await pool.execute<ConversationRef[]>(
    `SELECT c.id, c.user_id, c.title, c.generation_type, c.model_id AS selected_model_id, c.updated_at, c.project_id, p.title AS project_title, cl.name AS client_name
       FROM conversations c
       LEFT JOIN projects p ON p.id = c.project_id
       LEFT JOIN clients cl ON cl.id = p.client_id
      WHERE c.id = ? AND c.deleted_at IS NULL
        AND ${access.sql}`,
    [id, ...access.params],
  );
  if (!rows[0]) throw new AppError(`No existe la conversación ${id} o no tienes acceso.`);
  return rows[0];
}

export async function listConversations(user: McpUser, projectId: number, opts: { type?: ConversationType; search?: string; limit: number }): Promise<ConversationRef[]> {
  // El proyecto ya viene verificado por findProject.
  const [rows] = await pool.execute<ConversationRef[]>(
    `SELECT c.id, c.user_id, c.title, c.generation_type, c.model_id AS selected_model_id, c.updated_at, c.project_id, p.title AS project_title, cl.name AS client_name
       FROM conversations c
       JOIN projects p ON p.id = c.project_id
       LEFT JOIN clients cl ON cl.id = p.client_id
      WHERE c.project_id = ? AND c.deleted_at IS NULL ${opts.type ? "AND c.generation_type = ?" : ""}
      ORDER BY c.updated_at DESC LIMIT 500`,
    opts.type ? [projectId, opts.type] : [projectId],
  );
  const found = opts.search ? searchByName(rows, opts.search, (c) => [c.title ?? ""]) : rows;
  return found.slice(0, opts.limit);
}

export function projectUrl(p: { title: string; client_name: string | null }): string {
  // La app abre proyectos por /cliente/proyecto; sin cliente no hay enlace directo.
  if (!p.client_name) return publicBaseUrl();
  return `${publicBaseUrl()}/${generateSlug(p.client_name)}/${generateSlug(p.title)}`;
}

/** Abre la conversación con ese resultado en grande. */
export function resultUrl(c: Parameters<typeof conversationUrl>[0], messageId: number): string {
  return c.project_title && c.client_name ? `${conversationUrl(c)}?ver=${messageId}` : publicBaseUrl();
}

export function conversationUrl(c: { id: number; project_title: string | null; client_name: string | null }): string {
  if (!c.project_title || !c.client_name) return publicBaseUrl();
  return `${projectUrl({ title: c.project_title, client_name: c.client_name })}/conversation/${c.id}`;
}
