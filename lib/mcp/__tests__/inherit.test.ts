import { describe, expect, it } from "vitest";
import type { CanvasOp } from "../canvas";
import { IMAGE_ASPECTS, baseReference, inheritCanvasOps, inheritVideo, nearestAspect, videoAspectFor, type PreviousResult } from "../inherit";
import type { ModelOption } from "../resolve";

const model = (id: number, api_backend: string, is_default = false): ModelOption => ({ id, display_name: `M${id}`, model_id: `m${id}`, is_default, api_backend });
const omni = model(1, "omni", true);

describe("proporciones", () => {
  it("elige la más parecida", () => {
    expect(nearestAspect(4032 / 3024, IMAGE_ASPECTS)).toBe("4:3");
    expect(nearestAspect(1080 / 1920, IMAGE_ASPECTS)).toBe("9:16");
    expect(nearestAspect(NaN, IMAGE_ASPECTS)).toBeUndefined();
  });
  it("la lleva a lo que admite el video sin cambiar de orientación", () => {
    expect(videoAspectFor(omni, "3:4")).toBe("9:16");
    expect(videoAspectFor(omni, undefined)).toBeUndefined();
  });
  it("entre varias referencias manda la primera generada", () => {
    expect(baseReference([{ model_id: null, aspect: "1:1" }, { model_id: 5, aspect: "9:16" }])?.aspect).toBe("9:16");
    expect(baseReference([{ model_id: null, aspect: "1:1" }])?.aspect).toBe("1:1");
    expect(baseReference([])).toBeUndefined();
  });
});

describe("inheritVideo", () => {
  const prev: PreviousResult = {
    id: 9, content_type: "video", model_id: 1, video_aspect_ratio: "9:16", video_duration: 6, video_has_audio: 0, audio_voice_config: null, music_config: null,
    request_data: JSON.stringify({ resolution: "1080p", firstFrame: "https://a/1.png", references: [] }),
  };
  it("completa solo lo que no se pidió", () => {
    const notes: string[] = [];
    expect(inheritVideo({ duration: 4, references: [] }, prev, notes)).toMatchObject({ duration: 4, aspectRatio: "9:16", resolution: "1080p", audio: false, firstFrame: "https://a/1.png" });
    expect(notes).toEqual([]);
  });
  it("imágenes nuevas reemplazan a las anteriores", () => {
    expect(inheritVideo({ references: ["https://a/2.png"] }, prev, []).firstFrame).toBeUndefined();
  });
  it("avisa si no quedó guardado con qué se hizo", () => {
    const notes: string[] = [];
    inheritVideo({ references: [] }, { ...prev, request_data: null }, notes);
    expect(notes).toHaveLength(1);
  });
});

describe("inheritCanvasOps", () => {
  const models = { image: [model(7, "gemini"), model(8, "gemini", true)], video: [omni] };
  const nodes = [
    { id: "faro", type: "image", data: { aspectRatio: "9:16", resolution: "2K", modelId: 7 } },
    { id: "foto", type: "static-image", data: { imageUrl: "https://a/f.jpg" } },
  ];
  const run = (ops: CanvasOp[]) => inheritCanvasOps(ops, nodes, new Map([["https://a/f.jpg", "3:4"]]), models);

  it("encadena: imagen existente → imagen nueva → video nuevo", () => {
    const [clip, noche] = run([
      { op: "add_node", ref: "clip", node_type: "video" },
      { op: "add_node", ref: "noche", node_type: "image" },
      { op: "connect", from: "faro", to: "noche", input: "reference" },
      { op: "connect", from: "noche", to: "clip", input: "first_frame" },
    ]);
    expect(noche).toMatchObject({ aspect_ratio: "9:16", resolution: "2K", model_id: 7 });
    expect(clip.aspect_ratio).toBe("9:16");
  });
  it("respeta lo pedido y usa la proporción real de una foto subida", () => {
    expect(run([{ op: "add_node", ref: "a", node_type: "image", aspect_ratio: "1:1" }, { op: "connect", from: "faro", to: "a" }])[0]).toMatchObject({ aspect_ratio: "1:1", resolution: "2K" });
    expect(run([{ op: "add_node", ref: "a", node_type: "image" }, { op: "connect", from: "foto", to: "a" }])[0].aspect_ratio).toBe("3:4");
  });
  it("no toca nodos sin imagen de origen ni con preset", () => {
    expect(run([{ op: "add_node", ref: "a", node_type: "image" }])[0].aspect_ratio).toBeUndefined();
    expect(run([
      { op: "add_node", ref: "a", node_type: "image" }, { op: "add_node", ref: "p", node_type: "params-image" },
      { op: "connect", from: "p", to: "a" }, { op: "connect", from: "faro", to: "a" },
    ])[0].aspect_ratio).toBeUndefined();
  });
});
