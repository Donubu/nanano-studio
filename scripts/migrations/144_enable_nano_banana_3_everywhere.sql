-- Migration 144: Nano Banana 3 en todos los proyectos que generan imágenes
--
-- La 140 solo lo puso donde estaba Nano Banana 2. Se agrega al final de la
-- lista, sin cambiar el modelo predeterminado (queda como predeterminado solo
-- si el proyecto no tenía ningún modelo de imagen).

SET @nb3 := (SELECT id FROM models WHERE model_id = 'gemini-nano-banana-3');

INSERT INTO project_generation_models (project_id, generation_type, model_id, label, sort_order, is_default)
SELECT c.project_id, 'image', @nb3, '',
  COALESCE(MAX(g.sort_order) + 1, 0),
  COUNT(g.id) = 0
FROM project_generation_config c
LEFT JOIN project_generation_models g
  ON g.project_id = c.project_id AND g.generation_type = 'image'
WHERE c.generation_type = 'image' AND c.is_enabled = 1 AND @nb3 IS NOT NULL
GROUP BY c.project_id
HAVING COALESCE(SUM(g.model_id = @nb3), 0) = 0;
