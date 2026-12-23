// OAuth 2.1 del servidor MCP: códigos, tokens y conexiones. El login sigue
// siendo el de Puerto Studio (Google); acá solo se emite un token por usuario
// y aplicación. En la BD quedan únicamente hashes.

import { randomBytes } from "crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "@/lib/db";
import { readClientId, redirectMatches, sha256, verifyPkce, type OAuthClient } from "./oauth-client";

export const MCP_SCOPE = "studio";
const CODE_TTL_S = 5 * 60;
const ACCESS_TTL_S = 60 * 60;
const REFRESH_TTL_DAYS = 90;
// Si el cliente no alcanzó a recibir los tokens nuevos, puede reintentar con
// el refresh anterior durante este rato. Después, reusarlo revoca la conexión.
const REFRESH_GRACE_S = 60;

export interface McpUser {
  id: number;
  email: string;
  name: string | null;
  image: string | null;
  role: string;
  isAdmin: boolean;
  canCreateProjects: boolean;
  hasPersonalSpace: boolean;
  // Puede consultar el uso y los costos de toda la agencia.
  canViewUsage: boolean;
}

export function oauthSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Falta NEXTAUTH_SECRET");
  return secret;
}

export function publicBaseUrl(): string {
  const raw = process.env.NEXTAUTH_URL || process.env.AUTH_URL;
  if (!raw) throw new Error("Falta NEXTAUTH_URL");
  return new URL(raw).origin;
}

export function mcpResourceUrl(): string {
  return `${publicBaseUrl()}/api/mcp`;
}

export interface AuthorizeRequest {
  client: OAuthClient;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}

/**
 * Valida los parámetros de /oauth/authorize. Un cliente o redirect inválidos
 * se muestran en la página: nunca se redirige a una dirección no verificada.
 */
export function readAuthorizeRequest(get: (key: string) => string | null | undefined): { request: AuthorizeRequest } | { error: string } {
  const clientId = get("client_id") ?? "";
  const client = readClientId(clientId, oauthSecret());
  if (!client) return { error: "La aplicación que pide acceso no está registrada. Vuelve a agregar el conector." };
  const redirectUri = get("redirect_uri") ?? "";
  if (!client.redirectUris.some((u) => redirectMatches(u, redirectUri))) {
    return { error: "La dirección de retorno no corresponde a la aplicación registrada." };
  }
  if (get("response_type") !== "code") return { error: "Tipo de respuesta no soportado (se espera code)." };
  const codeChallenge = get("code_challenge") ?? "";
  if (get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return { error: "La aplicación debe usar PKCE con S256." };
  }
  const resource = get("resource");
  if (resource && resource.replace(/\/+$/, "") !== mcpResourceUrl()) {
    return { error: "El recurso pedido no es el servidor MCP de Puerto Studio." };
  }
  return { request: { client, clientId, redirectUri, codeChallenge, state: get("state") ?? "" } };
}

export async function createCode(userId: number, req: AuthorizeRequest): Promise<string> {
  const code = randomBytes(32).toString("base64url");
  await pool.execute("DELETE FROM mcp_oauth_codes WHERE expires_at < NOW()");
  await pool.execute(
    `INSERT INTO mcp_oauth_codes (code_hash, user_id, client_hash, client_name, redirect_uri, code_challenge, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW() + INTERVAL ${CODE_TTL_S} SECOND)`,
    [sha256(code), userId, sha256(req.clientId), req.client.name, req.redirectUri, req.codeChallenge],
  );
  return code;
}

