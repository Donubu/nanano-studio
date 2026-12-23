import { describe, expect, it } from "vitest";
import { resultOnly } from "../canvas-result";

describe("resultOnly", () => {
  it("guarda el resultado y conserva lo que cambió la otra persona", () => {
    const r = resultOnly(
      { id: "n", status: "completed", output_url: "u", label: "viejo", position: { x: 1, y: 1 }, config: { prompt: "viejo", outputHistory: [1, 2] } },
      { prompt: "nuevo", outputHistory: [1], collapsed: true },
    );
    expect(r).toEqual({ id: "n", status: "completed", output_url: "u", config: { prompt: "nuevo", outputHistory: [1, 2], collapsed: true } });
  });

  it("un error también se guarda, sin tocar la configuración", () => {
    expect(resultOnly({ id: "n", status: "error", error_message: "x" }, { prompt: "p" })).toEqual({ id: "n", status: "error", error_message: "x" });
  });

  it("mover o editar no es un resultado", () => {
    expect(resultOnly({ id: "n", position: { x: 1, y: 1 } }, {})).toBeNull();
    expect(resultOnly({ id: "n", label: "a", config: { prompt: "b" } }, {})).toBeNull();
    expect(resultOnly({ id: "n", status: "idle" }, {})).toBeNull();
  });
});
