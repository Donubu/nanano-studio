// Tarifas de la Calculadora IA (tabla `budget_config`). Porcentajes como fracción: 0,2 = 20%.

export interface CalculatorConfig {
  tech_fee: number;
  video: { basePlano: number; lipSync: number; training: number; complejo: number; adaptacion: number; reduccion: number };
  foto: { baseImagen: number; training: number; capas: number; upscale: number; retouch: { b: number; m: number; c: number } };
}

export const DEFAULT_CALCULATOR_CONFIG: CalculatorConfig = {
  tech_fee: 0.05,
  video: { basePlano: 300000, lipSync: 0.2, training: 0.15, complejo: 0.1, adaptacion: 0.1, reduccion: 0.1 },
  foto: { baseImagen: 100000, training: 1, capas: 0.5, upscale: 100000, retouch: { b: 50000, m: 100000, c: 200000 } },
};

/** Claves de `budget_config` que son de la calculadora; la tabla guarda también el saldo de la agencia. */
export const CALCULATOR_KEYS = ["tech_fee", "video", "foto"] as const;

function fill<T>(base: T, value: unknown): T | null {
  if (typeof base === "number") {
    if (value === undefined) return base;
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? (value as T) : null;
  }
  if (value !== undefined && (typeof value !== "object" || value === null)) return null;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(base as object)) {
    const filled = fill(child, (value as Record<string, unknown> | undefined)?.[key]);
    if (filled === null) return null;
    result[key] = filled;
  }
  return result as T;
}

/** Completa lo que falte con los valores de fábrica; null si algún valor no es un número válido. */
export const parseCalculatorConfig = (value: unknown): CalculatorConfig | null => fill(DEFAULT_CALCULATOR_CONFIG, value);
