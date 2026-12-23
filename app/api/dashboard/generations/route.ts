import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { getCostMultiplier } from "@/lib/cost-calculator";
import { rangeSql, requestRange } from "@/lib/dashboard-range";
import pool from "@/lib/db";
import { AppError } from "@/lib/mcp/app-client";
import { REFERENCE_NOTE, UPLOADED } from "@/lib/mcp/library";
import { generateSlug } from "@/lib/mcp/slug";

type Param = string | number;
type Source = "message" | "topaz_image" | "topaz_video";

const NO_FILE = "COALESCE(NULLIF(m.image_url, ''), NULLIF(m.video_url, ''), NULLIF(m.audio_url, ''), NULLIF(m.music_url, '')) IS NULL";
const FAILED = "(m.status <=> 'error' OR m.content_type <=> 'error')";
const KIND_SQL: Record<string, string> = {
  image: "m.image_url <> ''",
  video: "m.video_url <> ''",
  audio: "m.audio_url <> ''",
  music: "m.music_url <> ''",
  text: `${NO_FILE} AND NOT ${FAILED} AND NOT (m.status <=> 'generating')`,
  failed: `${NO_FILE} AND ${FAILED}`,
};

const JOINS = `
  JOIN conversations c ON c.id = m.conversation_id
  LEFT JOIN projects p ON p.id = c.project_id
  LEFT JOIN clients cl ON cl.id = p.client_id
  LEFT JOIN users u ON u.id = COALESCE(m.user_id, c.user_id)`;
const FROM: Record<Source, string> = {
  message: `FROM messages m ${JOINS} LEFT JOIN messages q ON q.id = m.prompt_message_id`,
  topaz_image: `FROM topaz_edits t JOIN messages m ON m.id = t.message_id ${JOINS}`,
  topaz_video: `FROM topaz_video_edits t JOIN messages m ON m.id = t.message_id ${JOINS}`,
};
const PLACE = `
  c.id AS conversation_id, c.title AS conversation_title, c.generation_type AS conversation_type, c.deleted_at AS conversation_deleted_at,
  p.id AS project_id, p.title AS project_name, cl.id AS client_id, cl.name AS client_name,
  COALESCE(u.name, u.email) AS user_name, m.deleted_at`;

const like = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
const marks = (list: unknown[]) => list.map(() => "?").join(", ");

/** Filtros de una fuente. Son los mismos para la lista, el total y los créditos. */
function conditions(source: Source, params: URLSearchParams): { sql: string; params: Param[] } {
  const where: string[] = [];
  const values: Param[] = [];
  const add = (sql: string, ...list: Param[]) => {
    where.push(sql);
    values.push(...list);
  };
  const type = params.get("type");
  if (source === "message") {
    add("m.role = 'model'");
    if (type && KIND_SQL[type]) add(KIND_SQL[type]);
  } else if (source === "topaz_video") {
    add("t.status = 'completed'");
  }
  const equals: [string, string][] = [
    ["conversation_id", "m.conversation_id"],
    ["project_id", "c.project_id"],
    ["client_id", "p.client_id"],
    ["user_id", "COALESCE(m.user_id, c.user_id)"],
    ["model_id", "COALESCE(m.model_id, c.model_id)"],
  ];
  for (const [name, column] of equals) {
    const id = Number(params.get(name));
    if (id) add(`${column} = ?`, id);
  }
  const origin = params.get("origin");
  if (origin === "canvas" || origin === "full") add("c.generation_type = ?", origin);
  if (origin === "chat") add("c.generation_type NOT IN ('canvas', 'full')");
  if (params.get("include_deleted") !== "true") add("m.deleted_at IS NULL");
  const range = rangeSql(source === "message" ? "m.created_at" : "t.created_at", requestRange(params, "all"));
  add(range.sql, ...range.params);
  const search = params.get("search")?.trim();
  if (search) {
    const text = like(search);
    if (source === "message") add("(c.title LIKE ? OR m.content LIKE ? OR q.content LIKE ? OR u.name LIKE ?)", text, text, text, text);
    else add("(c.title LIKE ? OR u.name LIKE ?)", text, text);
  }
  return { sql: where.join(" AND "), params: values };
}

async function select(sql: string, params: Param[] = []): Promise<RowDataPacket[]> {
  // query y no execute: la cantidad de "?" cambia y LIMIT no acepta números preparados.
  return (await pool.query<RowDataPacket[]>(sql, params))[0];
}

