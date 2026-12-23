import { describe, expect, it } from "vitest";
import { DEFAULT_CALCULATOR_CONFIG as base, parseCalculatorConfig } from "@/lib/calculator-config";

describe("tarifas de la calculadora", () => {
  it("completa lo que falta y descarta claves ajenas", () => {
    expect(parseCalculatorConfig({})).toEqual(base);
    const config = parseCalculatorConfig({ tech_fee: 0, video: { basePlano: 1 }, "finance.available_balance_usd": 7500 });
    expect(config).toEqual({ ...base, tech_fee: 0, video: { ...base.video, basePlano: 1 } });
  });

  it("rechaza valores que romperían un presupuesto", () => {
    for (const bad of [{ tech_fee: -1 }, { tech_fee: "5" }, { video: null }, { video: 3 }, { foto: { retouch: { b: NaN } } }, null, "x"]) {
      expect(parseCalculatorConfig(bad)).toBeNull();
    }
  });
});
