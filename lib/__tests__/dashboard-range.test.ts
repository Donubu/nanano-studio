import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
import { rangeSql, requestRange } from "@/lib/dashboard-range";

const range = (query: string, fallback = "30") => requestRange(new URLSearchParams(query), fallback, "2026-12-23");

describe("período de las pantallas de Uso", () => {
  it("cuenta días completos, con hoy incluido", () => {
    expect(range("period=1")).toEqual({ from: "2026-12-23", to: "2026-12-23" });
    expect(range("period=30")).toEqual({ from: "2026-11-24", to: "2026-12-23" });
    expect(range("period=all")).toEqual({ from: null, to: "2026-12-23" });
  });

  it("usa el período por defecto si no viene o no existe", () => {
    expect(range("", "all").from).toBeNull();
    expect(range("period=custom")).toEqual(range("period=30"));
  });

  it("las fechas mandan y se validan", () => {
    expect(range("period=30&date_from=2026-11-01&date_to=2026-11-30")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(() => range("date_from=2026-11-01' OR 1=1")).toThrow();
    expect(() => range("date_from=2026-12-01&date_to=2026-11-01")).toThrow();
  });

  it("arma el filtro con parámetros", () => {
    expect(rangeSql("m.created_at", { from: "2026-11-01", to: "2026-11-30" })).toEqual({
      sql: "m.created_at >= ? AND m.created_at < ? + INTERVAL 1 DAY",
      params: ["2026-11-01 00:00:00", "2026-11-30 00:00:00"],
    });
    expect(rangeSql("m.created_at", { from: null, to: "2026-11-30" }).params).toHaveLength(1);
  });
});
