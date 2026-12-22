// Canje de código y renovación de tokens (clientes públicos con PKCE).
import { NextRequest, NextResponse } from "next/server";
import { OAuthError, exchangeCode, refreshTokens } from "@/lib/mcp/oauth";

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" };

export async function POST(request: NextRequest) {
  try {
    const form = new URLSearchParams(await request.text());
    const need = (key: string) => {
      const v = form.get(key);
      if (!v) throw new OAuthError("invalid_request", `Falta ${key}`);
      return v;
    };
    const grant = need("grant_type");
    if (grant === "authorization_code") {
      const tokens = await exchangeCode({
        code: need("code"),
        clientId: need("client_id"),
        redirectUri: need("redirect_uri"),
        verifier: need("code_verifier"),
      });
      return NextResponse.json(tokens, { headers: NO_STORE });
    }
    if (grant === "refresh_token") {
      const tokens = await refreshTokens({ refreshToken: need("refresh_token"), clientId: need("client_id") });
      return NextResponse.json(tokens, { headers: NO_STORE });
    }
    throw new OAuthError("unsupported_grant_type", "Solo authorization_code y refresh_token");
  } catch (err) {
    if (err instanceof OAuthError) {
      return NextResponse.json({ error: err.code, error_description: err.message }, { status: 400, headers: NO_STORE });
    }
    console.error("[MCP OAuth] Error emitiendo tokens:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
