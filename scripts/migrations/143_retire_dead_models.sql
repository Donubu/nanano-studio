-- Migration 143: retiro de modelos que ya no responden
--
-- Comprobado en vivo el 2026-12-22:
-- - lyria-realtime-exp: Google lo apagó el 2026-12-15 junto con la Live Music
--   API. Reemplazo: lyria-4 (interactions API, USD 0.10 por canción; el precio
--   está en lib/google-ai-music.ts porque es fijo, no por minuto).
-- - gemini-2.5-flash y gemini-2.5-flash-lite: 404 en Vertex, que es el backend
--   de sus filas. Reemplazo: gemini-3.8-flash, el modelo de texto vigente.
-- - VEO 3.1 (generate-001 y fast-generate-001) NO se retira: Google lo sacó de
--   la API de Gemini (2026-10-22) pero sigue en Vertex. Solo cambia el backend.
--
-- Mismo efecto que "Marcar obsoleto" en /dashboard/models (ver migración 140).
-- Match por slug, no por id. Las filas viejas quedan obsoletas, no se borran:
-- los mensajes ya generados apuntan a ellas.

INSERT INTO models (model_id, display_name, description, supports_music_generation, supports_images, max_tokens, api_backend, is_active)
SELECT 'lyria-4', 'Lyria 4',
  'Generación de música de Google. Instrumental, de 10 segundos a 5 minutos. Precio fijo por canción.',
  TRUE, FALSE, 65536, 'gemini', TRUE
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM models WHERE model_id = 'lyria-4');

-- Música: Lyria Realtime -> Lyria 4
SET @old := (SELECT id FROM models WHERE model_id = 'lyria-realtime-exp');
SET @new := (SELECT id FROM models WHERE model_id = 'lyria-4');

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

UPDATE project_generation_models SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @old, ','), CONCAT('"model_id": ', @new, ',')) AS JSON)
  WHERE @old IS NOT NULL AND @new IS NOT NULL;

UPDATE conversations SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE canvas_nodes SET config = JSON_SET(config, '$.modelId', @new)
  WHERE JSON_EXTRACT(config, '$.modelId') = @old AND @old IS NOT NULL AND @new IS NOT NULL;

UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, replaced_by_model_id = @new
  WHERE id = @old AND @new IS NOT NULL;

-- Texto: Gemini 2.5 Flash Lite -> Gemini 3.8 Flash
SET @old := (SELECT id FROM models WHERE model_id = 'gemini-2.5-flash-lite');
SET @new := (SELECT id FROM models WHERE model_id = 'gemini-3.8-flash');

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

UPDATE project_generation_models SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @old, ','), CONCAT('"model_id": ', @new, ',')) AS JSON)
  WHERE @old IS NOT NULL AND @new IS NOT NULL;

UPDATE conversations SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE canvas_nodes SET config = JSON_SET(config, '$.modelId', @new)
  WHERE JSON_EXTRACT(config, '$.modelId') = @old AND @old IS NOT NULL AND @new IS NOT NULL;

UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, replaced_by_model_id = @new
  WHERE id = @old AND @new IS NOT NULL;

-- Texto: Gemini 2.5 Flash -> Gemini 3.8 Flash
SET @old := (SELECT id FROM models WHERE model_id = 'gemini-2.5-flash');
SET @new := (SELECT id FROM models WHERE model_id = 'gemini-3.8-flash');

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

UPDATE project_generation_models SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @old, ','), CONCAT('"model_id": ', @new, ',')) AS JSON)
  WHERE @old IS NOT NULL AND @new IS NOT NULL;

UPDATE conversations SET model_id = @new
  WHERE model_id = @old AND @new IS NOT NULL;

UPDATE canvas_nodes SET config = JSON_SET(config, '$.modelId', @new)
  WHERE JSON_EXTRACT(config, '$.modelId') = @old AND @old IS NOT NULL AND @new IS NOT NULL;

UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, replaced_by_model_id = @new
  WHERE id = @old AND @new IS NOT NULL;

-- VEO 3.1: API de Gemini -> Vertex
UPDATE models SET api_backend = 'vertex'
  WHERE model_id IN ('veo-3.1-generate-001', 'veo-3.1-fast-generate-001') AND api_backend = 'gemini';
