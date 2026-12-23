"use client";

import { X, Play, Trash2, MessageSquare, ImageIcon, Video, Loader2, Lock, Unlock, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Node } from "@xyflow/react";
import type { CanvasNodeData, TextNodeData, ImageNodeData, VideoNodeData, HANDLE_IDS } from "../lib/canvas-types";
import { HANDLE_IDS as HANDLES, baseHandleId } from "../lib/canvas-types";
import type { CanvasGenerationConfig, CanvasModel } from "../canvas-workspace";
import { getVideoCapabilities, reconcileVideoSettings, veoForcesEightSeconds } from "../lib/video-capabilities";
import { useCanvasContext } from "../canvas-context";
import { supportsTextThinking } from "@/lib/text-thinking";
import { LookChips, PromptGuide } from "@/components/studio/prompt-guide";
import { CharacterInheritedSection } from "./character-inherited-section";
import { thumbUrl } from "../lib/thumb";
import type { CharacterNodeData, LinkedNodeData } from "../lib/canvas-types";
import { stageForImageOutput } from "../lib/character";
import { linkedStageForEdge } from "../lib/linked";
import { galleryOutput, lookupFrom } from "../lib/node-outputs";
import { CharacterStagePicker } from "../edges/character-stage-picker";
import { handleName } from "../lib/connect-candidates";

interface NodeConfigPanelProps {
  node: Node;
  nodes: Node[];
  generationConfig: CanvasGenerationConfig[];
  edges: Array<{ id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null; data?: { priority?: number | null } | null }>;
  onUpdateData: (nodeId: string, updates: Partial<CanvasNodeData>) => void;
  // Lleva la vista a otro nodo y lo selecciona.
  onFocusNode?: (nodeId: string) => void;
  onUpdateEdgePriority?: (edgeId: string, priority: number | null) => void;
  onDelete: (nodeId: string) => void;
  onExecute: (nodeId: string) => void;
  isExecuting: boolean;
  onClose: () => void;
}

const typeIcons = {
  text: MessageSquare,
  image: ImageIcon,
  video: Video,
};

const typeColors = {
  text: "text-blue-400",
  image: "text-purple-400",
  video: "text-amber-400",
};

// Map node type to generation_type for config lookup
const typeToGenType: Record<string, string> = {
  text: "text",
  image: "image",
  video: "video",
};

