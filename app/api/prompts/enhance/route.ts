// POST /api/prompts/enhance — "Mejorar prompt": completa la idea de la persona.
// Devuelve el texto nuevo; no genera ni guarda nada en la conversación.
import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { lookTexts, splitPrompt, type LookKind } from "@/lib/look";
import { generateJson, type GeminiUsage } from "@/lib/production/gemini-json";
import { accessibleProject } from "@/lib/project-access";

export const maxDuration = 60;

const MODEL = process.env.PROMPT_ENHANCE_MODEL || "gemini-3.8-flash";
const HOURLY_LIMIT = Number(process.env.PROMPT_ENHANCE_HOURLY_CALLS_PER_USER ?? 60);
const MAX_CHARS = 6000;

const SYSTEM = `Eres director de arte en una agencia de publicidad chilena. Reescribes la idea de alguien del equipo como un prompt listo para un modelo que genera imágenes o videos.

Reglas:
- Conserva TODO lo que la persona pidió: sujetos, marcas, cantidades, acciones y lugares. No cambies la idea ni agregues personas, productos, logos ni textos que no pidió.
- Completa solo lo que falta para que se vea bien: acción concreta, entorno, materiales, colores, composición y atmósfera.
- El texto entre comillas y las menciones que empiezan con @ (como @ref1 o @asset2) van idénticos.
- Si vienen opciones de dirección visual, se agregan después por separado: sé coherente con ellas, pero no las repitas ni las contradigas. Si no vienen, no impongas lente ni jerga técnica.
- Si hay imágenes de referencia, no describas cómo es lo que ya muestran: di qué se mantiene y qué cambia según lo que pidió.
- En video, describe qué pasa en orden, en una sola toma, con un ritmo que quepa en pocos segundos.
- Mismo idioma del pedido. En español, tuteo chileno neutro. Un párrafo de 40 a 110 palabras, sin títulos, listas ni palabras de relleno como "obra maestra" o "8K".`;

const SCHEMA = { type: "object", properties: { prompt: { type: "string" } }, required: ["prompt"] };

const literals = (text: string) => [...(text.match(/@[\p{L}\d_]+/gu) ?? []), ...(text.match(/["“][^"”]{1,200}["”]/g) ?? []).map((q) => q.slice(1, -1))];

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const userId = Number(session.user.id);

  const body = await request.json().catch(() => null);
  const kind: LookKind = body?.kind === "video" ? "video" : "image";
  const idea = typeof body?.prompt === "string" ? splitPrompt(body.prompt).prompt.trim() : "";
  if (idea.length < 3) return NextResponse.json({ error: "Escribe primero tu idea, aunque sea corta." }, { status: 400 });
  if (idea.length > MAX_CHARS) return NextResponse.json({ error: "El texto ya es muy largo para mejorarlo." }, { status: 400 });
  const look = Array.isArray(body?.look) ? lookTexts(body.look.filter((x: unknown) => typeof x === "string"), kind) : [];
  const project = await accessibleProject(session.user, Number(body?.projectId));

  if (HOURLY_LIMIT > 0) {
    const [rows] = await pool.execute<RowDataPacket[]>(
      "SELECT COUNT(*) AS n FROM prompt_ai_invocations WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 HOUR",
      [userId],
    );
    if (rows[0].n >= HOURLY_LIMIT) {
      return NextResponse.json({ error: `Llegaste al límite de ${HOURLY_LIMIT} mejoras por hora. Intenta en un rato.` }, { status: 429 });
    }
  }

  const started = Date.now();
  const log = (usage: GeminiUsage | undefined, error?: string) =>
    pool.execute(
      `INSERT INTO prompt_ai_invocations
        (user_id, project_id, kind, model, input_tokens, output_tokens, estimated_cost, duration_ms, success, error_msg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, project?.id ?? null, kind, MODEL, usage?.inputTokens ?? null, usage?.outputTokens ?? null,
        usage ? Number(usage.estimatedCost.toFixed(6)) : null, Date.now() - started, !error, error?.slice(0, 2000) ?? null],
    ).catch((e) => console.error("[prompt-enhance] no se pudo registrar", e));

  try {
    const { data, usage } = await generateJson<{ prompt: string }>({
      model: MODEL,
      systemInstruction: SYSTEM,
      schema: SCHEMA,
      parts: [{
        text: [
          `Es para: ${kind === "video" ? "un video corto" : "una imagen"}.`,
          `Imágenes de referencia: ${body?.hasReferences ? "sí" : "no"}.`,
          `Dirección visual elegida: ${look.length ? look.join("; ") : "ninguna"}.`,
          `Idea:\n${idea}`,
        ].join("\n"),
      }],
      temperature: 0.7,
      maxOutputTokens: 4096,
      operationName: "promptEnhance",
      abortSignal: request.signal,
    });
    const prompt = String(data.prompt ?? "").trim();
    const lost = literals(idea).filter((t) => !prompt.includes(t));
    if (!prompt || lost.length > 0) {
      await log(usage, lost.length ? `Perdió: ${lost.join(", ")}` : "Respuesta vacía");
      return NextResponse.json({ error: "La mejora cambió un texto o una referencia que debía quedar igual. Intenta de nuevo." }, { status: 502 });
    }
    await log(usage);
    return NextResponse.json({ prompt });
  } catch (err) {
    const e = err as Error & { usage?: GeminiUsage };
    await log(e.usage, e.message);
    if (request.signal.aborted) return NextResponse.json({ error: "Pedido cancelado" }, { status: 499 });
    console.error("[prompt-enhance]", e);
    return NextResponse.json({ error: "No se pudo mejorar el prompt. Tu texto sigue igual." }, { status: 502 });
  }
}
