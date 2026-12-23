import { describe, expect, it } from "vitest";
import { buildReport, sumCells, weekYear, weeksOf, type UsageRow } from "@/lib/weekly-report";

const row = (r: Partial<UsageRow>): UsageRow => ({
  week: "2026-01-05", clientId: 1, client: "Uno", internal: false, projectId: 10, project: "P", userId: 5, user: "Ana", kind: "image", cost: 1, count: 1, ...r,
});

describe("semanas del año", () => {
  it("cada semana pertenece a un solo año", () => {
    const y2025 = weeksOf(2025, "2027-06-01");
    const y2026 = weeksOf(2026, "2027-06-01");
    expect(y2025.at(-1)).toEqual({ index: 52, start: "2025-12-22", end: "2025-12-28" });
    expect(y2026[0]).toEqual({ index: 1, start: "2025-12-29", end: "2026-01-04" });
    expect(y2026).toHaveLength(53);
    expect(weekYear("2025-12-30")).toBe(2026);
    expect(weekYear("2027-01-02")).toBe(2026);
  });

  it("llega hasta la semana de hoy", () => {
    expect(weeksOf(2026, "2026-12-23").at(-1)).toEqual({ index: 52, start: "2026-12-21", end: "2026-12-27" });
    expect(weeksOf(2028, "2026-12-23")).toEqual([]);
  });
});

describe("reporte semanal", () => {
  const weeks = weeksOf(2026, "2026-01-20");
  const usage = [
    row({ cost: 3, count: 2 }),
    row({ cost: 1, kind: "video", clientId: 2, client: "Dos", projectId: 20, userId: 6, user: "Beto" }),
    row({ cost: 0, kind: "failed", count: 4 }),
    row({ week: "2026-01-12", cost: 2, kind: "text", clientId: null, client: null, projectId: null, project: null }),
    row({ week: "2025-06-02", cost: 99 }),
  ];
  const report = buildReport(2026, weeks, usage, new Map([["2026-01-05", 8], ["2026-01-12", 1], ["2026-01-19", 5]]));

  it("reparte la infraestructura de cada semana según lo generado", () => {
    const [one, two, none] = report.clients;
    expect(one.weeks["2026-01-05"].cost).toBe(9); // 3 + 3/4 de 8
    expect(two.total.cost).toBe(3); // 1 + 1/4 de 8
    expect(none).toMatchObject({ id: 0, name: "Sin cliente", total: { cost: 3 } });
  });

  it("no pierde la infraestructura de semanas sin generaciones", () => {
    expect(report.totals).toEqual({ generation: 6, infra: 9, total: 15 });
    expect(report.unassignedInfra).toBe(5);
  });

  it("los tres desgloses suman lo mismo y las fallidas no son piezas", () => {
    for (const rows of [report.clients, report.projects, report.users]) {
      const sum = sumCells(rows.map((r) => r.total));
      expect(sum.cost).toBeCloseTo(15);
      expect(sum.pieces).toEqual({ image: 2, video: 1, text: 1 });
    }
    expect(report.averages.image).toEqual({ count: 2, total: 7.5, average: 3.75 }); // 3 + 9 × 3/6;
    expect(report.averages.music.average).toBe(0);
  });
});
