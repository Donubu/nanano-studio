// Canvas desde el servidor: leer, aplicar cambios y ejecutar. Usa las mismas
// piezas que el navegador (plan validado del asistente, orden automático y
// núcleo de ejecución) y avisa en vivo a quien tenga el canvas abierto.

import type { Edge, Node } from "@xyflow/react";
import type { CanvasEdge, CanvasNodeData, LinkedNodeData } from "@/components/canvas/lib/canvas-types";
import { buildAssistSnapshot, placeNewNodes, relayoutMeasuredBlock } from "@/components/canvas/lib/ai-assist-apply";
import { autoLayoutPositions } from "@/components/canvas/lib/auto-layout";
import { planCharacterMaterialize, resolveCharacterImageEdges } from "@/components/canvas/lib/character";
import { AI_NODE_TYPES, runCanvasNode, toNodeConfig, type ExecutionIO } from "@/components/canvas/lib/execution-core";
import { isLinkedNode, linkPatch } from "@/components/canvas/lib/linked-sync";
import { getUpstreamNodes, topologicalSort } from "@/components/canvas/lib/topological-sort";
import type { CanvasGenerationConfig } from "@/components/canvas/canvas-workspace";
import { buildAssistPlan, type AssistModels, type AssistOp } from "@/lib/canvas-ai/assist-plan";
import { resolveLinks } from "@/lib/canvas-links";
import { broadcastCanvasEvent } from "@/lib/canvas-socket";
import { claimCanvas, editorState } from "@/lib/collaboration/editor-lock";
import { AppError, type AppClient } from "./app-client";
import { toDataUrl } from "./images";
import { canvasIsRunning, runPool, startManagedJob, type JobItem } from "./jobs";
import type { McpUser } from "./oauth";
import type { ProjectModels } from "./models";

const LEVEL_CONCURRENCY = 3;

export interface CanvasState {
  nodes: Node[];
  edges: Edge[];
}

// Alto aproximado de cada nodo con su resultado puesto. El navegador los mide;
// acá no hay con qué, y con el alto estándar quedan pegados unos con otros.
const NODE_HEIGHTS: Record<string, number> = {
  image: 380, video: 420, text: 380, "text-practicante": 380, "static-image": 340, "static-image-group": 380, "static-text": 300, character: 640, script: 520,
};

function withEstimatedSize<T extends Node>(n: T): T {
  if (n.measured?.height || typeof n.height === "number") return n;
  return { ...n, measured: { width: 300, height: NODE_HEIGHTS[n.type ?? ""] ?? 260 } };
}

export function loadCanvas(app: AppClient, conversationId: number): Promise<CanvasState> {
  return app.json<CanvasState>(`/api/conversations/${conversationId}/canvas`);
}

const busyMessage = (name: string, what: string) =>
  `${name} está editando este canvas y solo puede editar una persona a la vez. No se ${what} nada. Se podrá cuando esa persona termine y cierre el canvas; mientras tanto puedes verlo con ver_canvas.`;

/** Quién edita el canvas en este momento, si es otra persona. */
export function otherEditor(user: McpUser, conversationId: number): string | null {
  const { editorUserId, editorName } = editorState(conversationId);
  return editorUserId !== null && editorUserId !== user.id ? editorName : null;
}

/** Toma el turno para editar (lib/collaboration/editor-lock.ts) o falla diciendo quién lo tiene. Devuelve cómo soltarlo. */
function takeTurn(user: McpUser, conversationId: number, what: string): () => void {
  const turn = claimCanvas(conversationId, { userId: user.id, name: user.name || user.email }, ({ editorUserId, editorName }) =>
    broadcastCanvasEvent(conversationId, "editor:update", { editorUserId, editorName }));
  if (!turn.ok) throw new AppError(busyMessage(turn.editorName, what));
  return turn.release;
}

/** Hace un cambio en el canvas con el turno tomado de principio a fin. */
export async function withCanvasTurn<T>(user: McpUser, conversationId: number, change: () => Promise<T>): Promise<T> {
  const release = takeTurn(user, conversationId, "cambió");
  try {
    return await change();
  } finally {
    release();
  }
}

