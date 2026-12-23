import { NextResponse } from "next/server";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { GENERATION_TYPES, MODEL_CATALOG_SQL, type GenerationType } from "@/lib/model-catalog";
import { RowDataPacket } from "mysql2";

interface ModelRow extends RowDataPacket {
  generation_type: GenerationType;
  model_id: number;
  sort_order: number;
  is_default: number;
  // From models table
  model_model_id: string;
  model_display_name: string;
  model_supports_google_search: number;
  model_api_backend: string | null;
}

interface ModelInfo {
  id: number;
  model_id: string;
  display_name: string;
  label: string;
  sort_order: number;
  is_default: boolean;
  supports_google_search: boolean;
  api_backend: string | null;
}

interface TypeConfig {
  enabled: boolean;
  models: ModelInfo[];
}

interface GenerationConfigResponse {
  text: TypeConfig;
  image: TypeConfig;
  video: TypeConfig;
  audio: TypeConfig;
  music: TypeConfig;
}

// GET - Modelos disponibles por tipo de generacion para el usuario
export async function GET() {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    // Per-user gate: non-admins without can_use_openrouter cannot see
    // OpenRouter-backed models.
    const isAdmin = session.user.role === "admin";
    let userCanUseOpenRouter = false;
    if (!isAdmin) {
      const [userRows] = await pool.execute<RowDataPacket[]>(
        "SELECT can_use_openrouter FROM users WHERE id = ?",
        [session.user.id]
      );
      userCanUseOpenRouter = userRows.length > 0 && Boolean(userRows[0].can_use_openrouter);
    }
    const allowOpenRouter = isAdmin || userCanUseOpenRouter;

    // Misma lista para todos los proyectos (lib/model-catalog.ts). La ruta
    // sigue bajo /projects/[id] porque así la consumen el chat, el canvas y el MCP.
    const [modelRows] = await pool.query<ModelRow[]>(`
      SELECT
        c.generation_type,
        c.model_id,
        c.sort_order,
        c.is_default,
        m.model_id as model_model_id,
        m.display_name as model_display_name,
        m.supports_google_search as model_supports_google_search,
        m.api_backend as model_api_backend
      FROM ${MODEL_CATALOG_SQL} c
      JOIN models m ON c.model_id = m.id
      ORDER BY c.generation_type, c.sort_order ASC, m.id ASC
    `);

    const config: GenerationConfigResponse = {
      text: { enabled: false, models: [] },
      image: { enabled: false, models: [] },
      video: { enabled: false, models: [] },
      audio: { enabled: false, models: [] },
      music: { enabled: false, models: [] },
    };

    // Group models by type, applying the OpenRouter per-user gate.
    for (const row of modelRows) {
      if (!allowOpenRouter && row.model_api_backend === "openrouter") continue;
      const type = row.generation_type as GenerationType;
      config[type].models.push({
        id: row.model_id,
        model_id: row.model_model_id,
        display_name: row.model_display_name,
        label: "",
        sort_order: row.sort_order,
        is_default: Boolean(row.is_default),
        supports_google_search: Boolean(row.model_supports_google_search),
        api_backend: row.model_api_backend,
      });
    }

    for (const type of GENERATION_TYPES) {
      const models = config[type].models;
      config[type].enabled = models.length > 0;
      // Si el filtro sacó el predeterminado, pasa a serlo el primero que queda.
      if (models.length > 0 && !models.some(m => m.is_default)) {
        models[0].is_default = true;
      }
    }

    return NextResponse.json(config);
  } catch (error) {
    console.error("Error obteniendo configuracion de generacion:", error);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}
