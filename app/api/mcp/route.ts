// Servidor MCP (Streamable HTTP, sin sesión). Autenticación: Bearer emitido por
// /api/oauth/token. Ver docs/mcp.md.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { MCP_SCOPE, publicBaseUrl, verifyAccessToken } from "@/lib/mcp/oauth";
import { createMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function unauthorized(hasToken: boolean): Response {
  const parts = ['realm="OAuth"', `resource_metadata="${publicBaseUrl()}/.well-known/oauth-protected-resource/api/mcp"`, `scope="${MCP_SCOPE}"`];
  if (hasToken) parts.push('error="invalid_token"');
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "No autorizado" } },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${parts.join(", ")}` } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) return unauthorized(Boolean(token));
  const server = createMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  return transport.handleRequest(request);
}

// Sin sesión no hay stream del servidor al cliente ni nada que cerrar.
function notAllowed(): Response {
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Método no permitido" } },
    { status: 405, headers: { Allow: "POST" } },
  );
}

export async function GET(request: Request): Promise<Response> {
  // Algunos clientes parten con GET para descubrir la autenticación.
  return request.headers.has("authorization") ? notAllowed() : unauthorized(false);
}

export const DELETE = notAllowed;
