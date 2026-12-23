import { describe, expect, it } from "vitest";
import { breakdown, change, describeTotals, matchFilter, previousRange, readableTime, resolveScope, resolveRange, todayInChile, totalsOf, usageNotes, type UsageNames, type UsageRow } from "../usage";

const row = (r: Partial<UsageRow>): UsageRow => ({
  project_id: 1, client_id: 1, user_id: 1, model_id: 1, kind: "imagen", date: null,
  results: 0, failed: 0, no_cost: 0, guessed_model: 0, video_s: 0, audio_s: 0, music_s: 0, cost: 0, ...r,
});
const names: UsageNames = {
  cliente: new Map([[1, "Lipigas"], [2, "UNO"]]),
  proyecto: new Map([[1, "Lipigas › GNL"]]),
  usuario: new Map([[1, "Ana"], [2, "Beto"]]),
  modelo: new Map([[1, "Nano Banana 3"]]),
};

describe("períodos", () => {
  it("resuelve los que tienen nombre", () => {
    const today = "2026-03-15";
    expect(resolveRange({}, today)).toEqual({ from: "2026-02-14", to: today });
    expect(resolveRange({ period: "mes_anterior" }, today)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolveRange({ period: "mes_anterior" }, "2026-01-10")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolveRange({ period: "todo" }, today)).toEqual({ from: null, to: today });
  });

  it("las fechas mandan sobre el período y se validan", () => {
    expect(resolveRange({ period: "hoy", from: "2026-01-01", to: "2026-01-31" }, "2026-03-15")).toEqual({ from: "2026-01-01", to: "2026-01-31" });
    expect(() => resolveRange({ from: "2026-02-31" }, "2026-03-15")).toThrow("no es una fecha válida");
    expect(() => resolveRange({ from: "2026-03-01", to: "2026-02-01" }, "2026-03-15")).toThrow("posterior");
  });

  it("el tramo anterior dura lo mismo y termina el día antes", () => {
    expect(previousRange({ from: "2026-03-01", to: "2026-03-10" })).toEqual({ from: "2026-02-19", to: "2026-02-28" });
    expect(previousRange({ from: null, to: "2026-03-10" })).toBeNull();
  });

  it("hoy es el día de Chile, no el UTC", () => {
    expect(todayInChile(new Date("2026-12-24T01:30:00Z"))).toBe("2026-12-23");
  });
});

describe("totales y rankings", () => {
  const rows = [
    row({ results: 10, cost: 1, user_id: 1 }),
    row({ kind: "video", results: 2, video_s: 90, cost: 9, client_id: 2, user_id: 2 }),
    row({ kind: "texto", results: 5, cost: 0.1 }),
    row({ kind: "error", failed: 3 }),
  ];

  it("los textos y los fallidos no cuentan como piezas", () => {
    expect(describeTotals(totalsOf(rows))).toEqual({
      piezas: 12, costo_usd: 10.1, imagenes: 10, videos: 2, segundos_video: 90, tiempo_video: "1 min 30 s", respuestas_de_texto: 5, intentos_fallidos: 3,
    });
  });

  it("ordena por costo o por la métrica pedida, y resume lo que no muestra", () => {
    const byCost = breakdown(rows, names, { by: ["cliente"], limit: 1 });
    expect(byCost.grupos.map((g) => (g as Record<string, unknown>).cliente)).toEqual(["UNO"]);
    expect(byCost.resto).toMatchObject({ grupos: 1, piezas: 10, costo_usd: 1.1 });
    const byPieces = breakdown(rows, names, { by: ["usuario"], sort: "piezas", limit: 5 });
    expect(byPieces.grupos[0]).toMatchObject({ usuario: "Ana", piezas: 10, porcentaje_piezas: 83.3 });
  });

  it("una serie en el tiempo va en orden y conserva lo más reciente", () => {
    const series = ["2026-03", "2026-01", "2026-02"].map((date, i) => row({ date, results: 1, cost: i }));
    expect(breakdown(series, names, { by: ["mes"], limit: 2 }).grupos.map((g) => (g as Record<string, unknown>).mes)).toEqual(["2026-02", "2026-03"]);
  });

  it("al cortar una serie con dos dimensiones deja lo más caro de la fecha más reciente", () => {
    const two = [
      row({ date: "2026-02", results: 1, cost: 50 }),
      row({ date: "2026-03", kind: "audio", results: 1, cost: 1 }),
      row({ date: "2026-03", kind: "video", results: 1, cost: 9 }),
    ];
    expect(breakdown(two, names, { by: ["mes", "tipo"], limit: 1 }).grupos).toMatchObject([{ mes: "2026-03", tipo: "video" }]);
  });

  it("nombra lo que no tiene dueño o ya no existe", () => {
    const g = breakdown([row({ client_id: null, results: 1 }), row({ client_id: 99, results: 1 })], names, { by: ["cliente"], limit: 5 }).grupos;
    expect(g.map((x) => (x as Record<string, unknown>).cliente).sort()).toEqual(["Sin cliente", "cliente 99 (eliminado)"]);
  });

  it("avisa los datos incompletos", () => {
    const partial = [row({ results: 4, no_cost: 2, guessed_model: 3 })];
    expect(usageNotes(partial, true)).toHaveLength(2);
    expect(usageNotes(partial, false)).toHaveLength(1);
  });

  it("tiempos y variación", () => {
    expect([readableTime(45), readableTime(120), readableTime(15900)]).toEqual(["45 s", "2 min", "4 h 25 min"]);
    expect([change(15, 10), change(5, 0)]).toEqual([50, null]);
  });
});

describe("matchFilter", () => {
  const models = [
    { id: 1, names: ["Nano Banana Pro"], label: "Nano Banana Pro" },
    { id: 2, names: ["Nano Banana 3"], label: "Nano Banana 3" },
    { id: 3, names: ["VEO 3.1 Fast"], label: "VEO 3.1 Fast" },
  ];
  it("un nombre general suma todas las versiones y uno exacto solo esa", () => {
    expect(matchFilter(models, "nano banana", "modelo").map((m) => m.id)).toEqual([1, 2]);
    expect(matchFilter(models, "nano banana pro", "modelo").map((m) => m.id)).toEqual([1]);
    expect(matchFilter(models, 3, "modelo").map((m) => m.id)).toEqual([3]);
    expect(() => matchFilter(models, "sora", "modelo")).toThrow("Opciones");
  });

  it("una palabra completa gana al comienzo de otra", () => {
    const users = [{ id: 1, names: ["Martin Vega"], label: "Martin Vega" }, { id: 2, names: ["Carolina Martínez"], label: "Carolina Martínez" }];
    expect(matchFilter(users, "martin", "usuario").map((u) => u.id)).toEqual([1]);
    expect(matchFilter(users, "caro", "usuario").map((u) => u.id)).toEqual([2]);
  });

  it("acepta listas y avisa si el nombre exacto deja fuera a otros parecidos", () => {
    const dir = { cliente: [], proyecto: [], usuario: [], modelo: [...models, { id: 4, names: ["Nano Banana"], label: "Nano Banana" }] };
    const exact = resolveScope(dir, { model: "nano banana" });
    expect(exact.scope.ids.modelo).toEqual([4]);
    expect(exact.notes[0]).toContain("Nano Banana Pro, Nano Banana 3");
    const list = resolveScope(dir, { model: ["nano banana", "nano banana pro", "nano banana 3"] });
    expect(list.scope.ids.modelo).toEqual([4, 1, 2]);
    expect(list.notes).toEqual([]);
  });
});
