// Combinaciones de dirección visual. Se comparten entre los proyectos del mismo cliente.
import { NextRequest, NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { cleanLook } from "@/lib/look";
import { accessibleProject } from "@/lib/project-access";

type Params = { params: Promise<{ id: string }> };

async function open(params: Params["params"]) {
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
  const project = await accessibleProject(session.user, Number((await params).id));
  if (!project) return { error: NextResponse.json({ error: "Proyecto no encontrado" }, { status: 404 }) };
  const scope = project.clientId !== null
    ? { sql: "client_id = ?", value: project.clientId }
    : { sql: "client_id IS NULL AND project_id = ?", value: project.id };
  return { user: session.user, project, scope };
}

export async function GET(_request: NextRequest, { params }: Params) {
  const ctx = await open(params);
  if (ctx.error) return ctx.error;
  const [rows] = await pool.execute<RowDataPacket[]>(
    `SELECT id, name, look, created_by_user_id FROM look_recipes WHERE ${ctx.scope.sql} ORDER BY name`,
    [ctx.scope.value],
  );
  const isAdmin = ctx.user.role === "admin";
  return NextResponse.json(rows.map((r) => ({
    id: r.id,
    name: r.name,
    look: cleanLook(typeof r.look === "string" ? JSON.parse(r.look) : r.look, "video"),
    canDelete: isAdmin || r.created_by_user_id === Number(ctx.user.id),
  })));
}

export async function POST(request: NextRequest, { params }: Params) {
  const ctx = await open(params);
  if (ctx.error) return ctx.error;
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  const look = Array.isArray(body?.look) ? cleanLook(body.look, "video") : [];
  if (!name || look.length === 0) {
    return NextResponse.json({ error: "Ponle nombre y elige al menos una opción." }, { status: 400 });
  }
  const [result] = await pool.execute<ResultSetHeader>(
    "INSERT INTO look_recipes (client_id, project_id, name, look, created_by_user_id) VALUES (?, ?, ?, ?, ?)",
    [ctx.project.clientId, ctx.project.id, name, JSON.stringify(look), Number(ctx.user.id)],
  );
  return NextResponse.json({ id: result.insertId, name, look, canDelete: true });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const ctx = await open(params);
  if (ctx.error) return ctx.error;
  const isAdmin = ctx.user.role === "admin";
  const [result] = await pool.execute<ResultSetHeader>(
    `DELETE FROM look_recipes WHERE id = ? AND ${ctx.scope.sql} ${isAdmin ? "" : "AND created_by_user_id = ?"}`,
    [Number(request.nextUrl.searchParams.get("id")), ctx.scope.value, ...(isAdmin ? [] : [Number(ctx.user.id)])],
  );
  if (result.affectedRows === 0) return NextResponse.json({ error: "Solo quien creó la combinación puede borrarla." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