export function NodeConfigPanel({
  node,
  nodes,
  generationConfig,
  edges,
  onUpdateData,
  onUpdateEdgePriority,
  onDelete,
  onExecute,
  isExecuting,
  onClose,
  onFocusNode,
}: NodeConfigPanelProps) {
  const { canEdit, projectId } = useCanvasContext();
  const data = node.data as unknown as CanvasNodeData;
  const type = node.type as "text" | "image" | "video";
  const Icon = typeIcons[type] || MessageSquare;
  const isGenerating = data.status === "generating";
  const isLocked = data.locked === true;

  // Imagen alimentada por un Personaje (etapa): el panel muestra lo heredado.
  const inheritsFromCharacter = edges.some(
    (e) => e.target === node.id && baseHandleId(e.targetHandle) === HANDLES.INPUT_PROMPT &&
      nodes.find((n) => n.id === e.source)?.type === "character",
  );

  // Check if a params node is connected (handle can come in from the left or top twin)
  const paramsEdge = edges.find((e) => e.target === node.id && baseHandleId(e.targetHandle) === HANDLES.INPUT_PARAMS);
  const paramsNode = paramsEdge ? nodes.find((n) => n.id === paramsEdge.source) : null;
  const paramsData = paramsNode?.data as Record<string, unknown> | null;
  const hasParams = !!paramsData;
  const isReadOnly = isLocked || hasParams;

  // Get models for this node type from generation config
  const genType = typeToGenType[type];
  const typeConfig = generationConfig.find((c) => c.generation_type === genType);
  const availableModels = typeConfig?.models || [];

  // Resolve current model name
  const nodeData = data as TextNodeData | ImageNodeData | VideoNodeData;
  const selectedModel = nodeData.modelId
    ? availableModels.find((m) => m.id === nodeData.modelId)
    : availableModels.find((m) => m.is_default) || availableModels[0];

  // Video nodes: detect image inputs that make the Gemini API force 8s, so the
  // duration picker can disable 4s/6s instead of silently overriding the choice.
  const videoInputEdges = edges.filter((e) => e.target === node.id);
  const hasFirstFrame = videoInputEdges.some((e) => baseHandleId(e.targetHandle) === HANDLES.INPUT_FIRST_FRAME);
  const hasInterpolation =
    hasFirstFrame &&
    videoInputEdges.some((e) => baseHandleId(e.targetHandle) === HANDLES.INPUT_LAST_FRAME);
  const hasReference = videoInputEdges.some((e) => baseHandleId(e.targetHandle) === HANDLES.INPUT_REFERENCE);

  // Video capabilities of the selected model, needed at panel scope because the
  // negative prompt textarea renders outside VideoSettings.
  const videoCaps = type === "video" ? getVideoCapabilities(selectedModel) : null;

  // Edges de referencia entrantes. La lista se muestra desde la primera (para
  // ver qué imagen llega); el control de prioridad aparece con 2+ y el
  // arrobado @refN (video Omni y Seedance/OpenRouter) desde la primera.
  const referenceEdges = (type === "image" || type === "video")
    ? edges.filter((e) => e.target === node.id && e.id && baseHandleId(e.targetHandle) === HANDLES.INPUT_REFERENCE)
    : [];
  const supportsRefMentions = type === "video" && !!videoCaps?.supportsRefMentions;
  const showReferenceSection = referenceEdges.length >= 1;
  // Conexiones que vienen de un Personaje y eligen etapa (IMAGEN de un
  // Personaje local o vinculado, PROMPT de un vinculado): el mismo selector
  // que está sobre la conexión, para no tener que buscarlo en el canvas.
  const stageEdges = edges.filter((e) => {
    if (e.target !== node.id || !e.id) return false;
    const h = baseHandleId(e.sourceHandle);
    if (h === HANDLES.OUTPUT_CHARACTER_IMAGE) return true;
    return h === HANDLES.OUTPUT_CHARACTER && nodes.find((n) => n.id === e.source)?.type === "linked";
  });
  // Fotogramas inicial/final del video (inicial primero).
  const frameEdges = type === "video"
    ? videoInputEdges
        .filter((e) => [HANDLES.INPUT_FIRST_FRAME, HANDLES.INPUT_LAST_FRAME].includes(baseHandleId(e.targetHandle) as never))
        .sort((a, b) => (baseHandleId(a.targetHandle) === HANDLES.INPUT_FIRST_FRAME ? 0 : 1) - (baseHandleId(b.targetHandle) === HANDLES.INPUT_FIRST_FRAME ? 0 : 1))
    : [];

  return (
    <div className="w-[360px] h-full border-l border-border bg-background flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
        <Icon className={`h-4 w-4 ${typeColors[type]}`} />
        <span className="text-sm font-medium flex-1">Configurar {type === "text" ? "Texto" : type === "image" ? "Imagen" : "Video"}</span>
        {canEdit && (
          <>
            <button
              onClick={() => onUpdateData(node.id, { locked: !isLocked } as Partial<CanvasNodeData>)}
              className={`p-1 rounded transition-colors ${isLocked ? "text-amber-500 bg-amber-500/10" : "text-muted-foreground hover:text-foreground"}`}
              title={isLocked ? "Desbloquear nodo" : "Bloquear nodo"}
            >
              {isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => {
                const connected = edges.some((e) => e.source === node.id || e.target === node.id);
                if (connected && !window.confirm("Este nodo tiene conexiones. ¿Eliminar?")) return;
                onDelete(node.id);
                onClose();
              }}
              className="p-1 rounded text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
              title="Eliminar nodo"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Locked banner */}
      {isLocked && !hasParams && (
        <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 text-amber-500 text-xs">
          <Lock className="h-3 w-3" /> Nodo bloqueado
        </div>
      )}
      {/* Params connected banner */}
      {hasParams && (
        <div className="flex items-center gap-2 px-4 py-2 text-xs" style={{ backgroundColor: "rgba(255,204,0,0.1)", color: "#fc0" }}>
          <Settings className="h-3 w-3" /> Parámetros externos ({paramsNode?.data ? (paramsNode.data as Record<string,unknown>).label as string : "Params"})
        </div>
      )}

      {/* Solo-lectura banner (no soy el editor de la sala) */}
      {!canEdit && (
        <div className="flex items-center gap-2 px-4 py-2 bg-muted text-muted-foreground text-xs">
          <Lock className="h-3 w-3" /> Solo lectura
        </div>
      )}

      {/* Content */}
      <div className={`flex-1 overflow-y-auto p-4 space-y-4 ${isLocked ? "opacity-50 pointer-events-none" : !canEdit ? "pointer-events-none" : ""}`}>
        {/* Imagen de una etapa de Personaje: lo heredado, editable aquí mismo */}
        {type === "image" && inheritsFromCharacter && (
          <CharacterInheritedSection imageNode={node} nodes={nodes} edges={edges} onUpdateData={onUpdateData} onFocusNode={onFocusNode} />
        )}

        {/* Prompt - always editable (unless locked) */}
        <div className="space-y-1.5">
          <Label className="text-xs">{inheritsFromCharacter ? "Prompt propio (se agrega al heredado)" : "Prompt"}</Label>
          <Textarea
            value={nodeData.prompt || ""}
            onChange={(e) => onUpdateData(node.id, { prompt: e.target.value } as Partial<CanvasNodeData>)}
            placeholder="Escribe el prompt..."
            className="text-sm min-h-[80px] resize-y"
          />
          {(type === "image" || type === "video") && (
            <div className="space-y-2 pt-1">
              {/* key: el deshacer de "Mejorar prompt" es de este nodo */}
              <PromptGuide
                key={node.id}
                kind={type}
                projectId={projectId}
                prompt={nodeData.prompt || ""}
                onPromptChange={(prompt) => onUpdateData(node.id, { prompt } as Partial<CanvasNodeData>)}
                look={(nodeData as ImageNodeData | VideoNodeData).look ?? []}
                onLookChange={(look) => onUpdateData(node.id, { look } as Partial<CanvasNodeData>)}
                hasReferences={referenceEdges.length > 0 || hasFirstFrame}
                disabled={isLocked || !canEdit}
              />
              <LookChips
                kind={type}
                look={(nodeData as ImageNodeData | VideoNodeData).look ?? []}
                onLookChange={(look) => onUpdateData(node.id, { look } as Partial<CanvasNodeData>)}
              />
            </div>
          )}
        </div>

        {/* Negative prompt - always editable for image/video (unless locked).
            Hidden for video models whose API has no negative prompt (Gemini Omni). */}
        {(type === "image" || (type === "video" && videoCaps?.supportsNegativePrompt !== false)) && (
          <div className="space-y-1.5">
            <Label className="text-xs">Prompt negativo</Label>
            <Textarea
              value={(nodeData as ImageNodeData | VideoNodeData).negativePrompt || ""}
              onChange={(e) => onUpdateData(node.id, { negativePrompt: e.target.value } as Partial<CanvasNodeData>)}
              placeholder="Lo que no quieres en la generación (opcional)"
              className="text-sm min-h-[50px] resize-y"
            />
          </div>
        )}

        {/* Prioridad de referencias — opt-in: todo parte en Neutro (orden de
            conexión, sin nota en el prompt). Al asignar un número a alguna,
            las referencias se reordenan y se inyecta la nota de prioridad. */}
        {stageEdges.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs">Etapas de Personajes</Label>
            {stageEdges.map((e) => {
              const src = nodes.find((n) => n.id === e.source);
              const sd = (src?.data ?? {}) as Record<string, unknown>;
              const snap = (sd as unknown as LinkedNodeData).linkSnapshot;
              const name = (src?.type === "linked" ? snap?.label : (sd.label as string)) || "Personaje";
              const isPrompt = baseHandleId(e.sourceHandle) === HANDLES.OUTPUT_CHARACTER;
              return (
                <div key={e.id} className="space-y-1 rounded-md border border-border/60 px-2 py-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{name}{src?.type === "linked" ? " (vinculado)" : ""}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {isPrompt ? "Prompt" : "Imagen"} → {handleName(e.targetHandle)}
                    </span>
                  </div>
                  <CharacterStagePicker
                    edgeId={e.id!}
                    characterId={e.source}
                    targetId={node.id}
                    dimmed={false}
                    promptOutput={isPrompt}
                    wide
                  />
                </div>
              );
            })}
          </div>
        )}

        {frameEdges.length > 0 && <FrameInputsList frameEdges={frameEdges} nodes={nodes} edges={edges} />}

        {showReferenceSection && onUpdateEdgePriority && (
          <ReferencePriorityList
            referenceEdges={referenceEdges}
            nodes={nodes}
            edges={edges}
            onUpdateEdgePriority={onUpdateEdgePriority}
            showRefNames={supportsRefMentions}
            maxReferences={videoCaps?.maxReferences}
          />
        )}

        {/* Settings section - hidden when params connected, disabled when locked */}
        {!hasParams && (
          <>
            {/* Model selector */}
            {availableModels.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-xs">Modelo</Label>
                <select
                  value={nodeData.modelId || ""}
                  onChange={(e) => {
                    const modelId = e.target.value ? Number(e.target.value) : undefined;
                    const model = modelId ? availableModels.find((m) => m.id === modelId) : (availableModels.find((m) => m.is_default) || availableModels[0]);
                    const patch: Partial<CanvasNodeData> = { modelId, modelName: model?.display_name } as Partial<CanvasNodeData>;
                    // For video nodes: snap duration/aspect/resolution to a valid combo for the new model.
                    if (type === "video") {
                      const caps = getVideoCapabilities(model);
                      const videoData = data as VideoNodeData;
                      const reconciled = reconcileVideoSettings(
                        { duration: videoData.duration, aspectRatio: videoData.aspectRatio, resolution: videoData.resolution },
                        caps,
                      );
                      Object.assign(patch, reconciled);
                    }
                    onUpdateData(node.id, patch);
                  }}
                  className="w-full h-8 rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">
                    {availableModels.find((m) => m.is_default)?.display_name || availableModels[0]?.display_name || "Auto"} (default)
                  </option>
                  {availableModels.filter((m) => !m.is_default).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name}
                    </option>
                  ))}
                </select>
                {selectedModel && (
                  <p className="text-[10px] text-muted-foreground">
                    Usando: <span className="font-medium text-foreground/70">{selectedModel.display_name}</span>
                    {selectedModel.api_backend && <span className="ml-1 opacity-60">({selectedModel.api_backend})</span>}
                  </p>
                )}
              </div>
            )}

            {/* Type-specific settings */}
            {type === "text" && <TextSettings data={data as TextNodeData} onUpdate={(u) => onUpdateData(node.id, u as Partial<CanvasNodeData>)} models={availableModels} />}
            {type === "image" && <ImageSettings data={data as ImageNodeData} onUpdate={(u) => onUpdateData(node.id, u as Partial<CanvasNodeData>)} />}
            {type === "video" && <VideoSettings data={data as VideoNodeData} model={selectedModel} hasFirstFrame={hasFirstFrame} hasInterpolation={hasInterpolation} hasReference={hasReference} onUpdate={(u) => onUpdateData(node.id, u as Partial<CanvasNodeData>)} />}
          </>
        )}

        {/* Output preview */}
        {data.status === "completed" && (
          <div className="space-y-1.5">
            <Label className="text-xs">Resultado</Label>
            {type === "text" && (data as TextNodeData).outputText && (
              <div className="bg-muted/50 rounded-md p-3 text-xs max-h-[200px] overflow-y-auto whitespace-pre-wrap">
                {(data as TextNodeData).outputText}
              </div>
            )}
            {type === "image" && (data as ImageNodeData).outputUrl && (
              <img
                src={thumbUrl((data as ImageNodeData).outputUrl, 828)}
                alt="Generated"
                className="w-full rounded-md"
              />
            )}
            {type === "video" && (data as VideoNodeData).outputUrl && (
              <video
                src={(data as VideoNodeData).outputUrl}
                controls
                className="w-full rounded-md"
              />
            )}
          </div>
        )}

        {data.status === "error" && data.errorMessage && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-md p-3 text-xs text-red-400">
            {data.errorMessage}
          </div>
        )}
      </div>

      {/* Footer actions — en solo-ver no se puede ejecutar */}
      {canEdit && (
        <div className="flex items-center gap-2 px-4 py-3 border-t border-border">
          <Button
            size="sm"
            onClick={() => onExecute(node.id)}
            disabled={isGenerating || isExecuting || isLocked}
            title={hasParams ? "Ejecutar con parámetros externos" : undefined}
            className="flex-1 gap-1.5"
          >
            {isGenerating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            {isGenerating ? "Generando..." : "Generar"}
          </Button>
        </div>
      )}
    </div>
  );
}

