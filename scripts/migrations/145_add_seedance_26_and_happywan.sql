-- Migration 145: Seedance 2.6, HappyWan y HappyWan Prime (OpenRouter)
--
-- Precios y límites en lib/openrouter-video-caps.ts; el costo real lo informa
-- OpenRouter por generación, por eso cost_video_per_second = 0.
-- Se agregan al final de la lista de cada proyecto que genera video, sin
-- cambiar el modelo predeterminado. Sigue mandando el permiso por usuario
-- (users.can_use_openrouter): quien no lo tiene, no los ve. Idempotente.

INSERT IGNORE INTO models
  (model_id, display_name, description, supports_video_generation, is_active, cost_video_per_second, api_backend)
VALUES
  ('bytedance/seedance-2.6', 'Seedance 2.6',
   'ByteDance Seedance 2.6 por OpenRouter. Texto, primer/último fotograma o referencias (@ref1, @ref2…). 4-30 s, 720p/1080p/4K, audio opcional.',
   1, 1, 0, 'openrouter'),
  ('alibaba/happywan', 'HappyWan',
   'Alibaba HappyWan por OpenRouter. Texto, primer/último fotograma o referencias (@ref1, @ref2…). 2-45 s, 480p/720p/1080p, audio opcional.',
   1, 1, 0, 'openrouter'),
  ('alibaba/happywan-prime', 'HappyWan Prime',
   'Versión rápida de HappyWan, por OpenRouter. Mismas capacidades, suma 4K.',
   1, 1, 0, 'openrouter');

INSERT INTO project_generation_models (project_id, generation_type, model_id, label, sort_order, is_default)
SELECT c.project_id, 'video', m.id, '',
  COALESCE((SELECT MAX(x.sort_order) FROM project_generation_models x
            WHERE x.project_id = c.project_id AND x.generation_type = 'video'), -1)
    + FIELD(m.model_id, 'bytedance/seedance-2.6', 'alibaba/happywan', 'alibaba/happywan-prime'),
  0
FROM project_generation_config c
JOIN models m ON m.model_id IN ('bytedance/seedance-2.6', 'alibaba/happywan', 'alibaba/happywan-prime')
WHERE c.generation_type = 'video' AND c.is_enabled = 1
  AND NOT EXISTS (
    SELECT 1 FROM project_generation_models g
    WHERE g.project_id = c.project_id AND g.generation_type = 'video' AND g.model_id = m.id
  );
