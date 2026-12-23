import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { listenTab } from "@/lib/mcp/screen";

export const dynamic = "force-dynamic";

const PING_MS = 25_000;
// El navegador se reconecta solo: así la sesión se vuelve a revisar.
const MAX_MS = 30 * 60_000;

// GET - Avisos para esta pestaña (SSE): Claude pide abrir algo (lib/mcp/screen.ts).
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const tab = request.nextUrl.searchParams.get("tab") ?? "";
  if (!/^[a-z0-9-]{8,40}$/i.test(tab)) return NextResponse.json({ error: "Pestaña no válida" }, { status: 400 });
  const userId = Number(session.user.id);

  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const unlisten = listenTab(userId, tab, (r) => write(`data: ${JSON.stringify(r)}\n\n`));
      const ping = setInterval(() => write(": ping\n\n"), PING_MS);
      const end = setTimeout(() => stop(), MAX_MS);
      stop = () => {
        stop = () => {};
        clearInterval(ping);
        clearTimeout(end);
        unlisten();
        try {
          controller.close();
        } catch { /* ya estaba cerrada */ }
      };
      request.signal.addEventListener("abort", () => stop());
      write(": ok\n\n");
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "Content-Encoding": "none",
      "X-Accel-Buffering": "no",
    },
  });
}
