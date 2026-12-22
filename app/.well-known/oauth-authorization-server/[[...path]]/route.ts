// Metadata del servidor de autorización (RFC 8414).
import { NextResponse } from "next/server";
import { MCP_SCOPE, publicBaseUrl } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  const base = publicBaseUrl();
  return NextResponse.json(
    {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/token`,
      registration_endpoint: `${base}/api/oauth/register`,
      revocation_endpoint: `${base}/api/oauth/revoke`,
      scopes_supported: [MCP_SCOPE],
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      authorization_response_iss_parameter_supported: true,
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
