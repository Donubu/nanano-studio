import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getContainerLogs, isDockerAvailable, listContainers } from "@/lib/docker";

// GET - Contenedores, o los registros de uno (?container=ID&tail=N). Solo administradores.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    if (!isDockerAvailable()) return NextResponse.json({ available: false, containers: [] });

    const container = request.nextUrl.searchParams.get("container");
    if (!container) return NextResponse.json({ available: true, containers: await listContainers() });
    if (!/^[\w.-]+$/.test(container)) return NextResponse.json({ error: "Contenedor inválido" }, { status: 400 });
    const tail = Math.min(Math.max(Math.trunc(Number(request.nextUrl.searchParams.get("tail"))) || 300, 1), 5000);
    return NextResponse.json({ logs: await getContainerLogs(container, tail) });
  } catch (error) {
    console.error("Error al leer los registros de Docker:", error);
    return NextResponse.json({ error: "No se pudieron leer los registros." }, { status: 502 });
  }
}