/** Escribe en el canvas por las rutas de siempre y lo muestra en vivo. */
class CanvasWriter {
  constructor(private app: AppClient, private conversationId: number) {}

  private path(kind: "nodes" | "edges") {
    return `/api/conversations/${this.conversationId}/canvas/${kind}`;
  }

  private emit(event: string, payload: Record<string, unknown>) {
    broadcastCanvasEvent(this.conversationId, event, { userId: this.app.user.id, ...payload });
  }

  emitData(nodeId: string, updates: Record<string, unknown>) {
    // JSON bota los undefined; null sí borra el valor en los otros clientes.
    this.emit("node:data:update", { nodeId, updates: Object.fromEntries(Object.entries(updates).map(([k, v]) => [k, v ?? null])) });
  }

  async addNode(node: Node) {
    await this.app.json(this.path("nodes"), { method: "POST", body: { node } });
    this.emit("node:added", { node });
  }

  // Solo config y nombre: el resultado guardado del nodo no se toca.
  async updateNode(node: Node, patch: Record<string, unknown>) {
    const data = node.data as unknown as CanvasNodeData;
    await this.app.json(this.path("nodes"), { method: "PATCH", body: { nodeId: node.id, updates: { label: data.label, config: toNodeConfig(data) } } });
    this.emitData(node.id, patch);
  }

  async moveNodes(moves: { id: string; position: { x: number; y: number } }[]) {
    if (moves.length === 0) return;
    await this.app.json(this.path("nodes"), { method: "PATCH", body: { updates: moves } });
    for (const m of moves) this.emit("node:moved", { nodeId: m.id, ...m.position });
  }

  async removeNodes(ids: string[]) {
    if (ids.length === 0) return;
    await this.app.json(this.path("nodes"), { method: "DELETE", body: { nodeIds: ids } });
    for (const nodeId of ids) this.emit("node:removed", { nodeId });
  }

  async addEdge(edge: Edge) {
    await this.app.json(this.path("edges"), { method: "POST", body: { edge } });
    this.emit("edge:added", { edge });
  }

  async removeEdges(ids: string[]) {
    if (ids.length === 0) return;
    await this.app.json(this.path("edges"), { method: "DELETE", body: { edgeIds: ids } });
    for (const edgeId of ids) this.emit("edge:removed", { edgeId });
  }
}

export interface CanvasOp extends AssistOp {
  // Imágenes ya importadas a nuestro bucket (nodos static-image y galería).
  image_urls?: string[];
}

export interface CanvasEditResult {
  refs: Record<string, string>;
  added: number;
  updated: number;
  removed: number;
  connected: number;
  disconnected: number;
  warnings: string[];
}

