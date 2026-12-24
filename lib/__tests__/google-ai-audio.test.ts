import { describe, expect, it } from "vitest";
import { buildTtsPrompt, noAudioMessage } from "@/lib/google-ai-audio";

describe("buildTtsPrompt", () => {
  it("sin dirección manda el texto tal cual", () => {
    expect(buildTtsPrompt("Hola")).toBe("Hola");
    expect(buildTtsPrompt("Hola", "  ")).toBe("Hola");
  });

  it("con dirección la separa del texto con rótulos", () => {
    const prompt = buildTtsPrompt("[happy] Hola", "Narrador UGC.");
    expect(prompt).toContain("Dirección: Narrador UGC.\n\n");
    expect(prompt.endsWith("Texto:\n[happy] Hola")).toBe(true);
  });
});

describe("noAudioMessage", () => {
  it("informa el motivo del bloqueo", () => {
    expect(noAudioMessage({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } })).toContain("PROHIBITED_CONTENT");
  });

  it("informa el finishReason o queda genérico", () => {
    expect(noAudioMessage({ candidates: [{ finishReason: "OTHER" }] })).toContain("(OTHER)");
    expect(noAudioMessage({})).toBe("Google no devolvió audio. Intenta de nuevo.");
  });
});