/** Lo que se escribió para pedirlo, sin la nota que agrega la app con las referencias. */
const promptText = (text: unknown) => (typeof text === "string" ? text.split(REFERENCE_NOTE)[0].trim() || null : null);

function kindOf(m: RowDataPacket): string {
  if (m.video_url) return "video";
  if (m.music_url) return "music";
  if (m.audio_url) return "audio";
  if (m.image_url) return "image";
  if (m.status === "error" || m.content_type === "error") return "failed";
  return m.status === "generating" ? "pending" : "text";
}

const place = (r: RowDataPacket) => ({
  conversation: {
    id: r.conversation_id,
    title: r.conversation_title,
    type: r.conversation_type,
    // Sin cliente o archivada, la app no tiene un enlace directo.
    href: r.client_name && r.project_name && !r.conversation_deleted_at ? `/${generateSlug(r.client_name)}/${generateSlug(r.project_name)}/conversation/${r.conversation_id}` : null,
  },
  project: r.project_name,
  client: r.client_name,
  user: r.user_name,
  deleted: Boolean(r.deleted_at),
});

async function messageDetails(ids: number[]) {
  if (!ids.length) return [];
  const rows = await select(
    `SELECT m.id, m.created_at, m.content, m.content_type, m.status, m.thought, m.tokens_input, m.tokens_output, m.estimated_cost,
            m.image_url, m.image_file_size, m.image_size, COALESCE(m.image_aspect_ratio, c.image_aspect_ratio) AS image_aspect_ratio,
            m.video_url, m.video_file_size, m.video_duration, m.video_aspect_ratio, m.audio_url, m.audio_file_size, m.audio_duration,
            m.music_url, m.music_file_size, m.music_duration, mo.display_name AS model_name,
            (SELECT x.content FROM messages x WHERE x.id = COALESCE(m.prompt_message_id,
              (SELECT y.id FROM messages y FORCE INDEX (PRIMARY) WHERE y.id < m.id AND y.conversation_id = m.conversation_id AND y.role = 'user' ORDER BY y.id DESC LIMIT 1))) AS prompt,
            ${PLACE}
     FROM messages m ${JOINS}
     LEFT JOIN models mo ON mo.id = COALESCE(m.model_id, c.model_id)
     WHERE m.id IN (${marks(ids)})`,
    ids,
  );
  const multiplier = getCostMultiplier();
  return rows.map((m) => {
    const kind = kindOf(m);
    const uploaded = String(m.content ?? "").startsWith(UPLOADED);
    const file = ["image", "video", "audio", "music"].includes(kind) ? kind : null;
    return {
      key: `message-${m.id}`,
      kind,
      uploaded,
      createdAt: m.created_at,
      url: file ? m[`${file}_url`] : null,
      fileSize: file ? Number(m[`${file}_file_size`]) || null : null,
      duration: file && file !== "image" ? Number(m[`${file}_duration`]) || null : null,
      format: file === "image" ? [m.image_aspect_ratio, m.image_size].filter(Boolean).join(", ") : file === "video" ? m.video_aspect_ratio : null,
      model: uploaded ? null : m.model_name,
      prompt: uploaded ? null : promptText(m.prompt),
      content: m.content || null,
      thought: m.thought || null,
      tokens: (Number(m.tokens_input) || 0) + (Number(m.tokens_output) || 0),
      cost: (Number(m.estimated_cost) || 0) * multiplier,
      credits: null,
      ...place(m),
    };
  });
}

async function topazDetails(source: "topaz_image" | "topaz_video", ids: number[]) {
  if (!ids.length) return [];
  const video = source === "topaz_video";
  const rows = await select(
    `SELECT t.id, t.created_at, t.original_url, t.result_url, ${video ? "t.model_name" : "t.model AS model_name"}, ${video ? "t.input_duration" : "NULL AS input_duration"},
            t.input_width, t.input_height, t.output_width, t.output_height, t.output_file_size, t.credits_consumed, ${PLACE}
     ${FROM[source]} WHERE t.id IN (${marks(ids)})`,
    ids,
  );
  const size = (w: unknown, h: unknown) => (w && h ? `${w}×${h}` : null);
  return rows.map((t) => ({
    key: `${source}-${t.id}`,
    kind: source,
    uploaded: false,
    createdAt: t.created_at,
    url: t.result_url || t.original_url,
    fileSize: Number(t.output_file_size) || null,
    duration: Number(t.input_duration) || null,
    format: [size(t.input_width, t.input_height), size(t.output_width, t.output_height)].filter(Boolean).join(" a ") || null,
    model: `Topaz ${t.model_name}`,
    prompt: null,
    content: null,
    thought: null,
    tokens: 0,
    cost: 0,
    credits: Number(t.credits_consumed) || 0,
    ...place(t),
  }));
}

