// Registro dinámico de clientes (RFC 7591). Público y sin escribir en la BD:
// ver lib/mcp/oauth-client.ts.
import { NextRequest, NextResponse } from "next/server";
import { createClientId, parseRegistration } from "@/lib/mcp/oauth-client";
import { oauthSecret } from "@/lib/mcp/oauth";

export async function POST(request: NextRequest) {
  const result = parseRegistration(await request.json().catch(() => null));
  if ("error" in result) {
    return NextResponse.json({ error: result.error, error_description: result.description }, { status: 400 });
  }
  return NextResponse.json(
    {
      client_id: createClientId(result.client, oauthSecret()),
      client_name: result.client.name,
      redirect_uris: result.client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
