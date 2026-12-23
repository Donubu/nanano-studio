"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { Node } from "@xyflow/react";
import type { CanvasNodeData, ExecutionProgress } from "../lib/canvas-types";
import { topologicalSort, getDescendantNodes } from "../lib/topological-sort";
import { resolveCharacterImageEdges } from "../lib/character";
import type { CanvasEdge } from "../lib/canvas-types";
import { AI_NODE_TYPES, runCanvasNode, type ExecutionIO } from "../lib/execution-core";
import type { CanvasGenerationConfig } from "../canvas-workspace";

type SetNodesFn = (updater: (nds: Node[]) => Node[]) => void;

/**
 * Convert a CDN/GCS URL to a base64 data URL for passing to Gemini API.
 */
async function urlToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const browserIO: ExecutionIO = {
  request: (path, init) => fetch(path, init),
  toDataUrl: urlToDataUrl,
};

interface UseCanvasExecutionOptions {
  conversationId: number;
  nodes: Node[];
  edges: CanvasEdge[];
  setNodes: SetNodesFn;
  generationConfig: CanvasGenerationConfig[];
  // Actualiza los nodos vinculados con su origen antes de ejecutar (persiste
  // en el workspace) y devuelve los cambios para aplicarlos a la foto de la
  // corrida. Si falla, se ejecuta con la vista guardada.
  syncLinkedNodes?: (nodes: Node[]) => Promise<Map<string, Record<string, unknown>>>;
}
function updateNodeStatus(
  setNodes: SetNodesFn,
  nodeId: string,
  updates: Partial<CanvasNodeData>
) {
  setNodes((nds) =>
    nds.map((n) =>
      n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n
    )
  );
}

