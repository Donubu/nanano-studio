import { describe, expect, it } from "vitest";
import { LOOK_GROUPS, LOOK_IDS, cleanLook, composePrompt, splitPrompt, toggleLook } from "../look";

describe("dirección visual", () => {
  it("los ids no se repiten y los textos no usan el separador", () => {
    expect(new Set(LOOK_IDS).size).toBe(LOOK_IDS.length);
    for (const o of LOOK_GROUPS.flatMap((g) => g.options)) expect(o.text).not.toMatch(/;|\.$/);
  });
  it("componer y separar es ida y vuelta", () => {
    const look = ["orbita", "contrapicado", "neon", "lluvia", "niebla"];
    const text = composePrompt("Un auto rojo\nen la calle", look, "video");
    expect(text).toContain("\n\nDirección visual: la cámara gira en órbita");
    expect(splitPrompt(text)).toEqual({ prompt: "Un auto rojo\nen la calle", look: cleanLook(look, "video") });
  });
  it("sin opciones no toca el prompt", () => expect(composePrompt("Hola ", [], "image")).toBe("Hola "));
  it("vuelve a componer sin duplicar", () => {
    const once = composePrompt("Un gato", ["neon"], "image");
    expect(composePrompt(once, ["contraluz"], "image")).toBe(composePrompt("Un gato", ["contraluz"], "image"));
  });
  it("en imagen ignora el movimiento de cámara", () => expect(cleanLook(["orbita", "neon"], "image")).toEqual(["neon"]));
  it("un párrafo editado a mano queda como texto", () => {
    const edited = "Un gato\n\nDirección visual: algo mío.";
    expect(splitPrompt(edited)).toEqual({ prompt: edited, look: [] });
  });
  it("reemplaza dentro del grupo y limita los efectos a tres", () => {
    expect(toggleLook(["neon"], "contraluz")).toEqual(["contraluz"]);
    expect(toggleLook(["neon"], "neon")).toEqual([]);
    expect(toggleLook(["niebla", "lluvia", "confeti"], "destello")).toEqual(["lluvia", "confeti", "destello"]);
  });
});
