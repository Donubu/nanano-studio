-- Migration 147: retiro de Imagen 4 (Ultra, normal y Fast) y Grok Imagine Image
--
-- No se necesitan. Los reemplaza Nano Banana 3 en las conversaciones y nodos de
-- canvas que los tenían elegidos. Las filas quedan obsoletas, no se borran: los
-- mensajes ya generados apuntan a ellas. Grok Imagine Video sigue activo.

SET @new := (SELECT id FROM models WHERE model_id = 'gemini-nano-banana-3');

UPDATE conversations c JOIN models m ON m.id = c.model_id
  SET c.model_id = @new
  WHERE @new IS NOT NULL AND m.model_id IN ('imagen-4.0-ultra-generate-001',
    'imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001', 'grok-imagine-image');

UPDATE canvas_nodes n JOIN models m ON m.id = JSON_EXTRACT(n.config, '$.modelId')
  SET n.config = JSON_SET(n.config, '$.modelId', @new)
  WHERE @new IS NOT NULL AND m.model_id IN ('imagen-4.0-ultra-generate-001',
    'imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001', 'grok-imagine-image');

UPDATE models
  SET is_obsolete = TRUE, is_active = FALSE, is_default = 0, replaced_by_model_id = @new
  WHERE @new IS NOT NULL AND model_id IN ('imagen-4.0-ultra-generate-001',
    'imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001', 'grok-imagine-image');
