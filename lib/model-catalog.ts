import type { RowDataPacket } from "mysql2";
import pool from "@/lib/db";

// Lista global de modelos: todo modelo activo (y no obsoleto) está disponible
// en todos los proyectos, sin configurarlo uno por uno. Lo único que se filtra
// por usuario es OpenRouter (users.can_use_openrouter). Las tablas
// project_generation_models, project_generation_config y project_templates
// quedaron sin uso.

export const GENERATION_TYPES = ["text", "image", "video", "audio", "music"] as const;
export type GenerationType = (typeof GENERATION_TYPES)[number];

/** Tipo de generación de una fila de `models` (alias `alias`). */
export const modelTypeSql = (alias: string) => `CASE
    WHEN ${alias}.supports_music_generation = 1 THEN 'music'
    WHEN ${alias}.supports_video_generation = 1 THEN 'video'
    WHEN ${alias}.supports_audio_generation = 1 THEN 'audio'
    WHEN ${alias}.supports_image_generation = 1 THEN 'image'
    ELSE 'text' END`;

/**
 * Subconsulta con los modelos disponibles: generation_type, model_id (id
 * numérico), sort_order e is_default. Uso: `FROM ${MODEL_CATALOG_SQL} pgm`.
 */
export const MODEL_CATALOG_SQL = `(
  SELECT ${modelTypeSql("cat")} AS generation_type,
    cat.id AS model_id, cat.sort_order, cat.is_default
  FROM models cat
  WHERE cat.is_active = 1 AND cat.is_obsolete = 0
)`;

/** Modelos de un tipo en orden, con el elegido: pedido → predeterminado → primero. */
export async function pickCatalogModel(type: GenerationType, selectedId?: number | null): Promise<number | null> {
  const [rows] = await pool.query<(RowDataPacket & { model_id: number; is_default: number })[]>(
    `SELECT model_id, is_default FROM ${MODEL_CATALOG_SQL} c
     WHERE generation_type = ? ORDER BY sort_order ASC, model_id ASC`,
    [type],
  );
  const chosen = rows.find((m) => selectedId && m.model_id === selectedId)
    ?? rows.find((m) => m.is_default)
    ?? rows[0];
  return chosen?.model_id ?? null;
}
