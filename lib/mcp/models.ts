// Modelos habilitados de un proyecto (con el filtro por usuario de la app) y
// resolución por nombre.

import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { AppError, type AppClient } from "./app-client";
import { resolveModel, type CatalogModel, type ModelOption } from "./resolve";

export type GenType = "text" | "image" | "video" | "audio" | "music";
export type ProjectModels = Record<GenType, { enabled: boolean; models: ModelOption[] }>;

export function loadModels(app: AppClient, projectId: number): Promise<ProjectModels> {
  return app.json<ProjectModels>(`/api/projects/${projectId}/generation-config`);
}

export async function loadCatalog(): Promise<CatalogModel[]> {
  const [rows] = await pool.execute<(RowDataPacket & { id: number; model_id: string; display_name: string; is_obsolete: number; replaced_by_model_id: number | null })[]>(
    "SELECT id, model_id, display_name, is_obsolete, replaced_by_model_id FROM models",
  );
  return rows.map((r) => ({ id: r.id, model_id: r.model_id, display_name: r.display_name, is_obsolete: Boolean(r.is_obsolete), replaced_by: r.replaced_by_model_id }));
}

export function pickModel(models: ProjectModels, type: GenType, query: string | undefined, catalog: CatalogModel[], notes: string[]): ModelOption {
  if (!models[type].enabled) throw new AppError(`El proyecto no tiene habilitada la generación de ${type}. Un administrador la activa en la configuración del proyecto.`);
  const r = resolveModel(models[type].models, query, catalog);
  if ("error" in r) throw new AppError(r.error);
  if (r.note && !notes.includes(r.note)) notes.push(r.note);
  return r.model;
}

/**
 * Modelo a usar en una conversación: el pedido; si no, el que tiene elegido la
 * conversación (cuando sigue habilitado); si no, el predeterminado del proyecto.
 */
export function pickForConversation(
  c: { generation_type: string; selected_model_id: number | null },
  models: ProjectModels,
  type: GenType,
  query: string | undefined,
  catalog: CatalogModel[],
  notes: string[],
): ModelOption {
  const own = !query?.trim() && c.generation_type === type && models[type].enabled
    ? models[type].models.find((m) => m.id === c.selected_model_id)
    : undefined;
  return own ?? pickModel(models, type, query, catalog, notes);
}