export function useCanvasExecution({
  conversationId,
  nodes,
  edges: rawEdges,
  setNodes,
  generationConfig,
  syncLinkedNodes,
}: UseCanvasExecutionOptions) {
  // La salida "imagen de una etapa" del Personaje se ejecuta como si la
  // conexión saliera de la imagen de esa etapa: orden, dependencias y
  // referencias funcionan sin casos especiales.
  const edges = useMemo(() => resolveCharacterImageEdges(nodes, rawEdges), [nodes, rawEdges]);
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionProgress, setExecutionProgress] = useState<ExecutionProgress | null>(null);
  const abortRef = useRef(false);
  const currentRunIdRef = useRef<string | null>(null);

  // Trae la última versión de los Personajes vinculados a la foto de la
  // corrida, así nunca se genera con un ADN o una etapa viejos.
  const syncLinkedRef = useRef(syncLinkedNodes);
  syncLinkedRef.current = syncLinkedNodes;
  const refreshLinked = useCallback(async (liveNodes: Node[]) => {
    if (!syncLinkedRef.current || !liveNodes.some((n) => n.type === "linked")) return;
    try {
      const patches = await syncLinkedRef.current(liveNodes);
      for (const n of liveNodes) {
        const patch = patches.get(n.id);
        if (patch) n.data = { ...n.data, ...patch };
      }
    } catch (err) {
      console.warn("[canvas] No se pudo actualizar los vinculados; se usa la vista guardada", err);
    }
  }, []);

  /**
   * Execute a single node. Uses `liveNodes` for resolving inputs —
   * this allows executeAll to pass a mutable snapshot that stays
   * up-to-date across the cascade without waiting for React re-renders.
   */
  const runNode = useCallback(
    (nodeId: string, liveNodes: Node[], skipUpstreamCheck = false) =>
      runCanvasNode({
        conversationId,
        nodeId,
        liveNodes,
        edges,
        rawEdges,
        generationConfig,
        runId: currentRunIdRef.current,
        skipUpstreamCheck,
        onNodeUpdate: (id, updates) => updateNodeStatus(setNodes, id, updates),
        io: browserIO,
      }),
    [conversationId, edges, rawEdges, setNodes, generationConfig]
  );

  /**
   * Execute a single node (public API — uses current React state).
   */
  const executeNode = useCallback(
    async (nodeId: string) => {
      currentRunIdRef.current = null; // Single node execution, no run group
      const snapshot = nodes.map((n) => ({ ...n, data: { ...n.data } }));
      await refreshLinked(snapshot);
      await runNode(nodeId, snapshot, false);
    },
    [nodes, runNode, refreshLinked]
  );

  /**
   * Ejecuta el canvas completo en orden: "pending" solo lo que no tiene
   * resultado, "all" vuelve a generar todo. Si algo falla, lo que depende de
   * eso no se genera (evita gastar con entradas incompletas).
   */
  const executeAll = useCallback(async (mode: "pending" | "all") => {
    const levels = topologicalSort(nodes, edges);
    if (!levels) {
      alert("Se detectó un ciclo en el grafo. Elimina conexiones circulares.");
      return;
    }

    setIsExecuting(true);
    abortRef.current = false;
    currentRunIdRef.current = `run-${Date.now()}`;
    let completed = 0;

    // Create a mutable snapshot
    const liveNodes = nodes.map((n) => ({ ...n, data: { ...n.data } }));
    await refreshLinked(liveNodes);

    const toRun = new Set(
      liveNodes
        .filter((n) => AI_NODE_TYPES.has(n.type!) && (mode === "all" || (n.data as CanvasNodeData).status !== "completed"))
        .map((n) => n.id),
    );

    // Los que se van a generar parten en cero (el historial se conserva).
    const resetData: Partial<CanvasNodeData> = {
      status: "idle",
      outputUrl: undefined,
      outputText: undefined,
      outputMessageId: undefined,
      errorMessage: undefined,
    };
    for (const liveNode of liveNodes) {
      if (toRun.has(liveNode.id)) {
        liveNode.data = { ...liveNode.data, ...resetData };
        updateNodeStatus(setNodes, liveNode.id, resetData);
      }
    }

    const total = toRun.size;

    try {
      for (const level of levels) {
        if (abortRef.current) break;

        for (const nodeId of level) {
          if (abortRef.current) break;

          const liveNode = liveNodes.find((n) => n.id === nodeId);
          if (!liveNode) continue;

          if (!toRun.has(nodeId)) continue;

          setExecutionProgress({
            nodeId,
            status: "generating",
            message: `Ejecutando ${completed + 1}/${total}...`,
          });

          await runNode(nodeId, liveNodes, false);
          completed++;
        }
      }
    } finally {
      currentRunIdRef.current = null;
      setIsExecuting(false);
      setExecutionProgress(null);
    }
  }, [nodes, edges, runNode, refreshLinked]);

  /**
   * Ejecuta SOLO el flujo de una raíz: el nodo raíz y toda su clausura de
   * descendientes, en orden topológico. No toca ningún otro nodo del canvas.
   *
   * El chequeo de upstream queda ACTIVO (skipUpstreamCheck=false): si un nodo
   * aguas abajo pertenece también a otro flujo (tiene un ancestro fuera de esta
   * clausura que no está completado), su readiness falla y se marca
   * "Dependencias no completadas" en vez de ejecutarse con input parcial. Si ese
   * otro ancestro ya estaba completado de una corrida previa, igual corre bien.
   */
  const executeFromRoot = useCallback(async (rootId: string) => {
    const levels = topologicalSort(nodes, edges);
    if (!levels) {
      alert("Se detectó un ciclo en el grafo. Elimina conexiones circulares.");
      return;
    }

    // Clausura del flujo: raíz + descendientes.
    const subset = new Set<string>([rootId, ...getDescendantNodes(rootId, edges)]);

    setIsExecuting(true);
    abortRef.current = false;
    currentRunIdRef.current = `run-${Date.now()}`;
    let completed = 0;

    const liveNodes = nodes.map((n) => ({ ...n, data: { ...n.data } }));
    await refreshLinked(liveNodes);

    const resetData: Partial<CanvasNodeData> = {
      status: "idle",
      outputUrl: undefined,
      outputText: undefined,
      outputMessageId: undefined,
      errorMessage: undefined,
    };
    // Resetea SOLO los nodos IA de este flujo (no los de otros flujos).
    for (const liveNode of liveNodes) {
      if (subset.has(liveNode.id) && AI_NODE_TYPES.has(liveNode.type!)) {
        liveNode.data = { ...liveNode.data, ...resetData };
        updateNodeStatus(setNodes, liveNode.id, resetData);
      }
    }

    const total = liveNodes.filter((n) => subset.has(n.id) && AI_NODE_TYPES.has(n.type!)).length;

    try {
      for (const level of levels) {
        if (abortRef.current) break;

        for (const nodeId of level) {
          if (abortRef.current) break;
          if (!subset.has(nodeId)) continue;

          const liveNode = liveNodes.find((n) => n.id === nodeId);
          if (!liveNode) continue;
          if (!AI_NODE_TYPES.has(liveNode.type!)) continue;

          setExecutionProgress({
            nodeId,
            status: "generating",
            message: `Ejecutando ${completed + 1}/${total}...`,
          });

          await runNode(nodeId, liveNodes, false);
          completed++;
        }
      }
    } finally {
      currentRunIdRef.current = null;
      setIsExecuting(false);
      setExecutionProgress(null);
    }
  }, [nodes, edges, runNode, refreshLinked]);

  return { executeNode, executeAll, executeFromRoot, isExecuting, executionProgress };
}
