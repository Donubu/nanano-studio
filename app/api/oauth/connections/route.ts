// Conexiones de Claude del usuario (página /conectar).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { listConnections, revokeConnection } from "@/lib/mcp/oauth";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  return NextResponse.json({ connections: await listConnections(Number(session.user.id)) });
}

export async function DELETE(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id inválido" }, { status: 400 });
  const ok = await revokeConnection(Number(session.user.id), id);
  return ok ? NextResponse.json({ ok }) : NextResponse.json({ error: "Conexión no encontrada" }, { status: 404 });
}
