import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { parseBody } from "@/lib/api-utils";
import { saveOutcome } from "@/lib/mcp/screen";
import { removeView, saveView } from "@/lib/mcp/view-state";

const schema = z.object({
  tab: z.string().regex(/^[a-z0-9-]{8,40}$/i),
  used: z.boolean().default(false),
  closed: z.boolean().default(false),
  project_id: z.number().int().positive().nullable().default(null),
  conversation_id: z.number().int().positive().nullable().default(null),
  node_ids: z.array(z.string().max(100)).max(50).default([]),
  // Respuesta a un pedido de Claude de abrir algo (lib/mcp/screen.ts).
  screen: z.object({ id: z.string().regex(/^[a-f0-9]{16}$/), outcome: z.enum(["opened", "asked"]) }).optional(),
});

// POST - El navegador avisa qué tiene abierto el usuario (lib/mcp/view-state.ts).
// Los ids no se verifican acá: el MCP comprueba el acceso al leerlos.
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const parsed = await parseBody(request, schema);
  if (parsed.error) return parsed.error;
  const { tab, used, closed, screen, ...view } = parsed.data;
  try {
    if (screen) await saveOutcome(Number(session.user.id), screen.id, screen.outcome);
    if (closed) await removeView(Number(session.user.id), tab);
    else await saveView(Number(session.user.id), tab, view, used);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Error guardando la vista del usuario:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
