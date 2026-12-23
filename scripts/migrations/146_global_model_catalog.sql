-- Migration 146: lista global de modelos y autor de cada proyecto
--
-- Todo modelo activo queda disponible en todos los proyectos (lib/model-catalog.ts).
-- El orden y el predeterminado de cada tipo pasan a la tabla models. Los
-- predeterminados son los que ya tenían todos los proyectos. Un modelo nuevo
-- entra al final (sort_order 100). OpenRouter sigue por usuario.

ALTER TABLE models
  ADD COLUMN sort_order INT NOT NULL DEFAULT 100,
  ADD COLUMN is_default TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Predeterminado de su tipo de generacion';

UPDATE models SET is_default = 1
WHERE is_active = 1 AND is_obsolete = 0 AND model_id IN (
  'gemini-3.8-flash', 'gemini-3-pro-image', 'gemini-omni-1.2-flash',
  'gemini-3.1-flash-tts-preview', 'lyria-4'
);

UPDATE models SET sort_order = FIELD(model_id,
  'gemini-3.8-flash', 'models/gemini-3-flash-preview',
  'gemini-3-pro-image', 'gemini-nano-banana-3', 'models/gemini-2.5-flash-image',
  'grok-imagine-image', 'kling-omni-image',
  'imagen-4.0-ultra-generate-001', 'imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001',
  'gemini-omni-1.2-flash', 'veo-3.1-generate-001', 'veo-3.1-fast-generate-001',
  'kling-v3-omni', 'kling-v2-6', 'grok-imagine-video',
  'bytedance/seedance-2.6', 'bytedance/seedance-2.5', 'bytedance/seedance-2.0-fast',
  'alibaba/happywan', 'alibaba/happywan-prime',
  'gemini-3.1-flash-tts-preview', 'chirp3-hd', 'lyria-4')
WHERE FIELD(model_id,
  'gemini-3.8-flash', 'models/gemini-3-flash-preview',
  'gemini-3-pro-image', 'gemini-nano-banana-3', 'models/gemini-2.5-flash-image',
  'grok-imagine-image', 'kling-omni-image',
  'imagen-4.0-ultra-generate-001', 'imagen-4.0-generate-001', 'imagen-4.0-fast-generate-001',
  'gemini-omni-1.2-flash', 'veo-3.1-generate-001', 'veo-3.1-fast-generate-001',
  'kling-v3-omni', 'kling-v2-6', 'grok-imagine-video',
  'bytedance/seedance-2.6', 'bytedance/seedance-2.5', 'bytedance/seedance-2.0-fast',
  'alibaba/happywan', 'alibaba/happywan-prime',
  'gemini-3.1-flash-tts-preview', 'chirp3-hd', 'lyria-4') > 0;

-- Quién creó el proyecto (los anteriores quedan sin dato).
ALTER TABLE projects
  ADD COLUMN created_by_user_id INT NULL,
  ADD CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL;
