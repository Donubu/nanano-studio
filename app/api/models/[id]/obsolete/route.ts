import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import pool from "@/lib/db";
import { modelTypeSql } from "@/lib/model-catalog";
import { RowDataPacket, ResultSetHeader } from "mysql2";

// POST - Marcar modelo como obsoleto con reemplazo
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user || session.user.role !== "admin") {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { replacement_model_id } = body;

    // Verify model exists
    const [model] = await pool.execute<RowDataPacket[]>(
      `SELECT id, display_name, is_obsolete, is_default, ${modelTypeSql("models")} AS generation_type FROM models WHERE id = ?`,
      [id]
    );
    if (model.length === 0) {
      return NextResponse.json({ error: "Modelo no encontrado" }, { status: 404 });
    }

    if (model[0].is_obsolete) {
      return NextResponse.json({ error: "El modelo ya está marcado como obsoleto" }, { status: 400 });
    }

    // El predeterminado necesita un reemplazo que tome su lugar
    if (model[0].is_default && !replacement_model_id) {
      return NextResponse.json(
        { error: "Es el modelo predeterminado. Debe seleccionar un modelo de reemplazo." },
        { status: 400 }
      );
    }

    // If replacement provided, verify it exists and is not obsolete
    if (replacement_model_id) {
      const [replacement] = await pool.execute<RowDataPacket[]>(
        `SELECT id, is_obsolete, is_active, ${modelTypeSql("models")} AS generation_type FROM models WHERE id = ?`,
        [replacement_model_id]
      );
      if (replacement.length === 0) {
        return NextResponse.json({ error: "Modelo de reemplazo no encontrado" }, { status: 404 });
      }
      if (replacement[0].is_obsolete) {
        return NextResponse.json({ error: "El modelo de reemplazo no puede ser obsoleto" }, { status: 400 });
      }
      if (Number(replacement_model_id) === Number(id)) {
        return NextResponse.json({ error: "El modelo de reemplazo no puede ser el mismo modelo" }, { status: 400 });
      }

      if (model[0].is_default) {
        if (!replacement[0].is_active || replacement[0].generation_type !== model[0].generation_type) {
          return NextResponse.json({ error: "El reemplazo del predeterminado debe estar activo y ser del mismo tipo" }, { status: 400 });
        }
        await pool.execute<ResultSetHeader>("UPDATE models SET is_default = 1 WHERE id = ?", [replacement_model_id]);
      }
    }

    // Mark model as obsolete and inactive
    await pool.execute<ResultSetHeader>(
      `UPDATE models SET is_obsolete = TRUE, is_active = FALSE, is_default = FALSE, replaced_by_model_id = ?
       WHERE id = ?`,
      [replacement_model_id || null, id]
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error marcando modelo como obsoleto:", error);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 }
    );
  }
}
