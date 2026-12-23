"use client";

import { memo, useCallback, useState } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { ImageIcon, Loader2, AlertCircle, ZoomIn } from "lucide-react";
import { HANDLE_IDS, topHandleId, type ImageNodeData } from "../lib/canvas-types";
import { NodeStatus, NodeDeleteButton } from "./node-status";
import { LinkUsageRow } from "./link-usage";
import { NodeLabel } from "./node-label";
import { HistoryNav } from "./history-nav";
import { useNodeUpdate } from "../hooks/use-node-update";
import { useUpstreamPromptLabel } from "../hooks/use-upstream-prompt-label";
import { useCanvasContext } from "../canvas-context";
import { ResizeHandle, nodeSizeClass, useHasFixedSize, standardMediaSize } from "./resize-handle";
import { MediaViewerModal, type MediaViewerEntry } from "./media-viewer-modal";
import { CanvasImg } from "./canvas-img";
import { cleanLook, lookLabel } from "@/lib/look";

const statusColors: Record<string, string> = {
  idle: "border-border",
  generating: "border-purple-500 shadow-purple-500/20 shadow-lg",
  completed: "border-border",
  error: "border-red-500",
};

export const ImageNodeComponent = memo(function ImageNode({ id, data, selected }: NodeProps) {
  const hasFixedSize = useHasFixedSize(id);
  const nodeData = data as unknown as ImageNodeData;
  const status = nodeData.status || "idle";
  const { updateNodeData, updateNodeDataLocal } = useNodeUpdate();
  const upstreamLabel = useUpstreamPromptLabel();
  const { projectId, canEdit } = useCanvasContext();

  const history = nodeData.outputHistory || [];
  const totalOutputs = history.length;

  const activeIndex = totalOutputs > 0
    ? history.findIndex((h) => h.url === nodeData.outputUrl && h.messageId === nodeData.outputMessageId)
    : -1;
  const effectiveIndex = activeIndex >= 0 ? activeIndex : totalOutputs - 1;

  const navigateTo = useCallback((index: number) => {
    const entry = history[index];
    if (!entry) return;
    // Paginar es "ver": en solo-ver se cambia el resultado mostrado de forma
    // local (sin persistir ni broadcastear).
    const apply = canEdit ? updateNodeData : updateNodeDataLocal;
    apply(id, {
      ...nodeData,
      outputUrl: entry.url,
      outputMessageId: entry.messageId,
    });
  }, [id, history, nodeData, updateNodeData, updateNodeDataLocal, canEdit]);

  const deleteFromHistory = useCallback((index: number) => {
    const updated = history.filter((_, i) => i !== index);
    if (updated.length === 0) {
      updateNodeData(id, { ...nodeData, outputHistory: [], outputUrl: undefined, outputMessageId: undefined, status: "idle" });
      return;
    }
    // Navigate to nearest valid entry
    const newIndex = Math.min(index, updated.length - 1);
    const entry = updated[newIndex];
    updateNodeData(id, {
      ...nodeData,
      outputHistory: updated,
      outputUrl: entry.url,
      outputMessageId: entry.messageId,
    });
  }, [id, history, nodeData, updateNodeData]);

  const displayUrl = nodeData.outputUrl;
  // Con resultado va sobre la imagen: así el nodo no crece ni pisa a los vecinos.
  const settingsText = [nodeData.modelName, nodeData.aspectRatio, nodeData.resolution].filter(Boolean).join(" · ");
  const lookNames = cleanLook(nodeData.look ?? [], "image").map(lookLabel).join(", ");
  const isViewingLatest = effectiveIndex === totalOutputs - 1;
  const isResized = hasFixedSize;
  // Caja de tamaño estándar según la relación de aspecto (16:9, 9:16, 1:1...),
  // para que los nodos no crezcan desproporcionadamente al recibir la imagen.
  const stdSize = standardMediaSize(nodeData.aspectRatio);

  const [viewerOpen, setViewerOpen] = useState(false);
  const viewerEntries: MediaViewerEntry[] = history
    .filter((h) => !!h.url)
    .map((h) => ({
      url: h.url!,
      type: "image" as const,
      messageId: h.messageId,
      modelName: h.modelName,
      createdAt: h.createdAt,
    }));

  return (
    <div
      className={`group bg-card rounded-xl border-2 ${statusColors[status]} ${
        selected ? "ring-2 ring-primary/50" : ""
      } transition-all ${nodeSizeClass(hasFixedSize, "min-w-[260px] max-w-[300px]")}`}
    >
      {/* Input handles */}
      <Handle type="target" position={Position.Left} id={HANDLE_IDS.INPUT_PROMPT}
        className="!w-3 !h-3 !bg-blue-500 !border-2 !border-background" style={{ top: "22%" }} title="Prompt input" />
      <Handle type="target" position={Position.Left} id={HANDLE_IDS.INPUT_REFERENCE}
        className="!w-3 !h-3 !bg-purple-500 !border-2 !border-background" style={{ top: "55%" }} title="Reference image" />
      <Handle type="target" position={Position.Left} id={HANDLE_IDS.INPUT_PARAMS}
        className="!w-3 !h-3 !border-2 !border-background" style={{ top: "85%", backgroundColor: "#fc0" }} title="Parámetros" />

      {/* Input handles (top twins — same logical inputs, reachable from above) */}
      <Handle type="target" position={Position.Top} id={topHandleId(HANDLE_IDS.INPUT_PROMPT)}
        className="!w-3 !h-3 !bg-blue-500 !border-2 !border-background" style={{ left: "20%" }} title="Prompt input" />
      <Handle type="target" position={Position.Top} id={topHandleId(HANDLE_IDS.INPUT_REFERENCE)}
        className="!w-3 !h-3 !bg-purple-500 !border-2 !border-background" style={{ left: "50%" }} title="Reference image" />
      <Handle type="target" position={Position.Top} id={topHandleId(HANDLE_IDS.INPUT_PARAMS)}
        className="!w-3 !h-3 !border-2 !border-background" style={{ left: "80%", backgroundColor: "#fc0" }} title="Parámetros" />

      {/* Header */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-border/50">
        <ImageIcon className="h-[18px] w-[18px] text-purple-400 shrink-0" />
        <NodeLabel value={nodeData.label || ""} placeholder="Imagen" onChange={(label) => updateNodeData(id, { ...nodeData, label })} />
        <NodeStatus nodeId={id} status={status} />
        <NodeDeleteButton nodeId={id} />
      </div>

      {/* Body */}
      <div className={`px-3 py-2 space-y-1.5 ${isResized ? "flex-1 min-h-0 flex flex-col" : ""}`}>
        <LinkUsageRow nodeId={id} kind="image" />
        {!displayUrl && <p className="truncate text-[13px] text-muted-foreground">{settingsText}</p>}
        <p className={`text-[15px] line-clamp-2 ${nodeData.prompt ? "text-muted-foreground" : upstreamLabel ? "text-violet-400/80 italic" : "text-muted-foreground"}`}>
          {nodeData.prompt || upstreamLabel || "Sin prompt configurado"}
        </p>
        {lookNames && <p className="truncate text-[13px] text-muted-foreground" title={`Dirección visual: ${lookNames}`}>Dirección visual: {lookNames}</p>}

        {displayUrl ? (
          <div className={`mt-1 space-y-1 ${isResized ? "flex-1 min-h-0 flex flex-col" : ""}`}>
            <div
              className={`rounded-md overflow-hidden bg-muted/50 relative ${isResized ? "flex-1 min-h-0" : "mx-auto"}`}
              style={isResized ? undefined : { width: stdSize.width, height: stdSize.height }}
            >
              <CanvasImg
                src={displayUrl}
                width={640}
                alt="Generated"
                className={
                  isResized
                    ? "w-full h-full object-contain rounded-md"
                    : "w-full h-full object-cover rounded-md"
                }
              />
              <div className="absolute top-1 left-1 bg-black/60 text-white text-[12px] px-1.5 py-0.5 rounded max-w-[calc(100%-3rem)] truncate" title={settingsText}>
                {!isViewingLatest && effectiveIndex >= 0 ? history[effectiveIndex]?.modelName || "Anterior" : settingsText}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setViewerOpen(true);
                }}
                className="nodrag absolute top-1 right-1 p-1.5 rounded-md bg-black/60 hover:bg-black/80 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                title="Ver en grande"
              >
                <ZoomIn className="h-[18px] w-[18px]" />
              </button>
            </div>
            <HistoryNav history={history} effectiveIndex={effectiveIndex} onNavigate={navigateTo} onDelete={deleteFromHistory} />
          </div>
        ) : status === "generating" ? (
          <div className="flex items-center gap-1.5 text-[15px] text-purple-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Generando...
          </div>
        ) : null}

        {status === "error" && nodeData.errorMessage && (
          <div className="flex items-center gap-1.5 text-[15px] text-red-400">
            <AlertCircle className="h-4 w-4" />
            <span className="truncate">{nodeData.errorMessage}</span>
          </div>
        )}
      </div>

      {/* Output handle */}
      <Handle type="source" position={Position.Right} id={HANDLE_IDS.OUTPUT_IMAGE}
        className="!w-3 !h-3 !bg-purple-500 !border-2 !border-background" title="Image output" />

      <ResizeHandle minWidth={220} minHeight={140} />

      {viewerOpen && displayUrl && (
        <MediaViewerModal
          projectId={projectId}
          entries={viewerEntries.length > 0 ? viewerEntries : undefined}
          entry={
            viewerEntries.length > 0
              ? undefined
              : {
                  url: displayUrl,
                  type: "image",
                  messageId: nodeData.outputMessageId,
                  modelName: nodeData.modelName,
                }
          }
          initialIndex={effectiveIndex >= 0 ? effectiveIndex : 0}
          metadata={{
            label: nodeData.label,
            prompt: nodeData.prompt,
            negativePrompt: nodeData.negativePrompt,
            aspectRatio: nodeData.aspectRatio,
            resolution: nodeData.resolution,
            seed: nodeData.seed,
          }}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </div>
  );
});
