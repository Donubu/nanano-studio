import { describe, it, expect } from "vitest";
import { isNanoBananaModelId, rejectsMaxOutputTokens } from "../image-model-family";

describe("isNanoBananaModelId", () => {
  it("reconoce los modelos de imagen nativos de Gemini", () => {
    for (const id of [
      "gemini-nano-banana-3",
      "gemini-nano-banana-2.1",
      "gemini-3-pro-image-preview",
      "gemini-3-pro-image",
      "gemini-3.1-flash-image-preview",
      "gemini-3.1-flash-image",
      "gemini-3.1-flash-lite-image",
      "models/gemini-2.5-flash-image",
    ]) {
      expect(isNanoBananaModelId(id), id).toBe(true);
    }
  });

  it("no confunde Imagen, Grok, Kling ni modelos de texto", () => {
    for (const id of [
      "imagen-4.0-ultra-generate-001",
      "grok-imagine-image",
      "kling-omni-image",
      "gemini-3.8-flash",
      "gemini-omni-1.2-flash",
      "",
      null,
      undefined,
    ]) {
      expect(isNanoBananaModelId(id), String(id)).toBe(false);
    }
  });
});

describe("rejectsMaxOutputTokens", () => {
  it("solo Nano Banana 3 en adelante", () => {
    expect(rejectsMaxOutputTokens("gemini-nano-banana-3")).toBe(true);
    expect(rejectsMaxOutputTokens("gemini-nano-banana-2.1")).toBe(false);
    expect(rejectsMaxOutputTokens("gemini-3-pro-image-preview")).toBe(false);
    expect(rejectsMaxOutputTokens("gemini-3.8-flash")).toBe(false);
  });
});