// GET - Todo lo generado en la plataforma (solo administradores).
// Filtros: type (image, video, audio, music, text, failed, topaz), origin (chat, full, canvas),
// conversation_id, project_id, client_id, user_id, model_id, search, include_deleted y el período de `requestRange`.
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "Acceso denegado" }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(Math.trunc(Number(searchParams.get("limit"))) || 48, 1), 200);
    const offset = Math.max(Math.trunc(Number(searchParams.get("offset"))) || 0, 0);

    // Topaz no pasa por los modelos del catálogo: con un modelo elegido queda fuera.
    const type = searchParams.get("type");
    const sources: Source[] = [];
    if (type !== "topaz") sources.push("message");
    if ((!type || type === "topaz") && !searchParams.get("model_id")) sources.push("topaz_image", "topaz_video");
    const filters = sources.map((source) => ({ source, ...conditions(source, searchParams) }));
    const totalsOf = (source: Source) => {
      const f = filters.find((x) => x.source === source);
      if (!f) return Promise.resolve([] as RowDataPacket[]);
      return source === "message"
        ? select(
            `SELECT COUNT(*) AS total, SUM(m.estimated_cost) AS cost, SUM(m.image_url <> '') AS images, SUM(m.video_url <> '') AS videos,
                    SUM(m.audio_url <> '') AS audios, SUM(m.music_url <> '') AS songs ${FROM.message} WHERE ${f.sql}`,
            f.params,
          )
        : select(`SELECT COUNT(*) AS total, SUM(t.credits_consumed) AS credits ${FROM[source]} WHERE ${f.sql}`, f.params);
    };

    const [page, [messages], [topazImages], [topazVideos], projects, clients, users, models] = await Promise.all([
      // Primero solo los ids de la página, con las tres fuentes juntas y en orden; el
      // detalle se lee después. Así cualquier página cuesta lo mismo y ninguna queda vacía.
      select(
        `${filters
          .map(({ source, sql }) => `SELECT '${source}' AS source, ${source === "message" ? "m" : "t"}.id AS id, ${source === "message" ? "m" : "t"}.created_at AS at ${FROM[source]} WHERE ${sql}`)
          .join(" UNION ALL ")} ORDER BY at DESC, source, id DESC LIMIT ? OFFSET ?`,
        [...filters.flatMap((f) => f.params), limit, offset],
      ),
      totalsOf("message"),
      totalsOf("topaz_image"),
      totalsOf("topaz_video"),
      select(`SELECT p.id, p.title AS name, p.client_id, cl.name AS client FROM projects p LEFT JOIN clients cl ON cl.id = p.client_id
              WHERE p.status = 'active' ORDER BY cl.name IS NULL, cl.name, p.title`),
      select("SELECT id, name FROM clients ORDER BY name"),
      select("SELECT id, COALESCE(name, email) AS name FROM users WHERE deleted_at IS NULL ORDER BY 2"),
      select("SELECT id, display_name AS name FROM models ORDER BY display_name"),
    ]);

    const idsOf = (source: Source) => page.filter((r) => r.source === source).map((r) => Number(r.id));
    const details = (await Promise.all([messageDetails(idsOf("message")), topazDetails("topaz_image", idsOf("topaz_image")), topazDetails("topaz_video", idsOf("topaz_video"))])).flat();
    const byKey = new Map(details.map((d) => [d.key, d]));
    const n = (value: unknown) => Number(value) || 0;
    const topazCount = n(topazImages?.total) + n(topazVideos?.total);

    return NextResponse.json({
      data: page.map((r) => byKey.get(`${r.source}-${r.id}`)).filter(Boolean),
      total: n(messages?.total) + topazCount,
      limit,
      offset,
      totals: {
        cost: n(messages?.cost) * getCostMultiplier(),
        images: n(messages?.images),
        videos: n(messages?.videos),
        audios: n(messages?.audios),
        songs: n(messages?.songs),
        topaz: topazCount,
        topazCredits: n(topazImages?.credits) + n(topazVideos?.credits),
      },
      filters: { projects, clients, users, models },
    });
  } catch (error) {
    if (error instanceof AppError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Error al obtener generaciones:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
