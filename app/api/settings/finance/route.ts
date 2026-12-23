import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import pool from "@/lib/db";

const KEYS = { balance: "finance.available_balance_usd", rate: "finance.usd_clp_rate" };

const toNumber = (raw: unknown): number | null => {
  const n = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
};

// GET - Saldo cargado y valor del dólar (solo administradores)
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT b.config_key, b.config_value, b.updated_at, COALESCE(u.name, u.email) AS updated_by
       FROM budget_config b LEFT JOIN users u ON u.id = b.updated_by
       WHERE b.config_key IN (?) ORDER BY b.updated_at DESC`,
      [Object.values(KEYS)],
    );
    const value = (key: string) => toNumber(rows.find((r) => r.config_key === key)?.config_value);
    return NextResponse.json({
      available_balance_usd: value(KEYS.balance),
      usd_clp_rate: value(KEYS.rate),
      updated_at: rows[0]?.updated_at ?? null,
      updated_by: rows[0]?.updated_by ?? null,
    });
  } catch (error) {
    console.error("Error leyendo finance settings:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

// PUT - Cambia uno o ambos valores (solo administradores)
export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

    const body = (await request.json().catch(() => null)) ?? {};
    // Se valida todo antes de guardar, para no dejar un valor cambiado y el otro no.
    const values: [string, string, number][] = [];
    if (body.available_balance_usd !== undefined) {
      const n = toNumber(body.available_balance_usd);
      if (n === null || n < 0) return NextResponse.json({ error: "El saldo no es un número válido." }, { status: 400 });
      values.push([KEYS.balance, JSON.stringify(n), Number(session.user.id)]);
    }
    if (body.usd_clp_rate !== undefined) {
      const n = toNumber(body.usd_clp_rate);
      if (n === null || n <= 0) return NextResponse.json({ error: "El valor del dólar tiene que ser mayor que cero." }, { status: 400 });
      values.push([KEYS.rate, JSON.stringify(n), Number(session.user.id)]);
    }
    if (values.length) {
      await pool.query(
        `INSERT INTO budget_config (config_key, config_value, updated_by) VALUES ?
         ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_by = VALUES(updated_by)`,
        [values],
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error guardando finance settings:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
