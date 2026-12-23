import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isBillingConfigured, syncGcpCosts } from "@/lib/gcp-billing";

// POST - Trae los costos desde BigQuery (solo administradores)
export async function POST() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (session.user.role !== "admin") return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });
  if (!isBillingConfigured()) {
    return NextResponse.json({ error: "Falta conectar la facturación de Google en las variables de entorno." }, { status: 400 });
  }
  const result = await syncGcpCosts();
  return result.success
    ? NextResponse.json({ success: true, records: result.records })
    : NextResponse.json({ error: `Google no entregó los costos: ${result.error}` }, { status: 502 });
}
