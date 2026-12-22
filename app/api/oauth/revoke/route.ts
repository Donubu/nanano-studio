// Revocación (RFC 7009): responde 200 aunque el token no exista.
import { NextRequest, NextResponse } from "next/server";
import { revokeToken } from "@/lib/mcp/oauth";

export async function POST(request: NextRequest) {
  const token = new URLSearchParams(await request.text()).get("token");
  if (token) await revokeToken(token);
  return new NextResponse(null, { status: 200 });
}