// Qué imagen trae una conexión de imagen (referencia o fotograma): miniatura,
// nombre del origen y cuántas imágenes aporta.
function imageSourceInfo(
  edge: { id?: string; source: string; sourceHandle?: string | null },
  nodes: Node[],
  edges: Array<{ id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }>,
): { url: string | null; label: string; count: number } {
  const sourceId = edge.source;
  const source = nodes.find((n) => n.id === sourceId);
  if (!source) return { url: null, label: sourceId, count: 0 };
  const d = source.data as Record<string, unknown>;
  const label = (d.label as string) || source.type || sourceId;
  // Salida IMAGEN de un Personaje (local o vinculado): la etapa elegida en la conexión.
  if (baseHandleId(edge.sourceHandle) === HANDLES.OUTPUT_CHARACTER_IMAGE && edge.id) {
    if (source.type === "linked") {
      const stage = linkedStageForEdge(d as unknown as LinkedNodeData, edge.id);
      return { url: stage?.imageUrl ?? null, label: stage ? `${label} · ${stage.name}` : label, count: stage?.imageUrl ? 1 : 0 };
    }
    const stage = stageForImageOutput(d as unknown as CharacterNodeData, edge.id);
    const img = stage?.imageNodeId ? nodes.find((n) => n.id === stage.imageNodeId) : undefined;
    const url = ((img?.data as Record<string, unknown> | undefined)?.outputUrl as string) || null;
    return { url, label: stage ? `${label} · ${stage.name}` : label, count: url ? 1 : 0 };
  }
  if (source.type === "static-image") {
    const url = (d.imageUrl as string) || null;
    return { url, label, count: url ? 1 : 0 };
  }
  // Imagen vinculada de otro canvas.
  if (source.type === "linked") {
    const snap = (d as unknown as LinkedNodeData).linkSnapshot;
    const url = snap?.kind === "image" ? snap.imageUrl : null;
    return { url, label: snap?.label ? `${snap.label} (vinculada)` : label, count: url ? 1 : 0 };
  }
  if (source.type === "static-image-group") {
    const images = galleryOutput(source as never, lookupFrom(nodes as never), edges as never);
    return { url: images[0]?.url || null, label: `${label} (${images.length})`, count: images.length };
  }
  if (source.type === "image") {
    const url = (d.outputUrl as string) || null;
    return { url, label, count: url ? 1 : 0 };
  }
  return { url: null, label, count: 0 };
}

