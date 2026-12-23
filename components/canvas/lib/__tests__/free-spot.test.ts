import { describe, expect, it } from "vitest";
import { freeSpot, type Box } from "../free-spot";

const size = { width: 300, height: 300 };
const overlaps = (p: { x: number; y: number }, b: Box) =>
  p.x < b.x + b.width && b.x < p.x + size.width && p.y < b.y + b.height && b.y < p.y + size.height;

describe("freeSpot", () => {
  it("deja el nodo centrado si hay espacio", () => {
    expect(freeSpot({ x: 500, y: 500 }, size, [])).toEqual({ x: 350, y: 350 });
  });

  it("se corre al espacio libre más cercano sin tapar a nadie", () => {
    const boxes = [{ x: 0, y: 0, width: 300, height: 400 }, { x: 350, y: 0, width: 300, height: 400 }];
    const p = freeSpot({ x: 325, y: 200 }, size, boxes);
    expect(boxes.some((b) => overlaps(p, b))).toBe(false);
    expect(Math.hypot(p.x - 175, p.y - 50)).toBeLessThan(500);
  });

  it("si todo está ocupado, usa el centro", () => {
    expect(freeSpot({ x: 0, y: 0 }, size, [{ x: -9999, y: -9999, width: 19998, height: 19998 }])).toEqual({ x: -150, y: -150 });
  });
});
