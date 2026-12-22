import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ default: {} }));
vi.mock("next-auth/jwt", () => ({ encode: vi.fn() }));

import { buildAssistPlan } from "@/lib/canvas-ai/assist-plan";
import { applyImages, selectNodesToRun, type CanvasOp } from "../canvas";

const node = (id: string, type: string, status = "idle") => ({ id, type, data: { status } });
const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target });

describe("selectNodesToRun", () => {
  const nodes = [node("nota", "static-text", "completed"), node("a", "image", "completed"), node("b", "image"), node("v", "video"), node("x", "text")];
  const edges = [edge("nota", "a"), edge("a", "b"), edge("b", "v")];
  it("pendientes: solo lo que no tiene resultado, en orden", () => {
    expect(selectNodesToRun(nodes, edges, "pendientes", [])).toEqual([["x"], ["b"], ["v"]]);
  });
  it("nodos: agrega lo que falta antes, sin repetir lo listo", () => {
    expect(selectNodesToRun(nodes, edges, "nodos", ["v"])).toEqual([["b"], ["v"]]);
    expect(selectNodesToRun(nodes, edges, "nodos", ["a"])).toEqual([["a"]]);
  });
  it("todo: regenera todos los nodos de IA", () => {
    expect(selectNodesToRun(nodes, edges, "todo", [])?.flat().sort()).toEqual(["a", "b", "v", "x"]);
  });
  it("un ciclo no se puede ejecutar", () => {
    expect(selectNodesToRun(nodes, [...edges, edge("v", "a")], "todo", [])).toBeNull();
  });
});

describe("applyImages", () => {
  const build = (ops: CanvasOp[], existing: Parameters<typeof applyImages>[2] = []) => {
    const plan = buildAssistPlan({ ops }, { nodes: existing.map((n) => ({ id: n.id, type: n.type! })), edges: [] }, {}, { idPrefix: "t" });
    applyImages(plan, ops, existing);
    return plan;
  };
  it("pone la imagen en nodos nuevos y suma fotos a una galería existente", () => {
    const plan = build(
      [
        { op: "add_node", ref: "f", node_type: "static-image", image_urls: ["https://x/1.png"] },
        { op: "update_node", node: "g", image_urls: ["https://x/1.png", "https://x/2.png"] },
      ],
      [{ id: "g", type: "static-image-group", data: { images: [{ url: "https://x/1.png" }] } }],
    );
    expect(plan.refs).toEqual({ f: "node-t-1" });
    expect(plan.addNodes[0].data.imageUrl).toBe("https://x/1.png");
    expect(plan.updates).toEqual([{ id: "g", patch: { images: [{ url: "https://x/1.png" }, { url: "https://x/2.png" }] } }]);
  });
  it("avisa si el nodo no recibe imágenes", () => {
    expect(build([{ op: "add_node", ref: "n", node_type: "note", image_urls: ["https://x/1.png"] }]).warnings.join()).toContain("image_urls");
  });
});
