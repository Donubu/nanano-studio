import { describe, expect, it } from "vitest";
import { parseChangelog } from "@/lib/changelog-input";

const base = { version: "7.5", title: "Novedades", content: "<p>Hola</p>" };

describe("novedades", () => {
  it("conserva la imagen si no viene, y la quita si viene vacía", () => {
    expect(parseChangelog(base)).toEqual(base);
    expect(parseChangelog({ ...base, version: " v7.5 ", image_url: null })).toEqual({ ...base, image_url: null });
  });

  it("explica lo que falta", () => {
    for (const bad of [null, {}, { ...base, title: " " }, { ...base, content: "<p></p>" }, { ...base, content: "<ul><li><p>&nbsp;</p></li></ul>" }, { ...base, version: "x".repeat(21) }]) {
      expect(typeof parseChangelog(bad)).toBe("string");
    }
  });
});
