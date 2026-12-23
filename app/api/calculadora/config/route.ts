import { NextRequest, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { auth } from "@/auth";
import { CALCULATOR_KEYS, DEFAULT_CALCULATOR_CONFIG, parseCalculatorConfig } from "@/lib/calculator-config";
import pool from "@/lib/db";

// GET - Tarifas de la calculadora. Solo esas claves: la tabla guarda también el saldo de la agencia.
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

    const [rows] = await pool.query<RowDataPacket[]>("SELECT config_key, config_value FROM budget_config WHERE config_key IN (?)", [[...CALCULATOR_KEYS]]);
    const saved = Object.fromEntries(rows.map((r) => [r.config_key, typeof r.config_value === "string" ? JSON.parse(r.config_value) : r.config_value]));
    return NextResponse.json(parseCalculatorConfig(saved) ?? DEFAULT_CALCULATOR_CONFIG);
  } catch (error) {
    console.error("Error obteniendo config:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}

// PUT - Cambia las tarifas (solo administradores)
export async function PUT(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (session.user.role !== "admin") return NextResponse.json({ error: "Solo administradores" }, { status: 403 });

    const config = parseCalculatorConfig(await request.json().catch(() => null));
    if (!config) return NextResponse.json({ error: "Hay un valor que no es un número válido." }, { status: 400 });
    await pool.query(
      `INSERT INTO budget_config (config_key, config_value, updated_by) VALUES ?
       ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_by = VALUES(updated_by)`,
      [CALCULATOR_KEYS.map((key) => [key, JSON.stringify(config[key]), session.user.id])],
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error actualizando config:", error);
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 });
  }
}
