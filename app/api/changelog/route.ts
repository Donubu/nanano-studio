import { NextRequest, NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { parseChangelog } from "@/lib/changelog-input";
import pool from "@/lib/db";

// GET - Todas las novedades y cuántas personas las vieron (solo administradores)
export async function GET() {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const [[rows], [people]] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT c.id, c.version, c.title, c.content, c.image_url, c.published_at,
              (SELECT COUNT(*) FROM user_changelog_seen s JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL WHERE s.changelog_id = c.id) AS seen_count
       FROM changelogs c ORDER BY c.published_at DESC, c.id DESC`,
    ),
    pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM users WHERE deleted_at IS NULL"),
  ]);
  return NextResponse.json({ changelogs: rows, people: Number(people[0].n) });
}

// POST - Publica una novedad: cada persona la ve al entrar (solo administradores)
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const input = parseChangelog(await request.json().catch(() => null));
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400 });
  try {
    const [result] = await pool.query<ResultSetHeader>("INSERT INTO changelogs (version, title, content, image_url) VALUES (?, ?, ?, ?)", [
      input.version, input.title, input.content, input.image_url ?? null,
    ]);
    return NextResponse.json({ id: result.insertId });
  } catch (error) {
    return changelogError(error, input.version);
  }
}

function changelogError(error: unknown, version: string) {
  if ((error as { code?: string }).code === "ER_DUP_ENTRY") {
    return NextResponse.json({ error: `Ya hay una novedad con la versión ${version}. Edítala o usa otro número.` }, { status: 409 });
  }
  console.error("Error al guardar la novedad:", error);
  return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
}