export async function editCanvas(app: AppClient, conversationId: number, models: ProjectModels, ops: CanvasOp[], relayout: boolean): Promise<CanvasEditResult> {
  const canvas = await loadCanvas(app, conversationId);
  const assistModels: AssistModels = {};
  for (const type of ["text", "image", "video"] as const) {
    if (models[type].enabled) assistModels[type] = models[type].models;
  }
  const plan = buildAssistPlan({ ops, relayout: relayout ? "all" : "none" }, buildAssistSnapshot(canvas.nodes, canvas.edges), assistModels);
  applyImages(plan, ops, canvas.nodes);

  const removed = new Set(plan.removeNodeIds);
  const removedEdges = new Set(plan.removeEdgeIds);
  let edges: Edge[] = [
    ...canvas.edges.filter((e) => !removedEdges.has(e.id) && !removed.has(e.source) && !removed.has(e.target)),
    ...plan.addEdges,
  ];
  const kept = canvas.nodes.filter((n) => !removed.has(n.id));
  const placed = placeNewNodes(kept, plan.addNodes, edges, { x: 100, y: 100 });
  const firstPass: Node[] = plan.addNodes.map((n) => ({ id: n.id, type: n.type, position: placed.get(n.id) ?? { x: 100, y: 100 }, data: n.data }));
  const spaced = relayoutMeasuredBlock(firstPass.map(withEstimatedSize), edges);
  const added = firstPass.map((n) => ({ ...n, position: spaced.get(n.id) ?? n.position }));
  const patches = new Map(plan.updates.map((u) => [u.id, u.patch]));
  let nodes: Node[] = [...kept.map((n) => (patches.has(n.id) ? { ...n, data: { ...n.data, ...patches.get(n.id) } } : n)), ...added];

  // Los nodos antes que sus conexiones.
  const writer = new CanvasWriter(app, conversationId);
  await writer.removeEdges(plan.removeEdgeIds);
  await writer.removeNodes(plan.removeNodeIds);
  for (const n of added) await writer.addNode(n);
  for (const [id, patch] of patches) await writer.updateNode(nodes.find((n) => n.id === id)!, patch);
  for (const e of plan.addEdges) await writer.addEdge(e);

  let addedCount = added.length;
  const warnings = [...plan.warnings];
  for (const id of plan.materializeCharacterIds) {
    const r = await materializeCharacter(writer, id, nodes, edges);
    ({ nodes, edges } = r);
    addedCount += r.added;
    warnings.push(...r.warnings);
  }
  if (plan.relayout) {
    const positions = autoLayoutPositions(nodes.map(withEstimatedSize), edges);
    const moves = nodes.flatMap((n) => {
      const position = positions.get(n.id);
      return position && (position.x !== n.position.x || position.y !== n.position.y) ? [{ id: n.id, position }] : [];
    });
    await writer.moveNodes(moves);
  }
  return {
    refs: plan.refs,
    added: addedCount,
    updated: patches.size,
    removed: removed.size,
    connected: plan.addEdges.length,
    disconnected: plan.removeEdgeIds.length,
    warnings,
  };
}

/** Pone las imágenes de cada op en su nodo (el plan del asistente no maneja archivos). */
export function applyImages(plan: ReturnType<typeof buildAssistPlan>, ops: CanvasOp[], existing: Pick<Node, "id" | "type" | "data">[]): void {
  for (const op of ops) {
    if (!op.image_urls?.length || (op.op !== "add_node" && op.op !== "update_node")) continue;
    const key = (op.op === "add_node" ? op.ref : op.node)?.trim() ?? "";
    const id = plan.refs[key] ?? key;
    const fresh = plan.addNodes.find((n) => n.id === id);
    const current = existing.find((n) => n.id === id);
    const type = fresh?.type ?? current?.type;
    let patch: Record<string, unknown>;
    if (type === "static-image") {
      patch = { imageUrl: op.image_urls[0] };
      if (op.image_urls.length > 1) plan.warnings.push("Una imagen estática lleva una sola imagen; usa static-image-group para varias.");
    } else if (type === "static-image-group") {
      const before = ((fresh?.data ?? current?.data) as { images?: { url: string }[] } | undefined)?.images ?? [];
      const urls = new Set(before.map((i) => i.url));
      patch = { images: [...before, ...op.image_urls.filter((u) => !urls.has(u)).map((url) => ({ url }))] };
    } else {
      plan.warnings.push(`image_urls solo sirve en static-image y static-image-group${key ? ` (${key})` : ""}; para nodos nuevos indica también ref.`);
      continue;
    }
    if (fresh) Object.assign(fresh.data, patch);
    else if ((current?.data as { locked?: boolean } | undefined)?.locked) continue; // el plan ya avisó
    else {
      const update = plan.updates.find((u) => u.id === id);
      if (update) Object.assign(update.patch, patch);
      else plan.updates.push({ id, patch });
    }
  }
}

