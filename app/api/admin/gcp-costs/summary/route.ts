import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requestRange } from "@/lib/dashboard-range";
import { getGoogleCosts, isBillingConfigured } from "@/lib/gcp-billing";
import { AppError } from "@/lib/mcp/app-client";
import { resolveRange, todayInChile } from "@/lib/mcp/usage";

// GET - Costos de Google de un período (solo administradores)
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

    const today = todayInChile();
    const costs = await getGoogleCosts(requestRange(new URL(request.url).searchParams, "30", today), {
      current: resolveRange({ period: "este_mes" }, today),
      previous: resolveRange({ period: "mes_anterior" }, today),
    });
    return NextResponse.json({ configured: isBillingConfigured(), ...costs });
  } catch (error) {
    if (error instanceof AppError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Error al obtener los costos de Google:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
