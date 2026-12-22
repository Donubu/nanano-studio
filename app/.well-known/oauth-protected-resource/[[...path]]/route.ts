// Metadata del recurso protegido (RFC 9728): le dice a Claude dónde autorizar.
import { NextResponse } from "next/server";
import { MCP_SCOPE, mcpResourceUrl, publicBaseUrl } from "@/lib/mcp/oauth";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      resource: mcpResourceUrl(),
      authorization_servers: [publicBaseUrl()],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ["header"],
      resource_name: "Puerto Studio",
    },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
