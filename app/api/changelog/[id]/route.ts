import { NextRequest, NextResponse } from "next/server";
import type { ResultSetHeader } from "mysql2";
import { auth } from "@/auth";
import { parseChangelog } from "@/lib/changelog-input";
import pool from "@/lib/db";

type Context = { params: Promise<{ id: string }> };

// PUT - Corrige una novedad. Quien ya la vio no la vuelve a ver.
export async function PUT(request: NextRequest, { params }: Context) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const input = parseChangelog(await request.json().catch(() => null));
  if (typeof input === "string") return NextResponse.json({ error: input }, { status: 400 });
  try {
    const image = input.image_url !== undefined;
    const [result] = await pool.query<ResultSetHeader>(
      `UPDATE changelogs SET version = ?, title = ?, content = ?${image ? ", image_url = ?" : ""} WHERE id = ?`,
      [input.version, input.title, input.content, ...(image ? [input.image_url] : []), id],
    );
    if (!result.affectedRows) return NextResponse.json({ error: "Esta novedad ya no existe." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") {
      return NextResponse.json({ error: `Ya hay una novedad con la versión ${input.version}.` }, { status: 409 });
    }
    console.error("Error al guardar la novedad:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

// DELETE - Borra una novedad y quién la vio (en cascada)
export async function DELETE(_request: NextRequest, { params }: Context) {
  const session = await auth();
  if (!session?.user || session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  await pool.query("DELETE FROM changelogs WHERE id = ?", [id]);
  return NextResponse.json({ ok: true });
}