/** "Generar etapas" de un Personaje, igual que el botón del nodo. */
async function materializeCharacter(writer: CanvasWriter, id: string, nodes: Node[], edges: Edge[]) {
  const character = nodes.find((n) => n.id === id);
  if (!character) return { nodes, edges, added: 0, warnings: [] as string[] };
  const plan = planCharacterMaterialize(character, nodes, edges);
  const removed = new Set(plan.removeNodeIds);
  const removedEdges = new Set(plan.removeEdgeIds);
  const updatedEdges = new Map(plan.updateEdges.map((e) => [e.id, e]));
  const labels = new Map(plan.renameNodes.map((r) => [r.id, r.label]));
  const characterData = plan.characterData as unknown as Record<string, unknown>;
  const nextNodes = [
    ...nodes.filter((n) => !removed.has(n.id)).map((n) => {
      if (n.id === id) return { ...n, data: characterData };
      return labels.has(n.id) ? { ...n, data: { ...n.data, label: labels.get(n.id) } } : n;
    }),
    ...plan.addNodes,
  ];
  for (const n of plan.addNodes) await writer.addNode(n);
  await writer.updateNode(nextNodes.find((n) => n.id === id)!, characterData);
  for (const [nodeId, label] of labels) await writer.updateNode(nextNodes.find((n) => n.id === nodeId)!, { label });
  await writer.removeEdges(plan.removeEdgeIds);
  await writer.removeNodes(plan.removeNodeIds);
  for (const e of [...plan.updateEdges, ...plan.addEdges]) await writer.addEdge(e);
  return {
    nodes: nextNodes,
    edges: [
      ...edges.filter((e) => !removedEdges.has(e.id) && !removed.has(e.source) && !removed.has(e.target)).map((e) => updatedEdges.get(e.id) ?? e),
      ...plan.addEdges,
    ],
    added: plan.addNodes.length,
    warnings: plan.warnings,
  };
}

export type RunMode = "pendientes" | "todo" | "nodos";

/**
 * Nodos a ejecutar, por niveles. "pendientes": los que no tienen resultado;
 * "todo": todos; "nodos": los pedidos más lo que les falte aguas arriba.
 */
export function selectNodesToRun(nodes: Pick<Node, "id" | "type" | "data">[], edges: CanvasEdge[], mode: RunMode, ids: string[]): string[][] | null {
  const levels = topologicalSort(nodes as Node[], edges);
  if (!levels) return null;
  const isAi = (n: Pick<Node, "type">) => AI_NODE_TYPES.has(n.type ?? "");
  const pending = new Set(nodes.filter((n) => isAi(n) && (n.data as { status?: string }).status !== "completed").map((n) => n.id));
  let selected: Set<string>;
  if (mode === "todo") selected = new Set(nodes.filter(isAi).map((n) => n.id));
  else if (mode === "pendientes") selected = pending;
  else {
    selected = new Set(ids);
    for (const id of ids) for (const up of getUpstreamNodes(id, edges)) if (pending.has(up)) selected.add(up);
  }
  return levels.map((level) => level.filter((id) => selected.has(id))).filter((level) => level.length > 0);
}

/** El turno se conserva hasta que termina de generar, no solo hasta que responde la herramienta. */
export async function runCanvas(app: AppClient, conversationId: number, models: ProjectModels, mode: RunMode, ids: string[]): Promise<{ jobId: string; count: number }> {
  const release = takeTurn(app.user, conversationId, "generó");
  try {
    return await startCanvasRun(app, conversationId, models, mode, ids, release);
  } catch (err) {
    release();
    throw err;
  }
}

