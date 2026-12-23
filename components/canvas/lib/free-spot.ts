// Dónde dejar un nodo agregado desde la barra: el espacio libre más cercano al
// punto que se está mirando, sin tapar otros nodos. Puro, con tests.

export interface Box { x: number; y: number; width: number; height: number }

const STEP = 80;
const RINGS = 25;
const GAP = 32;

/** Esquina superior izquierda para una caja de `size` centrada lo más cerca posible de `center`. */
export function freeSpot(center: { x: number; y: number }, size: { width: number; height: number }, boxes: Box[]): { x: number; y: number } {
  const start = { x: center.x - size.width / 2, y: center.y - size.height / 2 };
  const free = (p: { x: number; y: number }) =>
    boxes.every((b) =>
      p.x + size.width + GAP <= b.x || b.x + b.width + GAP <= p.x ||
      p.y + size.height + GAP <= b.y || b.y + b.height + GAP <= p.y);
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  for (let ring = 0; ring <= RINGS; ring++) {
    // Un anillo más lejano ya no puede mejorar lo encontrado.
    if (ring * STEP >= bestDistance) break;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const distance = Math.hypot(dx, dy) * STEP;
        if (distance >= bestDistance) continue;
        const p = { x: start.x + dx * STEP, y: start.y + dy * STEP };
        if (free(p)) {
          best = p;
          bestDistance = distance;
        }
      }
    }
  }
  return best ?? start;
}
