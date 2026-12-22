// Respuesta del formulario de /oauth/authorize (Permitir / Cancelar).
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createCode, publicBaseUrl, readAuthorizeRequest } from "@/lib/mcp/oauth";

export async function POST(request: NextRequest) {
  // Solo desde nuestra propia página: otra web no puede aprobar por el usuario.
  if (request.headers.get("origin") !== publicBaseUrl()) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const form = await request.formData();
  const field = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v : null;
  };
  const parsed = readAuthorizeRequest(field);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const target = new URL(parsed.request.redirectUri);
  if (field("decision") === "allow") {
    target.searchParams.set("code", await createCode(Number(session.user.id), parsed.request));
  } else {
    target.searchParams.set("error", "access_denied");
  }
  if (parsed.request.state) target.searchParams.set("state", parsed.request.state);
  target.searchParams.set("iss", publicBaseUrl());
  return NextResponse.redirect(target, 303);
}
