import { describe, expect, it } from "vitest";
import { modelOfReferences, parseAppLink, resolveModel, searchByName, type CatalogModel, type ModelOption } from "../resolve";

const model = (id: number, display_name: string, model_id: string, is_default = false): ModelOption => ({ id, display_name, model_id, is_default, api_backend: "gemini" });
const nb = model(2, "Nano Banana", "models/gemini-2.5-flash-image");
const nb3 = model(246, "Nano Banana 3", "gemini-nano-banana-3");
const pro = model(247, "Nano Banana Pro", "gemini-3-pro-image", true);
const catalog: CatalogModel[] = [
  { id: 1, model_id: "gemini-3-pro-image-preview", display_name: "Nano Banana Pro", is_obsolete: true, replaced_by: 247 },
  { id: 2, model_id: nb.model_id, display_name: nb.display_name, is_obsolete: false, replaced_by: null },
  { id: 231, model_id: "gemini-3.1-flash-image-preview", display_name: "Nano Banana 2", is_obsolete: true, replaced_by: 246 },
  { id: 246, model_id: nb3.model_id, display_name: nb3.display_name, is_obsolete: false, replaced_by: null },
  { id: 247, model_id: pro.model_id, display_name: pro.display_name, is_obsolete: false, replaced_by: null },
  { id: 32, model_id: "imagen-4.0-ultra-generate-001", display_name: "Imagen 4 Ultra", is_obsolete: false, replaced_by: null },
];

describe("resolveModel", () => {
  it("\"omni\" es Gemini Omni aunque Kling lleve la palabra, y lo avisa", () => {
    const omni = { ...model(245, "Gemini Omni 1.2 Flash", "gemini-omni-1.2-flash"), api_backend: "omni" };
    const kling = { ...model(235, "Kling v3 Omni Video", "kling-v3-omni"), api_backend: "kling" };
    const r = resolveModel([kling, omni], "omni", []);
    expect(r).toMatchObject({ model: omni });
    expect("note" in r && r.note).toContain("Kling v3 Omni Video");
    expect(resolveModel([kling, omni], "kling omni", [])).toEqual({ model: kling });
  });
  const enabled = [nb, nb3, pro];
  it("usa el predeterminado si no se pide uno", () => {
    expect(resolveModel(enabled, undefined, catalog)).toEqual({ model: pro });
  });
  it("encuentra por nombre, ignorando la resolución", () => {
    expect(resolveModel(enabled, "nano banana pro 4k", catalog)).toEqual({ model: pro });
    expect(resolveModel(enabled, "Nano Banana", catalog)).toEqual({ model: nb });
    expect(resolveModel(enabled, "246", catalog)).toEqual({ model: nb3 });
  });
  it("un modelo retirado usa su reemplazo y lo avisa", () => {
    const r = resolveModel(enabled, "nano banana 2", catalog);
    expect(r).toMatchObject({ model: nb3 });
    expect((r as { note: string }).note).toContain("Nano Banana 3");
  });
  it("no cambia de modelo si el reemplazo no está habilitado", () => {
    const r = resolveModel([nb, pro], "nano banana 2", catalog);
    expect((r as { error: string }).error).toContain("Nano Banana 3, que no tienes disponible");
  });
  it("explica un modelo no habilitado, ambiguo o desconocido", () => {
    expect((resolveModel(enabled, "Imagen 4 Ultra", catalog) as { error: string }).error).toContain("no lo tienes disponible");
    expect((resolveModel(enabled, "banana", catalog) as { error: string }).error).toContain("más de un modelo");
    expect((resolveModel(enabled, "dall-e", catalog) as { error: string }).error).toContain("No encontré");
  });
});

describe("searchByName", () => {
  const projects = [
    { t: "Cápsulas GNL", c: "Lipigas" },
    { t: "Gráfica libro", c: "Lipigas" },
    { t: "Día a día", c: "Enaco" },
  ];
  const find = (q: string) => searchByName(projects, q, (p) => [p.t, `${p.c} ${p.t}`]).map((p) => p.t);
  it("combina cliente y proyecto sin importar tildes ni orden", () => {
    expect(find("proyecto de Lipigas grafica libro")).toEqual(["Gráfica libro"]);
    expect(find("libro lipigas")).toEqual(["Gráfica libro"]);
    expect(find("lipigas")).toHaveLength(2);
    expect(find("caps")).toEqual(["Cápsulas GNL"]);
    expect(find("soprole")).toEqual([]);
  });
});

describe("parseAppLink", () => {
  const base = "https://puerto.studio";
  it("reconoce conversaciones y proyectos", () => {
    expect(parseAppLink("https://puerto.studio/lipigas/grafica-libro/conversation/166?x=1", base)).toEqual({ clientSlug: "lipigas", projectSlug: "grafica-libro", conversationId: 166 });
    expect(parseAppLink(" https://puerto.studio/lipigas/grafica-libro/gallery ", base)).toEqual({ clientSlug: "lipigas", projectSlug: "grafica-libro" });
  });
  it("distingue nombres y sitios ajenos", () => {
    expect(parseAppLink("lipigas gráfica libro", base)).toBeNull();
    expect(parseAppLink("https://otro.cl/a/b/conversation/1", base)).toEqual({ foreign: true });
  });
});

describe("modelOfReferences", () => {
  const old: CatalogModel = { id: 90, model_id: "viejo", display_name: "Viejo", is_obsolete: true, replaced_by: 246 };
  const catalog: CatalogModel[] = [old, ...[nb3, pro].map((m) => ({ id: m.id, model_id: m.model_id, display_name: m.display_name, is_obsolete: false, replaced_by: null }))];
  it("mantiene el modelo de la imagen original, o su reemplazo", () => {
    expect(modelOfReferences([nb3, pro], [246], catalog)?.id).toBe(246);
    expect(modelOfReferences([nb3, pro], [90, 246, null], catalog)?.id).toBe(246);
  });
  it("no decide si no se sabe, si son distintos o si no está disponible", () => {
    expect(modelOfReferences([nb3, pro], [null], catalog)).toBeUndefined();
    expect(modelOfReferences([nb3, pro], [246, 247], catalog)).toBeUndefined();
    expect(modelOfReferences([pro], [246], catalog)).toBeUndefined();
  });
});