// Fotogramas inicial/final conectados a un video (solo se ven; no tienen prioridad).
function FrameInputsList({
  frameEdges,
  nodes,
  edges,
}: {
  frameEdges: Array<{ id?: string; source: string; sourceHandle?: string | null; targetHandle?: string | null }>;
  nodes: Node[];
  edges: Array<{ id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }>;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">Fotogramas</Label>
      <div className="space-y-1">
        {frameEdges.map((edge) => {
          const { url, label } = imageSourceInfo(edge, nodes, edges);
          const kind = baseHandleId(edge.targetHandle) === HANDLES.INPUT_FIRST_FRAME ? "Inicial" : "Final";
          return (
            <div key={edge.id ?? edge.source} className="flex items-center gap-2 rounded-md border border-border/60 px-2 py-1.5">
              {url ? (
                <img src={thumbUrl(url, 128)} alt={label} className="h-8 w-8 rounded object-cover shrink-0" />
              ) : (
                <div className="h-8 w-8 rounded bg-muted shrink-0" />
              )}
              <div className="flex flex-col flex-1 min-w-0">
                <span className="text-xs truncate" title={label}>{label}</span>
                <span className="text-[10px] text-muted-foreground">{url ? kind : `${kind} · sin imagen aún`}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Prioridad de referencias ---

function ReferencePriorityList({
  referenceEdges,
  nodes,
  edges,
  onUpdateEdgePriority,
  showRefNames = false,
  maxReferences,
}: {
  referenceEdges: Array<{ id?: string; source: string; sourceHandle?: string | null; data?: { priority?: number | null } | null }>;
  nodes: Node[];
  edges: Array<{ id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }>;
  onUpdateEdgePriority: (edgeId: string, priority: number | null) => void;
  // Video Omni / Seedance: muestra el nombre @refN de cada referencia
  // (arrobable en el prompt; el backend lo traduce al marcador nativo).
  showRefNames?: boolean;
  maxReferences?: number;
}) {
  const anyPrioritized = referenceEdges.some((e) => e.data?.priority != null);

  const infoFor = (edge: { id?: string; source: string; sourceHandle?: string | null }) => imageSourceInfo(edge, nodes, edges);

  // Orden efectivo = el mismo que usa la ejecución: prioridad asc primero,
  // neutras después en orden de conexión (sort estable). Los nombres @refN
  // se asignan por imagen aportada en ese orden; una referencia sin imagen
  // todavía (nodo no generado) no consume número.
  const ordered = [...referenceEdges].sort(
    (a, b) => (a.data?.priority ?? Infinity) - (b.data?.priority ?? Infinity)
  );
  const nameByEdgeId = new Map<string, string | null>();
  let refIdx = 1;
  for (const edge of ordered) {
    const { count } = infoFor(edge);
    if (count === 0) {
      nameByEdgeId.set(edge.id!, null);
      continue;
    }
    nameByEdgeId.set(edge.id!, count === 1 ? `@ref${refIdx}` : `@ref${refIdx}…@ref${refIdx + count - 1}`);
    refIdx += count;
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{showRefNames || referenceEdges.length < 2 ? "Referencias" : "Prioridad de referencias"}</Label>
      <div className="space-y-1">
        {ordered.map((edge) => {
          const { url, label } = infoFor(edge);
          const priority = edge.data?.priority ?? null;
          const refName = nameByEdgeId.get(edge.id!) ?? null;
          return (
            <div key={edge.id} className="flex items-center gap-2 rounded-md border border-border/60 px-2 py-1.5">
              {url ? (
                <img src={thumbUrl(url, 128)} alt={label} className="h-8 w-8 rounded object-cover shrink-0" />
              ) : (
                <div className="h-8 w-8 rounded bg-muted shrink-0" />
              )}
              <div className="flex flex-col flex-1 min-w-0">
                <span className="text-xs truncate" title={label}>{label}</span>
                {showRefNames && (
                  refName ? (
                    <span className="text-[10px] font-mono text-amber-700 dark:text-amber-400">{refName}</span>
                  ) : (
                    <span className="text-[10px] text-muted-foreground">sin imagen aún</span>
                  )
                )}
              </div>
              {referenceEdges.length >= 2 && (
                <select
                  value={priority ?? ""}
                  onChange={(e) => onUpdateEdgePriority(edge.id!, e.target.value === "" ? null : Number(e.target.value))}
                  className={`h-7 rounded-md border bg-background px-1.5 text-xs ${
                    priority != null ? "border-purple-500/50 text-purple-400" : "border-input text-muted-foreground"
                  }`}
                >
                  <option value="">Neutro</option>
                  {referenceEdges.map((_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
      {referenceEdges.length >= 2 && (
        <p className="text-[10px] text-muted-foreground">
          {anyPrioritized
            ? "Las referencias con número van primero (1 = domina) y el prompt indica al modelo que respete ese orden. Las neutras van después, en orden de conexión."
            : "Neutro = comportamiento normal (orden de conexión, sin instrucción extra). Asigna números solo si quieres que una referencia prevalezca sobre otra."}
        </p>
      )}
      {showRefNames && (
        <p className="text-[10px] text-amber-700/90 dark:text-amber-400/80">
          Puedes mencionar @ref1, @ref2… dentro del prompt para dirigir una referencia específica
          (se traduce automáticamente al marcador nativo del modelo). Si cambias prioridades, los
          nombres se reasignan según el nuevo orden.{maxReferences ? ` El modelo usa como máximo ${maxReferences} referencias.` : ""}
        </p>
      )}
    </div>
  );
}

// --- Type-specific settings ---

function TextSettings({ data, onUpdate, models }: { data: TextNodeData; onUpdate: (u: Partial<TextNodeData>) => void; models: CanvasModel[] }) {
  // Check if selected model supports thinking
  const selectedModel = data.modelId
    ? models.find((m) => m.id === data.modelId)
    : models.find((m) => m.is_default) || models[0];
  const supportsThinking = supportsTextThinking(selectedModel?.model_id);

  return (
    <>
      {/* Output as prompt toggle */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-xs">Modo de salida</Label>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => onUpdate({ outputAsPrompt: true })}
            className={`flex-1 px-2.5 py-1.5 text-xs rounded-md border transition-colors ${
              data.outputAsPrompt !== false
                ? "bg-purple-500/15 text-purple-400 border-purple-500/30"
                : "border-border hover:bg-accent"
            }`}
          >
            Prompt
          </button>
          <button
            onClick={() => onUpdate({ outputAsPrompt: false })}
            className={`flex-1 px-2.5 py-1.5 text-xs rounded-md border transition-colors ${
              data.outputAsPrompt === false
                ? "bg-blue-500/15 text-blue-400 border-blue-500/30"
                : "border-border hover:bg-accent"
            }`}
          >
            Libre
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground">
          {data.outputAsPrompt !== false
            ? "El modelo responderá solo con un prompt limpio para nodos downstream"
            : "El modelo responderá libremente sin restricción de formato"}
        </p>
      </div>

      {/* Reasoning / Thinking level */}
      {supportsThinking && (
        <div className="space-y-1.5">
          <Label className="text-xs">Razonamiento</Label>
          <div className="flex gap-1.5 flex-wrap">
            {([
              { value: "none", label: "Off" },
              { value: "low", label: "Bajo" },
              { value: "medium", label: "Medio" },
              { value: "high", label: "Alto" },
            ] as const).map((level) => (
              <button
                key={level.value}
                onClick={() => onUpdate({ thinkingLevel: level.value })}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  (data.thinkingLevel || "none") === level.value
                    ? "bg-purple-500/15 text-purple-400 border-purple-500/30"
                    : "border-border hover:bg-accent"
                }`}
              >
                {level.label}
              </button>
            ))}
          </div>
          {data.thinkingLevel && data.thinkingLevel !== "none" && (
            <p className="text-[10px] text-purple-400/70">
              {data.thinkingLevel === "low" ? "~1K tokens" : data.thinkingLevel === "medium" ? "~8K tokens" : "~24K tokens"} de razonamiento
            </p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs">Instrucciones del sistema</Label>
        <Textarea
          value={data.systemInstruction || ""}
          onChange={(e) => onUpdate({ systemInstruction: e.target.value })}
          placeholder="Instrucciones del sistema (opcional)"
          className="text-sm min-h-[60px] resize-y"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Temperatura</Label>
          <Input
            type="number"
            min={0}
            max={2}
            step={0.1}
            value={data.temperature ?? 1.0}
            onChange={(e) => onUpdate({ temperature: parseFloat(e.target.value) })}
            className="h-8 text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Máximo de tokens</Label>
          <Input
            type="number"
            min={1}
            max={1000000}
            value={data.maxOutputTokens ?? 8192}
            onChange={(e) => onUpdate({ maxOutputTokens: parseInt(e.target.value) })}
            className="h-8 text-sm"
          />
        </div>
      </div>
    </>
  );
}

function ImageSettings({ data, onUpdate }: { data: ImageNodeData; onUpdate: (u: Partial<ImageNodeData>) => void }) {
  return (
    <>
      <div className="space-y-1.5">
        <Label className="text-xs">Proporción</Label>
        <div className="flex gap-1.5 flex-wrap">
          {["16:9", "9:16", "1:1", "4:3", "3:4"].map((ar) => (
            <button
              key={ar}
              onClick={() => onUpdate({ aspectRatio: ar })}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                data.aspectRatio === ar
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {ar}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Resolución</Label>
        <div className="flex gap-1.5">
          {["1K", "2K", "4K"].map((res) => (
            <button
              key={res}
              onClick={() => onUpdate({ resolution: res })}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                data.resolution === res
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {res}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function VideoSettings({ data, model, hasFirstFrame, hasInterpolation, hasReference, onUpdate }: { data: VideoNodeData; model?: CanvasModel; hasFirstFrame?: boolean; hasInterpolation?: boolean; hasReference?: boolean; onUpdate: (u: Partial<VideoNodeData>) => void }) {
  // Options come from per-model capabilities so each backend (VEO / xAI / Kling /
  // OpenRouter Seedance) shows only the values it can actually accept.
  const caps = getVideoCapabilities(model);
  // VEO-specific quirk: 1080p / 4K only work at 8s.
  const isVeo = !model?.api_backend || model.api_backend === "gemini" || model.api_backend === "vertex";

  // VEO on the Gemini API silently forces 8s with 1080p/4K, reference images or
  // first+last interpolation. Surface that here so 4s/6s are clearly unavailable
  // instead of being accepted and overridden behind the user's back.
  const forced8s = veoForcesEightSeconds(model, { resolution: data.resolution, hasInterpolation, hasReference });
  const forced8sLabel =
    forced8s === "resolution" ? `${data.resolution} obliga a 8s`
    : forced8s === "interpolation" ? "first + last frame obliga a 8s"
    : forced8s === "reference" ? "las imágenes de referencia obligan a 8s"
    : null;
  // When 8s is forced, show 8s as the effective selection regardless of the
  // stored value (the backend will generate 8s anyway).
  const effectiveDuration = forced8s ? 8 : data.duration;

  return (
    <>
      {caps.hasDurationControl === false ? (
        <div className="space-y-1.5">
          <Label className="text-xs">Duración</Label>
          <p className="text-[10px] text-muted-foreground">
            La duración la decide el modelo: pídela en el prompt (p. ej. &quot;un clip de 10 segundos&quot;).
          </p>
        </div>
      ) : (
      <div className="space-y-1.5">
        <Label className="text-xs">Duración</Label>
        {caps.durations.length > 12 ? (
          // Listas largas (Seedance 2.5: 4..30s) → select en vez de 27 botones.
          <select
            value={effectiveDuration}
            onChange={(e) => onUpdate({ duration: Number(e.target.value) })}
            className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
          >
            {caps.durations.map((d) => (
              <option key={d} value={d}>{d}s</option>
            ))}
          </select>
        ) : (
        <div className="flex gap-1.5 flex-wrap">
          {caps.durations.map((d) => {
            const disabled = !!forced8s && d !== 8;
            return (
              <button
                key={d}
                disabled={disabled}
                onClick={() => { if (!disabled) onUpdate({ duration: d }); }}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  effectiveDuration === d
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:bg-accent"
                } ${disabled ? "opacity-40 cursor-not-allowed hover:bg-transparent" : ""}`}
                title={disabled && forced8sLabel ? `No disponible: ${forced8sLabel} (Veo en Gemini API)` : undefined}
              >
                {d}s
              </button>
            );
          })}
        </div>
        )}
        {forced8sLabel && (
          <p className="text-[10px] text-amber-500">En Veo (Gemini API), {forced8sLabel}. 4s/6s solo en 720p sin imágenes.</p>
        )}
      </div>
      )}
      <div className="space-y-1.5">
        <Label className="text-xs">Proporción</Label>
        <div className="flex gap-1.5 flex-wrap">
          {caps.aspectRatios.map((ar) => (
            <button
              key={ar}
              onClick={() => onUpdate({ aspectRatio: ar })}
              className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                data.aspectRatio === ar
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {ar}
            </button>
          ))}
        </div>
      </div>
      {caps.hasResolutionControl === false ? (
        <div className="space-y-1.5">
          <Label className="text-xs">Resolución</Label>
          <p className="text-[10px] text-muted-foreground">720p · 24 fps fijo</p>
        </div>
      ) : (
      <div className="space-y-1.5">
        <Label className="text-xs">Resolución</Label>
        <div className="flex gap-1.5 flex-wrap">
          {caps.resolutions.map((res) => {
            const needsDuration8 = isVeo && (res === "1080p" || res === "4K");
            return (
              <button
                key={res}
                onClick={() => {
                  const updates: Partial<VideoNodeData> = { resolution: res };
                  if (needsDuration8 && data.duration !== 8) updates.duration = 8;
                  onUpdate(updates);
                }}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  data.resolution === res
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:bg-accent"
                }`}
                title={needsDuration8 ? "Solo disponible con duración de 8s" : undefined}
              >
                {res}{needsDuration8 ? " (8s)" : ""}
              </button>
            );
          })}
          {data.resolution && !caps.resolutions.includes(data.resolution) && (
            <p className="text-[10px] text-amber-500 mt-1">Resolución no soportada por este modelo, selecciona otra</p>
          )}
        </div>
      </div>
      )}
      {caps.supportsAudio && (
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={data.audioEnabled}
            onChange={(e) => onUpdate({ audioEnabled: e.target.checked })}
            id="audio-enabled"
            className="rounded"
          />
          <Label htmlFor="audio-enabled" className="text-xs">Audio habilitado</Label>
        </div>
      )}
      {caps.audioAlwaysOn && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="px-2 py-0.5 rounded-md bg-muted text-[10px] font-medium">Audio integrado</span>
          <span className="text-[10px]">siempre activo, no se puede desactivar</span>
        </div>
      )}
      {caps.hasDurationControl === false && (
        <p className="text-[10px] text-muted-foreground">
          Modo: {hasFirstFrame ? "imagen a video (usa la imagen conectada como primer frame)" : "texto a video"}
        </p>
      )}
      {caps.hints && caps.hints.length > 0 && (
        <ul className="space-y-0.5">
          {caps.hints.map((hint) => (
            <li key={hint} className="text-[10px] text-muted-foreground">• {hint}</li>
          ))}
        </ul>
      )}
    </>
  );
}
