-- Migration 142: servidor MCP (conector de Claude).
--
-- mcp_oauth_codes: códigos de autorización de un solo uso (OAuth 2.1 + PKCE).
-- mcp_oauth_grants: una fila por conexión autorizada por un usuario. Los
--   tokens se guardan solo como hash SHA-256 y rotan en la misma fila.
-- mcp_jobs: generaciones pedidas por MCP. Corren en segundo plano en el
--   proceso web y la herramienta "ver_trabajo" las consulta.
-- messages.prompt_message_id: mensaje del usuario que originó el resultado.
--   Con varias generaciones en paralelo en la misma conversación ya no se
--   puede deducir por orden de id. NULL = se deduce como siempre.

CREATE TABLE IF NOT EXISTS mcp_oauth_codes (
  code_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  client_hash CHAR(64) NOT NULL,
  client_name VARCHAR(120) NOT NULL,
  redirect_uri VARCHAR(500) NOT NULL,
  code_challenge VARCHAR(128) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mcp_codes_expires (expires_at)
);

CREATE TABLE IF NOT EXISTS mcp_oauth_grants (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  client_hash CHAR(64) NOT NULL,
  client_name VARCHAR(120) NOT NULL,
  access_hash CHAR(64) NOT NULL,
  access_expires_at DATETIME NOT NULL,
  refresh_hash CHAR(64) NOT NULL,
  prev_refresh_hash CHAR(64) NULL,
  rotated_at DATETIME NULL,
  refresh_expires_at DATETIME NOT NULL,
  last_used_at DATETIME NULL,
  revoked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mcp_grants_access (access_hash),
  UNIQUE KEY uq_mcp_grants_refresh (refresh_hash),
  INDEX idx_mcp_grants_prev_refresh (prev_refresh_hash),
  INDEX idx_mcp_grants_user (user_id, revoked_at)
);

CREATE TABLE IF NOT EXISTS mcp_jobs (
  id CHAR(16) NOT NULL PRIMARY KEY,
  user_id INT NOT NULL,
  conversation_id INT NOT NULL,
  kind VARCHAR(20) NOT NULL,
  status ENUM('running', 'completed', 'error') NOT NULL DEFAULT 'running',
  items JSON NOT NULL,
  heartbeat_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  INDEX idx_mcp_jobs_user (user_id, status, created_at),
  INDEX idx_mcp_jobs_conversation (conversation_id, created_at)
);

ALTER TABLE messages ADD COLUMN prompt_message_id INT NULL DEFAULT NULL;
