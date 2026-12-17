-- Migration 141: Nano Banana Pro preview -> estable
--
-- gemini-3-pro-image-preview es el modelo de imagen por defecto (98
-- proyectos en prod al 2026-12-17). Google lo deprecó el 2026-05-28 con
-- apagado "no antes de" 2026-06-25: sigue respondiendo, pero puede cortarse
-- en cualquier momento. El reemplazo es el estable gemini-3-pro-image
-- (Nano Banana Pro, GA 2026-05-28, sin fecha de apagado).
--
-- Probado en vivo 2026-12-17 por la API de Gemini con los parámetros de
-- lib/google-ai.ts (temperature/topP/topK, maxOutputTokens 8192 — este SÍ lo
-- acepta —, systemInstruction): texto→imagen 16:9 1K (1376x768) y con
-- referencia + googleSearch 9:16 2K (1536x2752).
--
-- La fila nueva copia la de preview (system_instruction, capacidades y
-- precios). Mismo efecto que "Marcar obsoleto" en /dashboard/models:
-- proyectos (conservan label/sort_order/is_default), plantillas y
-- conversaciones. Match por slug, no por id.

INSERT INTO models (
  model_id, display_name, description, system_instruction,
  supports_images, supports_audio, supports_video,
  supports_image_generation, supports_video_generation,
  supports_audio_generation, supports_music_generation,
  supports_reference_images, supports_google_search,
  cost_input_per_million, cost_output_per_million,
  cost_image_1k, cost_image_2k, cost_image_4k,
  cost_video_per_second, cost_audio_per_minute, cost_music_per_minute,
  max_tokens, api_backend, is_active
)
SELECT
  'gemini-3-pro-image', p.display_name, p.description, p.system_instruction,
  p.supports_images, p.supports_audio, p.supports_video,
  p.supports_image_generation, p.supports_video_generation,
  p.supports_audio_generation, p.supports_music_generation,
  p.supports_reference_images, p.supports_google_search,
  p.cost_input_per_million, p.cost_output_per_million,
  p.cost_image_1k, p.cost_image_2k, p.cost_image_4k,
  p.cost_video_per_second, p.cost_audio_per_minute, p.cost_music_per_minute,
  p.max_tokens, p.api_backend, TRUE
FROM models p
WHERE p.model_id = 'gemini-3-pro-image-preview'
  AND NOT EXISTS (SELECT 1 FROM models WHERE model_id = 'gemini-3-pro-image');

-- Si el preview no existiera (BD nueva), igual se crea el modelo.
INSERT INTO models (
  model_id, display_name, description,
  supports_images, supports_image_generation,
  cost_image_1k, cost_image_2k, cost_image_4k,
  max_tokens, api_backend, is_active
)
SELECT
  'gemini-3-pro-image', 'Nano Banana Pro',
  'Generación y edición de imágenes de Google (Gemini), calidad más alta.',
  TRUE, TRUE,
  0.134000, 0.134000, 0.240000,
  8192, 'gemini', TRUE
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM models WHERE model_id = 'gemini-3-pro-image');

SET @new := (SELECT id FROM models WHERE model_id = 'gemini-3-pro-image');
SET @old := (SELECT id FROM models WHERE model_id = 'gemini-3-pro-image-preview');

-- 1) Proyectos que ya tuvieran el estable además del preview: hereda el
--    default y se borra el row del preview.
UPDATE project_generation_models n
  JOIN project_generation_models o
    ON o.project_id = n.project_id
   AND o.generation_type = n.generation_type
   AND o.model_id = @old
  SET n.is_default = 1
  WHERE n.model_id = @new AND o.is_default = 1;

DELETE o FROM project_generation_models o
  JOIN project_generation_models n
    ON n.project_id = o.project_id
   AND n.generation_type = o.generation_type
   AND n.model_id = @new
  WHERE o.model_id = @old;

-- 2) El resto: cambiar el preview por el estable en el mismo row.
UPDATE project_generation_models SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

-- 3) Plantillas de proyecto (ver migración 139: "model_id": N, con la coma).
UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @old, ','), CONCAT('"model_id": ', @new, ',')) AS JSON)
  WHERE @old IS NOT NULL AND @new IS NOT NULL;

-- 4) Conversaciones que lo tenían como modelo.
UPDATE conversations SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

-- 5) Nodos del canvas que lo guardan como modelo elegido (config.modelId;
--    también los borrados, por si se restauran). Sin esto el canvas no
--    encuentra el modelo en el proyecto.
UPDATE canvas_nodes SET config = JSON_SET(config, '$.modelId', @new)
  WHERE JSON_EXTRACT(config, '$.modelId') = @old AND @old IS NOT NULL AND @new IS NOT NULL;

-- 6) El preview queda obsoleto e inactivo, reemplazado por el estable.
UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, replaced_by_model_id = @new
  WHERE id = @old AND @new IS NOT NULL;
