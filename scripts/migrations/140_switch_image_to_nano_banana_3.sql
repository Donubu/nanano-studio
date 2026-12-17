-- Migration 140: Imagen de Nano Banana 2 -> Nano Banana 3
--
-- Google deprecó Nano Banana 2 (gemini-3.1-flash-image) el 2026-10-06 y
-- recomienda gemini-nano-banana-3 (GA 2026-12-08). Nosotros usamos todavía el
-- slug preview gemini-3.1-flash-image-preview (98 proyectos en prod, nunca
-- como default; el default de imagen es Nano Banana Pro, que no se toca).
--
-- Probado en vivo 2026-12-17 por la API de Gemini: texto→imagen 16:9 1K
-- (1344x756), con imagen de referencia 9:16 2K (1530x2720), googleSearch y
-- thinkingBudget aceptados. RECHAZA maxOutputTokens (400): lib/google-ai.ts
-- no lo manda para este modelo (rejectsMaxOutputTokens en
-- lib/image-model-family.ts). Razona por defecto (nivel medium).
--
-- Precio Standard por imagen: 1K $0.0336, 2K $0.0504, 4K $0.113 (8K $0.3402,
-- la UI no ofrece 8K). Los tokens de razonamiento (~200-1400 por imagen) no
-- entran en esta estimación.
--
-- Mismo efecto que "Marcar obsoleto" en /dashboard/models: se cambia el
-- model_id del row de cada proyecto conservando label/sort_order/is_default,
-- también en las plantillas y conversaciones. Match por slug, no por id.

INSERT INTO models (
  model_id, display_name, description,
  supports_images, supports_audio, supports_video,
  supports_image_generation, supports_reference_images, supports_google_search,
  cost_input_per_million, cost_output_per_million,
  cost_image_1k, cost_image_2k, cost_image_4k,
  max_tokens, api_backend, is_active
)
SELECT
  'gemini-nano-banana-3',
  'Nano Banana 3',
  'Generación y edición de imágenes de Google (Gemini). Varias imágenes de referencia, razonamiento y búsqueda en Google. 1K/2K/4K.',
  TRUE, FALSE, FALSE,
  TRUE, FALSE, TRUE,
  0.000000, 0.000000,
  0.033600, 0.050400, 0.113000,
  32768, 'gemini', TRUE
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM models WHERE model_id = 'gemini-nano-banana-3');

SET @new := (SELECT id FROM models WHERE model_id = 'gemini-nano-banana-3');
SET @old := (SELECT id FROM models WHERE model_id = 'gemini-3.1-flash-image-preview');

-- 1) Proyectos que ya tuvieran Nano Banana 3 además del 2: hereda el default
--    y se borra el row del 2.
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

-- 2) El resto: cambiar el 2 por el 3 en el mismo row.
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

-- 6) Nano Banana 2 queda obsoleto e inactivo, reemplazado por el 3.
UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, replaced_by_model_id = @new
  WHERE id = @old AND @new IS NOT NULL;
