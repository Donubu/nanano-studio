-- Migration 149: ayuda al crear (dirección visual y "Mejorar prompt").
--
-- look_recipes: combinaciones de dirección visual (ids de lib/look.ts) guardadas
-- con nombre. Se comparten en todos los proyectos del cliente; si el proyecto no
-- tiene cliente, quedan solo en ese proyecto.
-- prompt_ai_invocations: cada "Mejorar prompt", para sumar su costo y limitar
-- los pedidos por usuario y hora.

CREATE TABLE IF NOT EXISTS look_recipes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  client_id INT NULL,
  project_id INT NULL,
  name VARCHAR(80) NOT NULL,
  look JSON NOT NULL,
  created_by_user_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_look_recipes_client (client_id),
  INDEX idx_look_recipes_project (project_id)
);

CREATE TABLE IF NOT EXISTS prompt_ai_invocations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  project_id INT NULL,
  kind VARCHAR(16) NOT NULL,
  model VARCHAR(128) NOT NULL,
  input_tokens INT NULL,
  output_tokens INT NULL,
  estimated_cost DECIMAL(10, 6) NULL,
  duration_ms INT NULL,
  success BOOLEAN NOT NULL DEFAULT FALSE,
  error_msg TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_prompt_ai_user_created (user_id, created_at),
  INDEX idx_prompt_ai_project_created (project_id, created_at)
);
