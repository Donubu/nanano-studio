import { readFileSync, readdirSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

// Una ruta de conversación o mensaje sin guarda deja leer o cambiar los
// proyectos personales de otra persona.
const API = path.resolve(__dirname, "../../app/api");
const GUARD = /denyConversation|denyMessage|denyCanvasEdit|canReadConversation\(/;
// Quién puede lo decide otra función, o la propia consulta.
const OWN_CHECK: Record<string, RegExp> = {
  "conversations/[id] DELETE": /AND user_id = \?/,
  "conversations/[id]/move PUT": /role !== "admin"/,
  "conversations/[id]/canvas/linkables GET": /listLinkables\(/,
  "conversations/[id]/canvas/linkables/images GET": /linkableImageFiles\(/,
  "conversations/[id]/canvas/links/resolve POST": /resolveLinks\(/,
  "conversations/[id]/canvas/links/usage GET": /listLinkUsage\(/,
  "conversations/[id]/canvas/links/videos GET": /listVideoLinkables\(/,
  "conversations/[id]/canvas/images/file GET": /canvasImageFiles\(/,
  "conversations/[id]/canvas/images/zip GET": /canvasImageFiles\(/,
  "conversations/[id]/canvas/videos/file GET": /canvasVideoFiles\(/,
  "conversations/[id]/canvas/videos/zip GET": /canvasVideoFiles\(/,
};
// Cambian el canvas guardado: además exigen el turno para editar.
const CANVAS_WRITES = ["canvas", "canvas/nodes", "canvas/edges", "canvas/trash", "canvas/history", "canvas/from-template", "canvas/script/analyze"];

const handlers = ["conversations/[id]", "messages/[id]"].flatMap((root) =>
  (readdirSync(path.join(API, root), { recursive: true }) as string[])
    .filter((f) => path.basename(f) === "route.ts")
    .flatMap((f) => {
      const route = path.posix.join(root, path.dirname(f));
      return readFileSync(path.join(API, root, f), "utf8")
        .split(/^(?=export async function )/m)
        .flatMap((body) => {
          const method = /^export async function (GET|POST|PUT|PATCH|DELETE)\(/.exec(body)?.[1];
          return method ? [{ route, method, name: `${route} ${method}`, body }] : [];
        });
    }),
);

describe("guardas de acceso", () => {
  it("encuentra las rutas", () => expect(handlers.length).toBeGreaterThan(45));

  it.each(handlers)("$name", ({ route, method, name, body }) => {
    expect(body).toMatch(OWN_CHECK[name] ?? GUARD);
    if (method !== "GET" && CANVAS_WRITES.some((r) => route === `conversations/[id]/${r}`)) expect(body).toMatch(/denyCanvasEdit|denyCanvasTurn/);
  });
});
