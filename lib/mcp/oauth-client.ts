// Clientes OAuth del servidor MCP. El registro dinámico (RFC 7591) es público,
// así que no escribe en la BD: el client_id ES el registro, firmado con HMAC.
// Puro (sin BD) para poder probarlo.

import { createHash, createHmac, timingSafeEqual } from "crypto";

export interface OAuthClient {
  name: string;
  redirectUris: string[];
}

const PREFIX = "ps1";
const MAX_REDIRECT_URIS = 5;
const MAX_URI_CHARS = 500;
const DEFAULT_REDIRECT_HOSTS = ["claude.ai", "claude.com"];
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", `mcp-oauth-client:${secret}`).update(payload).digest("base64url");
}

function parseUri(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * Solo Claude (claude.ai / claude.com) y apps locales (loopback, para Claude
 * Code). Cualquiera puede registrarse con el nombre "Claude": sin esta lista
 * podría recibir el código de un usuario en su propio dominio.
 * MCP_OAUTH_REDIRECT_HOSTS (separados por coma) agrega otros hosts.
 */
export function isAllowedRedirect(raw: string, extraHosts = process.env.MCP_OAUTH_REDIRECT_HOSTS ?? ""): boolean {
  if (raw.length > MAX_URI_CHARS) return false;
  const url = parseUri(raw);
  if (!url || url.username || url.password || url.hash) return false;
  if (LOOPBACK.has(url.hostname)) return url.protocol === "http:";
  const hosts = [...DEFAULT_REDIRECT_HOSTS, ...extraHosts.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)];
  return url.protocol === "https:" && url.port === "" && hosts.includes(url.hostname);
}

/** Igualdad exacta, salvo el puerto en loopback (RFC 8252 §7.3). */
export function redirectMatches(registered: string, requested: string): boolean {
  if (registered === requested) return true;
  const a = parseUri(registered);
  const b = parseUri(requested);
  if (!a || !b || !LOOPBACK.has(a.hostname) || !LOOPBACK.has(b.hostname)) return false;
  return a.protocol === b.protocol && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

export function createClientId(client: OAuthClient, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ n: client.name, r: client.redirectUris })).toString("base64url");
  return `${PREFIX}.${payload}.${signature(payload, secret)}`;
}

export function readClientId(clientId: string, secret: string): OAuthClient | null {
  const [prefix, payload, sig, ...rest] = clientId.split(".");
  if (prefix !== PREFIX || !payload || !sig || rest.length > 0) return null;
  const expected = Buffer.from(signature(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { n: string; r: string[] };
    return { name: data.n, redirectUris: data.r };
  } catch {
    return null;
  }
}

/** Valida el cuerpo del registro dinámico. Devuelve el cliente o el error OAuth. */
export function parseRegistration(body: unknown): { client: OAuthClient } | { error: string; description: string } {
  const b = (body && typeof body === "object" ? body : {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (uris.length === 0 || uris.length > MAX_REDIRECT_URIS) {
    return { error: "invalid_redirect_uri", description: `redirect_uris requiere entre 1 y ${MAX_REDIRECT_URIS} direcciones` };
  }
  const bad = uris.find((u) => !isAllowedRedirect(u));
  if (bad) return { error: "invalid_redirect_uri", description: `redirect_uri no permitida: ${bad.slice(0, 120)}` };
  // Sin caracteres de control ni saltos: el nombre se muestra al autorizar.
  const name = (typeof b.client_name === "string" ? b.client_name : "").replace(/[^\p{L}\p{N} ._()-]/gu, "").trim().slice(0, 60);
  return { client: { name: name || "Aplicación MCP", redirectUris: uris } };
}

/** PKCE S256: SHA-256 del verifier en base64url debe ser el challenge. */
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const computed = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const expected = Buffer.from(challenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}
