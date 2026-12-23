import { describe, expect, it } from "vitest";
import { resultsOfPrompts, searchWords } from "../library";
import { parseFps, videoSettings } from "../topaz";

describe("searchWords", () => {
  it("quita conectores y signos, sin repetir", () => {
    expect(searchWords("la foto de un Faro, ¿de noche? faro")).toEqual(["foto", "faro", "noche"]);
  });
  it("si solo hay conectores, los usa", () => {
    expect(searchWords("para que")).toEqual(["para", "que"]);
    expect(searchWords("  ")).toEqual([]);
  });
});

describe("resultsOfPrompts", () => {
  const prompts = [{ id: 10, conversation_id: 1 }, { id: 20, conversation_id: 1 }, { id: 15, conversation_id: 2 }];
  const result = (id: number, conversation_id: number, prompt_message_id: number | null = null) => ({ id, conversation_id, prompt_message_id });
  it("toma el último prompt anterior de la misma conversación", () => {
    const results = [result(11, 1), result(12, 1), result(21, 1), result(16, 2), result(5, 1)];
    expect(resultsOfPrompts(results, prompts, new Set([10]))).toEqual([11, 12]);
    expect(resultsOfPrompts(results, prompts, new Set([20, 15]))).toEqual([21, 16]);
  });
  it("manda el prompt guardado en el resultado (varios en paralelo)", () => {
    expect(resultsOfPrompts([result(21, 1, 10)], prompts, new Set([10]))).toEqual([21]);
    expect(resultsOfPrompts([result(21, 1, 10)], prompts, new Set([20]))).toEqual([]);
  });
});

describe("Topaz", () => {
  it("elige modelo según lo pedido", () => {
    expect(videoSettings({})).toEqual({ model: "prob-4", parameters: { scaleFactor: 2 } });
    expect(videoSettings({ slowmo: 4 })).toEqual({ model: "apo-8", parameters: { slowmoFactor: 4 } });
    expect(videoSettings({ scale: 4, model: "rhea" }).model).toBe("rhea-1");
  });
  it("rechaza lo que el modelo no hace", () => {
    expect(() => videoSettings({ scale: 2, slowmo: 2 })).toThrow("pasos separados");
    expect(() => videoSettings({ scale: 3 })).toThrow("2 o 4");
    expect(() => videoSettings({ slowmo: 2, model: "proteus" })).toThrow("no hace cámara lenta");
    expect(() => videoSettings({ model: "sora" })).toThrow("Opciones");
  });
  it("lee los cuadros por segundo", () => {
    expect(parseFps("24000/1001")).toBe(23.976);
    expect(parseFps("0/0")).toBeNull();
  });
});
