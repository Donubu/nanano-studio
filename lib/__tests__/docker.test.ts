import { describe, expect, it } from "vitest";
import { joinLogFrames } from "@/lib/docker";

const frame = (content: Buffer, type = 1) => {
  const head = Buffer.alloc(8);
  head[0] = type;
  head.writeUInt32BE(content.length, 4);
  return Buffer.concat([head, content]);
};

describe("registros de Docker", () => {
  it("junta bloques largos y con acentos sin dejar encabezados", () => {
    const long = `${"ñ".repeat(200)}\n`;
    expect(joinLogFrames(Buffer.concat([frame(Buffer.from(long)), frame(Buffer.from("falló\n"), 2)]))).toBe(`${long}falló\n`);
  });

  it("une un acento partido entre dos bloques", () => {
    const text = Buffer.from("sesión");
    expect(joinLogFrames(Buffer.concat([frame(text.subarray(0, 5)), frame(text.subarray(5))]))).toBe("sesión");
  });

  it("deja igual el texto de un contenedor con TTY y tolera un corte", () => {
    expect(joinLogFrames(Buffer.from("listo\n"))).toBe("listo\n");
    expect(joinLogFrames(frame(Buffer.from("completo")).subarray(0, 12))).toBe("comp");
    expect(joinLogFrames(Buffer.alloc(0))).toBe("");
  });
});