async function startCanvasRun(app: AppClient, conversationId: number, models: ProjectModels, mode: RunMode, ids: string[], release: () => void): Promise<{ jobId: string; count: number }> {
  if (await canvasIsRunning(conversationId)) throw new AppError("Este canvas ya se está ejecutando. Espera a que termine (ver_trabajo).");
  const canvas = await loadCanvas(app, conversationId);
  const byId = new Map(canvas.nodes.map((n) => [n.id, n]));
  if (mode === "nodos") {
    if (ids.length === 0) throw new AppError("Indica en nodos los ids que quieres ejecutar.");
    for (const id of ids) {
      const type = byId.get(id)?.type;
      if (!type) throw new AppError(`No existe el nodo "${id}" en este canvas.`);
      if (!AI_NODE_TYPES.has(type)) throw new AppError(`El nodo "${id}" (${type}) no se ejecuta: solo text, text-practicante, image y video.`);
    }
  }
  const rawEdges = canvas.edges as CanvasEdge[];
  const edges = resolveCharacterImageEdges(canvas.nodes, rawEdges);
  const levels = selectNodesToRun(canvas.nodes, edges, mode, ids);
  if (!levels) throw new AppError("El canvas tiene conexiones circulares; quita una para poder ejecutarlo.");
  const order = levels.flat();
  if (order.length === 0) throw new AppError('No hay nodos pendientes. Usa modo "todo" o "nodos" para volver a generar.');

  const items = order.map((id): JobItem => {
    const data = byId.get(id)!.data as { label?: string; modelName?: string };
    return { label: data.label || id, node_id: id, model: data.modelName, status: "pending" };
  });
  const itemOf = new Map(items.map((it) => [it.node_id!, it]));
  const generationConfig: CanvasGenerationConfig[] = Object.entries(models).map(([generation_type, c]) => ({ generation_type, is_enabled: c.enabled, models: c.models }));
  const writer = new CanvasWriter(app, conversationId);
  const io: ExecutionIO = {
    request: (path, init) => (init.method === "POST" && path.includes("/messages/") ? app.generate(conversationId, path, init.body) : app.request(path, init)),
    toDataUrl,
  };

  const jobId = await startManagedJob({
    user: app.user,
    conversationId,
    kind: "canvas",
    items,
    run: async (save) => {
      try {
        const live = canvas.nodes;
        await refreshLinked(app, conversationId, live, writer);
        // Lo que se va a regenerar deja de contar como listo: si algo aguas
        // arriba falla, lo que depende de eso no corre con el resultado viejo.
        for (const n of live) if (itemOf.has(n.id)) n.data = { ...n.data, status: "idle" };
        const runId = `mcp-${Date.now()}`;
        for (const level of levels) {
          await runPool(level.length, LEVEL_CONCURRENCY, async (i) => {
            const nodeId = level[i];
            const item = itemOf.get(nodeId)!;
            item.status = "running";
            await runCanvasNode({
              conversationId,
              nodeId,
              liveNodes: live,
              edges,
              rawEdges,
              generationConfig,
              runId,
              io,
              onNodeUpdate: (id, updates) => {
                writer.emitData(id, updates as Record<string, unknown>);
                const u = updates as { status?: string; errorMessage?: string; outputUrl?: string; outputText?: string; outputMessageId?: number };
                if (u.status === "completed") Object.assign(item, { status: "completed", url: u.outputUrl, text: u.outputText, message_id: u.outputMessageId });
                else if (u.status === "error") Object.assign(item, { status: "error", error: u.errorMessage });
              },
            });
            await save();
          });
        }
      } finally {
        release();
      }
    },
  });
  return { jobId, count: order.length };
}

/** Trae la última versión de los nodos vinculados antes de generar. */
async function refreshLinked(app: AppClient, conversationId: number, nodes: Node[], writer: CanvasWriter): Promise<void> {
  const linked = nodes.filter((n) => isLinkedNode(n as never));
  if (linked.length === 0) return;
  const refs = linked.map((n) => {
    const d = n.data as unknown as LinkedNodeData;
    return { conversationId: d.sourceConversationId, nodeId: d.sourceNodeId };
  });
  const key = (r: { conversationId: number; nodeId: string }) => `${r.conversationId}|${r.nodeId}`;
  const results = new Map<string, NonNullable<Awaited<ReturnType<typeof resolveLinks>>>[number]>();
  for (let i = 0; i < refs.length; i += 100) {
    for (const r of (await resolveLinks(conversationId, app.user, refs.slice(i, i + 100))) ?? []) results.set(key(r), r);
  }
  for (let i = 0; i < linked.length; i++) {
    const patch = linkPatch(linked[i].data as Partial<LinkedNodeData>, results.get(key(refs[i])));
    if (!patch) continue;
    linked[i].data = { ...linked[i].data, ...patch };
    await writer.updateNode(linked[i], patch as Record<string, unknown>);
  }
}