export interface TokenSet {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export class OAuthError extends Error {
  constructor(public code: string, description: string) {
    super(description);
  }
}

function newTokens(): TokenSet {
  return {
    access_token: `psa_${randomBytes(32).toString("base64url")}`,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_S,
    refresh_token: `psr_${randomBytes(32).toString("base64url")}`,
    scope: MCP_SCOPE,
  };
}

export async function exchangeCode(params: { code: string; clientId: string; redirectUri: string; verifier: string }): Promise<TokenSet> {
  interface CodeRow extends RowDataPacket {
    user_id: number;
    client_hash: string;
    client_name: string;
    redirect_uri: string;
    code_challenge: string;
    vigente: number;
  }
  const hash = sha256(params.code);
  const [rows] = await pool.execute<CodeRow[]>(
    "SELECT *, expires_at > NOW() AS vigente FROM mcp_oauth_codes WHERE code_hash = ?",
    [hash],
  );
  // Un solo uso: quien logra borrarlo es quien lo canjea.
  const [del] = await pool.execute<ResultSetHeader>("DELETE FROM mcp_oauth_codes WHERE code_hash = ?", [hash]);
  const row = rows[0];
  if (!row || del.affectedRows !== 1 || !row.vigente) throw new OAuthError("invalid_grant", "Código inválido o vencido");
  if (row.client_hash !== sha256(params.clientId) || row.redirect_uri !== params.redirectUri) {
    throw new OAuthError("invalid_grant", "El código no corresponde a esta aplicación");
  }
  if (!verifyPkce(params.verifier, row.code_challenge)) throw new OAuthError("invalid_grant", "PKCE no coincide");

  const tokens = newTokens();
  await pool.execute(
    `INSERT INTO mcp_oauth_grants (user_id, client_hash, client_name, access_hash, access_expires_at, refresh_hash, refresh_expires_at)
     VALUES (?, ?, ?, ?, NOW() + INTERVAL ${ACCESS_TTL_S} SECOND, ?, NOW() + INTERVAL ${REFRESH_TTL_DAYS} DAY)`,
    [row.user_id, row.client_hash, row.client_name, sha256(tokens.access_token), sha256(tokens.refresh_token)],
  );
  return tokens;
}

export async function refreshTokens(params: { refreshToken: string; clientId: string }): Promise<TokenSet> {
  interface GrantRow extends RowDataPacket {
    id: number;
    client_hash: string;
    refresh_hash: string;
    en_gracia: number | null;
  }
  const hash = sha256(params.refreshToken);
  const [rows] = await pool.execute<GrantRow[]>(
    `SELECT g.id, g.client_hash, g.refresh_hash, g.rotated_at > NOW() - INTERVAL ${REFRESH_GRACE_S} SECOND AS en_gracia
       FROM mcp_oauth_grants g JOIN users u ON u.id = g.user_id
      WHERE (g.refresh_hash = ? OR g.prev_refresh_hash = ?)
        AND g.revoked_at IS NULL AND g.refresh_expires_at > NOW()
        AND u.blocked_at IS NULL AND u.deleted_at IS NULL`,
    [hash, hash],
  );
  const row = rows[0];
  if (!row || row.client_hash !== sha256(params.clientId)) throw new OAuthError("invalid_grant", "Refresh token inválido o vencido");
  if (row.refresh_hash !== hash && !row.en_gracia) {
    // Un refresh ya rotado que reaparece: puede ser robado. Se corta todo.
    await pool.execute("UPDATE mcp_oauth_grants SET revoked_at = NOW() WHERE id = ?", [row.id]);
    throw new OAuthError("invalid_grant", "Refresh token ya usado; la conexión se revocó");
  }
  const tokens = newTokens();
  const [upd] = await pool.execute<ResultSetHeader>(
    `UPDATE mcp_oauth_grants
        SET access_hash = ?, access_expires_at = NOW() + INTERVAL ${ACCESS_TTL_S} SECOND,
            prev_refresh_hash = refresh_hash, refresh_hash = ?, rotated_at = NOW(),
            refresh_expires_at = NOW() + INTERVAL ${REFRESH_TTL_DAYS} DAY
      WHERE id = ? AND refresh_hash = ?`,
    [sha256(tokens.access_token), sha256(tokens.refresh_token), row.id, row.refresh_hash],
  );
  if (upd.affectedRows !== 1) throw new OAuthError("invalid_grant", "El token se renovó en otra petición; reintenta");
  return tokens;
}

export async function revokeToken(token: string): Promise<void> {
  const hash = sha256(token);
  await pool.execute(
    "UPDATE mcp_oauth_grants SET revoked_at = NOW() WHERE revoked_at IS NULL AND (access_hash = ? OR refresh_hash = ?)",
    [hash, hash],
  );
}

/** Usuario dueño del token, o null. Bloqueados y eliminados quedan fuera al instante. */
export async function verifyAccessToken(token: string): Promise<McpUser | null> {
  interface Row extends RowDataPacket {
    grant_id: number;
    id: number;
    email: string;
    name: string | null;
    image: string | null;
    role: string;
    can_create_projects: number;
    has_personal_space: number;
    can_view_usage: number;
  }
  const [rows] = await pool.execute<Row[]>(
    `SELECT g.id AS grant_id, u.id, u.email, u.name, u.image, u.role, u.can_create_projects, u.has_personal_space, u.can_view_usage
       FROM mcp_oauth_grants g JOIN users u ON u.id = g.user_id
      WHERE g.access_hash = ? AND g.revoked_at IS NULL AND g.access_expires_at > NOW()
        AND u.blocked_at IS NULL AND u.deleted_at IS NULL`,
    [sha256(token)],
  );
  const row = rows[0];
  if (!row) return null;
  await pool.execute(
    "UPDATE mcp_oauth_grants SET last_used_at = NOW() WHERE id = ? AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL 1 MINUTE)",
    [row.grant_id],
  );
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    image: row.image,
    role: row.role,
    isAdmin: row.role === "admin",
    canCreateProjects: row.can_create_projects === 1,
    hasPersonalSpace: row.has_personal_space === 1,
    canViewUsage: row.role === "admin" || row.can_view_usage === 1,
  };
}

export interface McpConnection {
  id: number;
  client_name: string;
  created_at: string;
  last_used_at: string | null;
}

export async function listConnections(userId: number): Promise<McpConnection[]> {
  const [rows] = await pool.execute<(McpConnection & RowDataPacket)[]>(
    `SELECT id, client_name, created_at, last_used_at FROM mcp_oauth_grants
      WHERE user_id = ? AND revoked_at IS NULL AND refresh_expires_at > NOW()
      ORDER BY COALESCE(last_used_at, created_at) DESC`,
    [userId],
  );
  return rows;
}

export async function revokeConnection(userId: number, id: number): Promise<boolean> {
  const [res] = await pool.execute<ResultSetHeader>(
    "UPDATE mcp_oauth_grants SET revoked_at = NOW() WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
    [id, userId],
  );
  return res.affectedRows === 1;
}
