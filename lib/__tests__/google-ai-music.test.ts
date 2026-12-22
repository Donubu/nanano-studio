import { describe, expect, it } from "vitest";
import { buildLyriaPrompt, readInteractionAudio } from "../google-ai-music";
import { DEFAULT_MUSIC_SETTINGS } from "@/types/music";

const settings = { ...DEFAULT_MUSIC_SETTINGS, prompts: [{ text: "guitarra", weight: 1 }] };

describe("buildLyriaPrompt", () => {
  it("escribe los controles en el prompt e instrumental por defecto", () => {
    const p = buildLyriaPrompt({ ...settings, bpm: 90, density: 0.1, brightness: 0.7, muteDrums: true, scale: "E_FLAT_MAJOR_C_MINOR", duration: 60, prompts: [{ text: "arpa", weight: 0.2 }, { text: "guitarra", weight: 1 }] });
    expect(p.split("\n")[0]).toBe("guitarra");
    for (const t of ["influences of: arpa", "Instrumental only", "90 BPM", "very sparse", "Tone: bright", "No drums", "E flat major or C minor", "60 seconds"]) expect(p).toContain(t);
  });
  it("una pieza corta se pide de 45 s", () => {
    expect(buildLyriaPrompt({ ...settings, duration: 15 })).toContain("45 seconds");
  });
  it("un único prompt con poco peso sigue siendo el principal", () => {
    expect(buildLyriaPrompt({ ...settings, prompts: [{ text: "piano", weight: 0.2 }] })).toMatch(/^piano\n/);
  });
});

describe("readInteractionAudio", () => {
  it("toma el audio del modelo", () => {
    const body = { steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text" }, { type: "audio", data: Buffer.from("mp3").toString("base64") }] }] };
    expect(readInteractionAudio(body).toString()).toBe("mp3");
  });
  it("explica un bloqueo y una respuesta vacía", () => {
    expect(() => readInteractionAudio({ errors: [{ code: "recitation" }] })).toThrow("bloqueó");
    expect(() => readInteractionAudio({})).toThrow("no devolvió audio");
  });
});
