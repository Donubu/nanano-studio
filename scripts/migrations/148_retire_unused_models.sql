-- Migration 148: retiro de modelos sin uso, elegidos por el equipo
--
-- Mismo efecto que "Marcar obsoleto" en /dashboard/models: las conversaciones
-- y nodos de canvas que los tenían elegidos pasan al reemplazo. Las filas no se
-- borran (los mensajes ya generados apuntan a ellas). Match por slug, no por id.

CREATE TEMPORARY TABLE retire_map (
  old_id INT PRIMARY KEY,
  new_id INT NOT NULL
);

INSERT INTO retire_map (old_id, new_id)
SELECT o.id, n.id
FROM models o
JOIN models n ON n.model_id = CASE o.model_id
  WHEN 'models/gemini-3-flash-preview' THEN 'gemini-3.8-flash'
  WHEN 'kling-omni-image' THEN 'gemini-nano-banana-3'
  WHEN 'kling-v2-6' THEN 'kling-v3-omni'
  WHEN 'grok-imagine-video' THEN 'gemini-omni-1.2-flash'
  WHEN 'bytedance/seedance-2.5' THEN 'bytedance/seedance-2.6'
  WHEN 'bytedance/seedance-2.0-fast' THEN 'bytedance/seedance-2.6'
END;

UPDATE conversations c JOIN retire_map r ON r.old_id = c.model_id
  SET c.model_id = r.new_id;

UPDATE canvas_nodes n JOIN retire_map r ON r.old_id = JSON_EXTRACT(n.config, '$.modelId')
  SET n.config = JSON_SET(n.config, '$.modelId', r.new_id);

UPDATE models m JOIN retire_map r ON r.old_id = m.id
  SET m.is_obsolete = TRUE, m.is_active = FALSE, m.is_default = 0, m.replaced_by_model_id = r.new_id;

DROP TEMPORARY TABLE retire_map;
