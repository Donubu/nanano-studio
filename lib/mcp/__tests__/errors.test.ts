import { describe, expect, it } from "vitest";
import { readableError } from "../errors";

describe("readableError", () => {
  it("saca el mensaje de un JSON anidado", () => {
    const inner = JSON.stringify({ error: { code: 400, message: "Prompt bloqueado" } });
    expect(readableError(JSON.stringify({ error: { message: inner, code: 400 } }))).toBe("Prompt bloqueado");
  });
  it("explica un modelo retirado", () => {
    expect(readableError(JSON.stringify({ error: { message: "models/veo-x is not found for API version v1beta" } }))).toMatch(/^El proveedor ya no ofrece/);
  });
  it("deja igual un texto normal", () => {
    expect(readableError("Se agotó la cuota")).toBe("Se agotó la cuota");
    expect(readableError("{}")).toBe("{}");
  });
});
