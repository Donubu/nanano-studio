-- Migration 139: plantillas de proyecto con modelos obsoletos
--
-- Las migraciones 134 (texto 3.1 Pro -> 3.8 Flash) y 135 (Omni preview ->
-- Omni 1.2) cambiaron los modelos de los proyectos pero NO las plantillas
-- (project_templates.config guarda ids de modelo). Al crear un proyecto con la
-- plantilla, applyTemplateToProject omitía los modelos inactivos: el proyecto
-- quedaba con texto habilitado SIN modelos de texto y sin Omni, y el canvas
-- (que exige texto + imagen + video) no aparecía. En prod: proyectos 102-109
-- (creados desde 2026-11-13).
--
-- Desde esta versión applyTemplateToProject sigue replaced_by_model_id y
-- "Marcar obsoleto" también reescribe las plantillas. Esto repara lo existente.
-- Match por slug, no por id.

SET @txt_old := (SELECT id FROM models WHERE model_id = 'gemini-3.1-pro-preview');
SET @txt_new := (SELECT id FROM models WHERE model_id = 'gemini-3.8-flash');
SET @omni_old := (SELECT id FROM models WHERE model_id = 'gemini-omni-flash-preview');
SET @omni_new := (SELECT id FROM models WHERE model_id = 'gemini-omni-1.2-flash');

-- 1) Plantillas: id viejo -> id nuevo. MySQL serializa el JSON como
--    "model_id": N, (con la coma, para no tocar ids que empiecen igual).
UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @txt_old, ','), CONCAT('"model_id": ', @txt_new, ',')) AS JSON)
  WHERE @txt_old IS NOT NULL AND @txt_new IS NOT NULL;

UPDATE project_templates
  SET config = CAST(REPLACE(CAST(config AS CHAR),
    CONCAT('"model_id": ', @omni_old, ','), CONCAT('"model_id": ', @omni_new, ',')) AS JSON)
  WHERE @omni_old IS NOT NULL AND @omni_new IS NOT NULL;

-- 2) Proyectos afectados = texto habilitado y sin ningún modelo de texto
--    (los que se crearon con la plantilla rota). Primero Omni (la condición
--    depende de que aún no tengan texto): se agrega con el label/orden de la
--    plantilla; queda default solo si el proyecto no tiene otro default de video.
INSERT INTO project_generation_models (project_id, generation_type, model_id, label, sort_order, is_default)
SELECT p.id, 'video', @omni_new, 'Omni', 4,
  NOT EXISTS (SELECT 1 FROM project_generation_models d
              WHERE d.project_id = p.id AND d.generation_type = 'video' AND d.is_default = 1)
FROM projects p
JOIN project_generation_config t ON t.project_id = p.id AND t.generation_type = 'text' AND t.is_enabled = 1
JOIN project_generation_config v ON v.project_id = p.id AND v.generation_type = 'video' AND v.is_enabled = 1
WHERE @omni_new IS NOT NULL
  AND p.created_at >= '2026-11-09'
  AND NOT EXISTS (SELECT 1 FROM project_generation_models x
                  WHERE x.project_id = p.id AND x.generation_type = 'text')
  AND NOT EXISTS (SELECT 1 FROM project_generation_models o
                  WHERE o.project_id = p.id AND o.generation_type = 'video' AND o.model_id = @omni_new);

INSERT INTO project_generation_models (project_id, generation_type, model_id, label, sort_order, is_default)
SELECT p.id, 'text', @txt_new, '', 0, 1
FROM projects p
JOIN project_generation_config t ON t.project_id = p.id AND t.generation_type = 'text' AND t.is_enabled = 1
WHERE @txt_new IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM project_generation_models x
                  WHERE x.project_id = p.id AND x.generation_type = 'text');
