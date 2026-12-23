"use client";

import { cn, isPhone } from "@/lib/utils";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useSession } from "next-auth/react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  MiniMap,
  useNodesState,
  useEdgesState,
  useReactFlow,
  useStoreApi,
  addEdge,
  BackgroundVariant,
  SelectionMode,
  NodeToolbar,
  Position,
  type Connection,
  type NodeTypes,
  type NodeProps,
  type OnConnect,
  type Node,
  type Edge,
  Panel,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { SnapGuidesOverlay, useSnapPrefs } from "./snap-guides-overlay";
import { CollapsedNodeStyles } from "./nodes/lod";
import { usePinchZoomOverNodes } from "./hooks/use-pinch-zoom-over-nodes";
import { computeSnap, intersects, unionBox, type Box, type Guide } from "./lib/snap-guides";

import { TextNodeComponent } from "./nodes/text-node";
import { TextPracticanteNodeComponent } from "./nodes/text-practicante-node";
import { ImageNodeComponent } from "./nodes/image-node";
import { VideoNodeComponent } from "./nodes/video-node";
import { NoteNodeComponent } from "./nodes/note-node";
import { StaticTextNodeComponent } from "./nodes/static-text-node";
import { StaticImageNodeComponent } from "./nodes/static-image-node";
import { StaticImageGroupNodeComponent } from "./nodes/static-image-group-node";
import { ParamsNodeComponent } from "./nodes/params-node";
import { ScriptNodeComponent } from "./nodes/script-node";
import { SceneNodeComponent } from "./nodes/scene-node";
import { ParamsSceneNodeComponent } from "./nodes/params-scene-node";
import { freeSpot } from "./lib/free-spot";
import { AI_NODE_TYPES } from "./lib/execution-core";
import { CanvasDock, CanvasStatus, CanvasToolbar } from "./canvas-toolbar";
import { NodeConfigPanel } from "./panels/node-config-panel";
import { PracticanteConfigPanel } from "./panels/practicante-config-panel";
import { ScriptConfigPanel } from "./panels/script-config-panel";
import { DryRunPanel } from "./panels/dryrun-panel";
import { HistoryPanel } from "./panels/history-panel";
import { VideosPanel } from "./panels/videos-panel";
import { ImagesPanel } from "./panels/images-panel";
import { countCanvasImages } from "./lib/canvas-images";
import { useCanvasPersist } from "./hooks/use-canvas-persist";
import { useCanvasExecution } from "./hooks/use-canvas-execution";
import { useUndoRedo } from "./hooks/use-undo-redo";
import { isValidConnection, wouldCreateCycle, getCompatibleTargetTypes, getCompatibleSourceTypes } from "./lib/connection-rules";
import { autoLayoutPositions } from "./lib/auto-layout";
import { getDefaultNodeData, newCanvasNodeId, type CanvasNodeType, type CanvasNodeData, type LinkedNodeData, type CanvasEdge, HANDLE_IDS } from "./lib/canvas-types";
import { getDescendantNodes } from "./lib/topological-sort";
import { MessageSquare, ImageIcon, Video, Zap, StickyNote, ImagePlus, Images, Type, Settings, Bot, Sparkles, Film, Play, Loader2, UserRound, Link2 } from "lucide-react";
import { CanvasProvider, SelectedNodesProvider, StaleNodesProvider } from "./canvas-context";
import { describeStale, staleInputs } from "./lib/input-stamps";
import type { LinkUsage } from "./lib/canvas-types";
import { lookupFrom } from "./lib/node-outputs";
import { LabeledEdge } from "./edges/labeled-edge";
import { ImagePickerModal } from "@/components/chat/image-picker-modal";
import { useCollaboration } from "./hooks/use-collaboration";
import { SaveTemplateModal } from "./save-template-modal";
import { TemplatePicker } from "./template-picker";
import { LinkPicker } from "./link-picker";
import { LinkedNodeComponent } from "./nodes/linked-node";
import { buildClipboardPayload, writeCanvasClipboard, readCanvasClipboard, remapClipboardForPaste } from "./lib/canvas-clipboard";
import { CanvasAiBar, type CanvasAiResult } from "./canvas-ai-bar";
import { buildAssistSnapshot, placeNewNodes, relayoutMeasuredBlock, type AssistUndoRecord } from "./lib/ai-assist-apply";
import type { AssistPlan } from "@/lib/canvas-ai/assist-plan";
import { CharacterNodeComponent } from "./nodes/character-node";
import { LodZoomVar, useIsZoomedOut, withLod } from "./nodes/lod";
import { ZoomControls } from "./zoom-controls";
import { galleryImagesOf, planCharacterMaterialize } from "./lib/character";
import { handleName, listConnectCandidates, nodeTypeLabel, type ConnectCandidate, type HandleRef } from "./lib/connect-candidates";
import { ConnectPicker } from "./connect-picker";
import { planScriptMaterialize } from "./lib/script-materialize";
import { computeLinkPatches, fetchLinkResolutions } from "./lib/linked-sync";
import type { CharacterMaterializeResult, ScriptMaterializeOptions } from "./canvas-context";
import { CursorOverlay } from "./collaboration/cursor-overlay";
import { PresenceBar } from "./collaboration/presence-bar";
import { ConnectorGhost } from "./collaboration/connector-ghost";
import { useBusyScreen, useSelectedNodesPresence } from "@/components/studio/view-presence";

// "Pídele a la IA" está oculta: el canvas se edita desde Claude (MCP). El
// asistente y su ruta siguen; con true vuelve a aparecer.
const SHOW_AI_BAR: boolean = false;

const edgeTypes = {
  labeled: LabeledEdge,
};

// Las conexiones no se animan todas: con muchos nodos, redibujar cada línea
// punteada en cada cuadro hacía pesado el canvas. LabeledEdge anima solo las
// del nodo seleccionado o de uno que se está generando.
const defaultEdgeOptions = {
  type: "labeled",
  animated: false,
};

const EMPTY_GENERATION_CONFIG: CanvasGenerationConfig[] = [];
const noopImagePicker = () => {};

// Cada tipo va envuelto en withLod: con el canvas muy alejado se dibuja una
// tarjeta liviana en vez del nodo completo (ver nodes/lod.tsx).
const nodeTypes: NodeTypes = Object.fromEntries(
  Object.entries({
    text: TextNodeComponent,
    "text-practicante": TextPracticanteNodeComponent,
    image: ImageNodeComponent,
    video: VideoNodeComponent,
    "note": NoteNodeComponent,
    "static-text": StaticTextNodeComponent,
    "static-image": StaticImageNodeComponent,
    "static-image-group": StaticImageGroupNodeComponent,
    "params-text": ParamsNodeComponent,
    "params-image": ParamsNodeComponent,
    "params-video": ParamsNodeComponent,
    "params-scene": ParamsSceneNodeComponent,
    "script": ScriptNodeComponent,
    "character": CharacterNodeComponent,
    "scene": SceneNodeComponent,
    "linked": LinkedNodeComponent,
  } as NodeTypes).map(([type, comp]) => [type, withLod(comp as ComponentType<NodeProps>)]),
) as NodeTypes;

export interface CanvasModel {
  id: number;
  display_name: string;
  model_id: string;
  is_default: boolean;
  api_backend: string | null;
}

export interface CanvasGenerationConfig {
  generation_type: string;
  is_enabled: boolean;
  models: CanvasModel[];
}

// Nodos con panel de ajustes al seleccionarlos.
const PANEL_TYPES = ["text", "image", "video", "text-practicante", "script"];

interface CanvasWorkspaceProps {
  conversationId: number;
  projectId: number;
  generationConfig?: CanvasGenerationConfig[];
  onConversationCreated?: (newId: number) => void;
  emitNodeDataRef?: React.MutableRefObject<(nodeId: string, updates: Record<string, unknown>) => void>;
  openImagePicker?: (onSelect: (url: string) => void, title?: string) => void;
  // Abre otro canvas (vinculados: "Abrir original", "Usado en…").
  onOpenCanvas?: (conversationId: number, focusNodeId?: string) => void;
  // Nodo a centrar y seleccionar al cargar (al llegar desde otro canvas).
  focusNodeId?: string;
  onFocusHandled?: () => void;
}

function CanvasWorkspaceInner({ conversationId, projectId, generationConfig = EMPTY_GENERATION_CONFIG, onConversationCreated, emitNodeDataRef, openImagePicker, onOpenCanvas, focusNodeId, onFocusHandled }: CanvasWorkspaceProps) {
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<Node>([] as Node[]);
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState<Edge>([] as Edge[]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [canvasMode, setCanvasMode] = useState<"pan" | "select">("pan");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [videosOpen, setVideosOpen] = useState(false);
  const [imagesOpen, setImagesOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  // Toast transitorio para feedback de copy/paste de nodos.
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const copyToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Evita reabrir el picker en cada re-render: se auto-abre una sola vez por
  // conversación, al cargar un canvas vacío.
  const pickerShownForConvRef = useRef<number | null>(null);

  // Undo/redo
  const { takeSnapshot, undo, redo } = useUndoRedo(nodes, edges, setNodes, setEdges);

  const { screenToFlowPosition, flowToScreenPosition, fitView, getViewport, getZoom, setViewport } = useReactFlow();

  // Ajuste al arrastrar: guías inteligentes (bordes/centros de otros nodos) y
  // cuadrícula. Alt mientras se arrastra = movimiento libre.
  const [snapPrefs, setSnapPrefs] = useSnapPrefs();
  const snapPrefsRef = useRef(snapPrefs);
  snapPrefsRef.current = snapPrefs;
  const [snapGuides, setSnapGuides] = useState<Guide[]>([]);
  const snapGuidesKeyRef = useRef("");
  const altPressedRef = useRef(false);
  const dragActiveRef = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      altPressedRef.current = e.altKey;
    };
    const onBlur = () => {
      altPressedRef.current = false;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
  const showGuides = useCallback((guides: Guide[]) => {
    const key = JSON.stringify(guides);
    if (key === snapGuidesKeyRef.current) return;
    snapGuidesKeyRef.current = key;
    setSnapGuides(guides);
  }, []);

  // Al soltar se borran las líneas (el cambio final ya pasó por el ajuste).
  const endSnapDrag = useCallback(() => {
    dragActiveRef.current = false;
    showGuides([]);
  }, [showGuides]);

  /**
   * Pega el bloque arrastrado (uno o varios nodos) a los bordes o centros de
   * los nodos visibles. Se aplica a cada cuadro del arrastre y también al
   * cambio final (dragging=false), que React Flow calcula sin el ajuste.
   */
  const applySnapGuides = useCallback(
    (changes: Parameters<typeof onNodesChangeBase>[0]): Parameters<typeof onNodesChangeBase>[0] => {
      const moves = changes.filter(
        (c): c is Extract<typeof c, { type: "position" }> => c.type === "position" && !!c.position && c.dragging !== undefined,
      );
      if (moves.length === 0) return changes;
      const dragging = moves.some((c) => c.dragging);
      const wasDragging = dragActiveRef.current;
      dragActiveRef.current = dragging;
      // Teclado u otro cambio programático que no viene de un arrastre.
      if (!dragging && !wasDragging) return changes;
      if (!snapPrefsRef.current.guides || altPressedRef.current) {
        showGuides([]);
        return changes;
      }
      const byId = new Map(latestNodesRef.current.map((n) => [n.id, n]));
      const size = (n: Node) => ({
        w: n.measured?.width ?? n.width ?? 0,
        h: n.measured?.height ?? n.height ?? 0,
      });
      const moving = unionBox(
        moves.flatMap((c) => {
          const n = byId.get(c.id);
          return n ? [{ x: c.position!.x, y: c.position!.y, ...size(n) }] : [];
        }),
      );
      if (!moving) return changes;
      const { x: vx, y: vy, zoom } = getViewport();
      const rect = canvasContainerRef.current?.getBoundingClientRect();
      const view: Box = rect
        ? { x: -vx / zoom, y: -vy / zoom, w: rect.width / zoom, h: rect.height / zoom }
        : { x: -Infinity, y: -Infinity, w: Infinity, h: Infinity };
      const movingIds = new Set(moves.map((c) => c.id));
      const others: Box[] = [];
      for (const n of latestNodesRef.current) {
        if (movingIds.has(n.id) || n.hidden) continue;
        const b = { x: n.position.x, y: n.position.y, ...size(n) };
        if (b.w > 0 && b.h > 0 && intersects(b, view)) others.push(b);
      }
      // Umbral de 6 px en pantalla, a cualquier zoom.
      const { dx, dy, guides } = computeSnap(moving, others, 6 / zoom);
      showGuides(dragging ? guides : []);
      if (dx === 0 && dy === 0) return changes;
      return changes.map((c) =>
        c.type === "position" && c.position && movingIds.has(c.id)
          ? { ...c, position: { x: c.position.x + dx, y: c.position.y + dy } }
          : c,
      );
    },
    [getViewport, showGuides],
  );

  // Ref for collab emitters (avoids circular dependency with hooks declared later)
  const collabRef = useRef<{
    emitNodeMove: (id: string, x: number, y: number) => void;
    emitEdgeRemove: (edgeId: string) => void;
    emitNodeRemove: (nodeId: string) => void;
  }>({ emitNodeMove: () => {}, emitEdgeRemove: () => {}, emitNodeRemove: () => {} });

  // Persist ref para invocar desde callbacks declarados antes del hook.
  const persistRef = useRef<{
    moveNode: (id: string, x: number, y: number) => void;
    resizeNode: (id: string, width: number, height: number) => void;
    deleteNodes: (ids: string[]) => Promise<void>;
    deleteEdges: (ids: string[]) => Promise<void>;
  }>({
    moveNode: () => {},
    resizeNode: () => {},
    deleteNodes: async () => {},
    deleteEdges: async () => {},
  });

  // Wrap onNodesChange/onEdgesChange to take snapshots
  const onNodesChange = useCallback((rawChanges: Parameters<typeof onNodesChangeBase>[0]) => {
    const changes = applySnapGuides(rawChanges);
    // Cascade-remove: when a script or scene is deleted, also remove all its
    // downstream descendants (chained scenes, generated targets, etc.).
    // Scenes can't live without their script.
    const additionalRemoves = new Set<string>();
    for (const change of changes) {
      if (change.type !== "remove") continue;
      const node = nodes.find((n) => n.id === change.id);
      if (!node) continue;
      if (node.type !== "script" && node.type !== "scene") continue;

      const queue: string[] = [change.id];
      const visited = new Set<string>([change.id]);
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const e of edges) {
          if (e.source === current && !visited.has(e.target)) {
            visited.add(e.target);
            additionalRemoves.add(e.target);
            queue.push(e.target);
          }
        }
      }
    }

    const expandedChanges: Parameters<typeof onNodesChangeBase>[0] = [...changes];
    for (const id of additionalRemoves) {
      if (!changes.some((c) => c.type === "remove" && c.id === id)) {
        expandedChanges.push({ type: "remove", id });
      }
    }

    const hasMeaningful = expandedChanges.some((c) => c.type === "remove" || c.type === "add");
    if (hasMeaningful) takeSnapshot();
    onNodesChangeBase(expandedChanges);

    // Build set of all node IDs being removed and clean orphan edges that
    // touch any of them. Without this, edges remain in state pointing to
    // non-existent nodes, get persisted by autosave, and break re-materialize
    // with duplicate-ID errors.
    const allRemovedIds = new Set<string>();
    for (const change of expandedChanges) {
      if (change.type === "remove") allRemovedIds.add(change.id);
    }
    if (allRemovedIds.size > 0) {
      // Calcula los edges huérfanos antes del filter para persistir el delete.
      const orphanEdgeIds: string[] = [];
      for (const e of edges) {
        if (allRemovedIds.has(e.source) || allRemovedIds.has(e.target)) {
          orphanEdgeIds.push(e.id);
        }
      }
      setEdges((eds) =>
        eds.filter((e) => !allRemovedIds.has(e.source) && !allRemovedIds.has(e.target))
      );
      // El DELETE de nodos en el backend ya soft-deletea los edges incidentes,
      // pero igual mandamos el delete explícito por si los edges existieran sin
      // un nodo removido (caso teórico de desincronización).
      if (orphanEdgeIds.length > 0) persistRef.current.deleteEdges(orphanEdgeIds);
    }

    // Persistencia granular + broadcast a otros usuarios.
    const removedNodeIds: string[] = [];
    for (const change of expandedChanges) {
      if (change.type === "position" && change.position && !change.dragging) {
        persistRef.current.moveNode(change.id, change.position.x, change.position.y);
        collabRef.current.emitNodeMove(change.id, change.position.x, change.position.y);
      }
      // Resize manual terminado (resizing === false). Las mediciones automáticas
      // del montaje no traen `resizing`, así que no se persisten por error.
      if (change.type === "dimensions" && change.resizing === false && change.dimensions) {
        persistRef.current.resizeNode(change.id, change.dimensions.width, change.dimensions.height);
      }
      if (change.type === "remove") {
        removedNodeIds.push(change.id);
        collabRef.current.emitNodeRemove(change.id);
      }
    }
    if (removedNodeIds.length > 0) {
      persistRef.current.deleteNodes(removedNodeIds);
    }
  }, [onNodesChangeBase, takeSnapshot, nodes, edges, setEdges, applySnapGuides]);

  const onEdgesChange = useCallback((changes: Parameters<typeof onEdgesChangeBase>[0]) => {
    const hasMeaningful = changes.some((c) => c.type === "remove" || c.type === "add");
    if (hasMeaningful) takeSnapshot();
    onEdgesChangeBase(changes);

    const removedEdgeIds: string[] = [];
    for (const change of changes) {
      if (change.type === "remove") {
        removedEdgeIds.push(change.id);
        collabRef.current.emitEdgeRemove?.(change.id);
      }
    }
    if (removedEdgeIds.length > 0) {
      persistRef.current.deleteEdges(removedEdgeIds);
    }
  }, [onEdgesChangeBase, takeSnapshot]);
  const [realConversationId, setRealConversationId] = useState(conversationId);
  const creatingConvRef = useRef(false);
  // Espejo síncrono de realConversationId. La persistencia lee de acá: cuando
  // ensureConversation crea la conversación, el ref se setea ANTES del
  // re-render, así el saveNode inmediato del primer nodo ya tiene id válido.
  const realConversationIdRef = useRef<number | null>(conversationId || null);
  realConversationIdRef.current = realConversationId || null;
  // Cuando el cambio de realConversationId viene de ensureConversation (canvas
  // creado desde este cliente), el estado en memoria ya es el correcto y NO se
  // debe limpiar + recargar desde la BD (perdería el primer nodo agregado).
  const skipNextLoadRef = useRef(false);

  // Sync conversationId from parent (when it changes after creation)
  useEffect(() => {
    if (conversationId && conversationId !== realConversationId) {
      setRealConversationId(conversationId);
    }
  }, [conversationId]);

  // Create conversation in DB if it doesn't exist yet
  const ensureConversation = useCallback(async (): Promise<number> => {
    if (realConversationIdRef.current) return realConversationIdRef.current;
    if (creatingConvRef.current) {
      // Wait for ongoing creation (vía ref: el state en clausura queda stale)
      return new Promise((resolve) => {
        const check = setInterval(() => {
          if (realConversationIdRef.current) {
            clearInterval(check);
            resolve(realConversationIdRef.current);
          }
        }, 100);
      });
    }

    creatingConvRef.current = true;
    try {
      // Get a default model from the text config
      const textConfig = generationConfig.find((c) => c.generation_type === "text");
      const defaultModel = textConfig?.models?.find((m) => m.is_default) || textConfig?.models?.[0];

      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          model_id: defaultModel?.id || null,
          generation_type: "canvas",
          title: "Canvas",
        }),
      });

      if (!res.ok) throw new Error("Error creando conversación");
      const newConv = await res.json();
      const newId = newConv.id;
      realConversationIdRef.current = newId;
      skipNextLoadRef.current = true;
      // El canvas nuevo ya pasó por el selector de templates (se mostró con
      // id 0, antes de existir la conversación). Sin esto, al crear la
      // conversación con el primer nodo el selector se reabría: el id cambia
      // y el nodo todavía no está en el estado.
      pickerShownForConvRef.current = newId;
      setRealConversationId(newId);
      onConversationCreated?.(newId);
      return newId;
    } finally {
      creatingConvRef.current = false;
    }
  }, [projectId, generationConfig, onConversationCreated]);

  // Carga el canvas desde el servidor — reutilizable tras un restore.
  // Bloquea el autosave (isLoaded=false) durante el GET para no sobreescribir.
  const loadCanvas = useCallback(async (convId: number, resetSelection = true) => {
    setIsLoaded(false);
    if (resetSelection) setSelectedNodeId(null);
    try {
      const res = await fetch(`/api/conversations/${convId}/canvas`);
      if (res.ok) {
        const data = await res.json();
        const loadedNodes: Node[] = data.nodes || [];
        const loadedEdges: Edge[] = data.edges || [];
        setNodes(loadedNodes);
        setEdges(loadedEdges);
      }
    } catch (err) {
      console.error("Error loading canvas:", err);
    } finally {
      setIsLoaded(true);
    }
  }, [setNodes, setEdges]);

  // Load canvas state when the active conversation changes.
  useEffect(() => {
    // Conversación recién creada por ensureConversation: el estado en memoria
    // (ej. el primer nodo recién agregado) ES el estado real; recargar desde
    // la BD acá lo borraría.
    if (skipNextLoadRef.current) {
      skipNextLoadRef.current = false;
      return;
    }
    setIsLoaded(false);
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);

    if (!realConversationId) {
      setIsLoaded(true);
      return;
    }
    loadCanvas(realConversationId);
  }, [realConversationId, setNodes, setEdges, loadCanvas]);

  // Restore viewport from localStorage
  const defaultViewport = useMemo(() => {
    if (typeof window === "undefined") return { x: 0, y: 0, zoom: 1 };
    try {
      const saved = localStorage.getItem(`canvas-viewport-${realConversationId}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return { x: 0, y: 0, zoom: 1 };
  }, [realConversationId]);

  // Collaboration — declarado antes de la persistencia porque el lock de
  // edición (`canEdit`) sale de acá y la persistencia se corta cuando es false.
  const { data: session } = useSession();
  // Deps por valor: `session.user` cambia de identidad en cada revalidación
  // de next-auth (foco de ventana). useCollaboration solo mira user.id en sus
  // deps, así que no reconectaba, pero el memo se recalculaba sin motivo.
  const sessionUserId = (session?.user as unknown as { id?: number } | undefined)?.id;
  const sessionUserName = session?.user?.name;
  const sessionUserImage = session?.user?.image;
  const collabUser = useMemo(() => {
    if (sessionUserId == null) return undefined;
    return {
      id: Number(sessionUserId),
      name: sessionUserName || "Usuario",
      image: sessionUserImage,
    };
  }, [sessionUserId, sessionUserName, sessionUserImage]);

  const collab = useCollaboration({
    conversationId: realConversationId,
    enabled: isLoaded && realConversationId > 0,
    user: collabUser,
  });

  // Lock de edición: solo el primer usuario presente edita; el resto, solo-ver.
  const canEdit = collab.canEdit;
  // Nombre del editor actual (para el badge de solo-lectura). Solo relevante
  // cuando NO soy el editor. Si edita desde Claude no está en remoteUsers.
  const editorName = useMemo(() => {
    if (collab.editorUserId == null) return null;
    if (collab.editorUserId === collab.myUserId) return "tú";
    return collab.remoteUsers.find((u) => u.userId === collab.editorUserId)?.name ?? collab.editorName;
  }, [collab.editorUserId, collab.editorName, collab.myUserId, collab.remoteUsers]);

  // Persistencia granular: cada acción del usuario (add, move-stop, update,
  // delete, connect, disconnect) se persiste inmediatamente vía endpoints
  // granulares. Reemplaza el auto-save bulk que era destructivo en multi-user.
  // Con canEdit=false toda escritura se corta dentro del hook.
  const persist = useCanvasPersist(realConversationIdRef, canEdit);

  const handleCanvasRestored = useCallback(() => {
    if (!realConversationId) return;
    loadCanvas(realConversationId, false);
  }, [realConversationId, loadCanvas]);

  // Auto-abre el picker de templates al cargar un canvas vacío (una vez por
  // conversación; si el usuario lo cierra, puede reabrirlo desde el toolbar).
  useEffect(() => {
    if (!isLoaded || !canEdit) return;
    if (pickerShownForConvRef.current === realConversationId) return;
    pickerShownForConvRef.current = realConversationId;
    if (nodes.length === 0) setTemplatePickerOpen(true);
  }, [isLoaded, canEdit, realConversationId, nodes.length]);

  // Inserta un template estilo snippet: funciona sobre canvas vacío o con
  // contenido. El server inserta transaccionalmente con IDs remapeados y
  // devuelve los nodos/edges nuevos; acá se agregan al estado en vivo y se
  // emiten por el socket de colaboración (mismo flujo que agregar a mano).
  const applyTemplate = useCallback(async (templateId: number) => {
    if (!canEdit) return;
    const convId = await ensureConversation();
    // Ancla el template al centro del viewport visible.
    const flowPos = screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    const res = await fetch(`/api/conversations/${convId}/canvas/from-template`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId, position: flowPos }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
    }
    const data = await res.json();
    const insertedNodes = (data.nodes || []) as Node[];
    const insertedEdges = (data.edges || []) as Edge[];
    takeSnapshot();
    setNodes((nds) => [...nds, ...insertedNodes]);
    setEdges((eds) => [...eds, ...insertedEdges]);
    for (const node of insertedNodes) {
      collab.emitNodeAdd(node as unknown as Record<string, unknown>);
    }
    for (const edge of insertedEdges) {
      collab.emitEdgeAdd(edge as unknown as Record<string, unknown>);
    }
    setTemplatePickerOpen(false);
  }, [canEdit, ensureConversation, screenToFlowPosition, takeSnapshot, setNodes, setEdges, collab.emitNodeAdd, collab.emitEdgeAdd]);

  // --- Copy/paste de nodos (Ctrl+C / Ctrl+Shift+C / Ctrl+V) ---

  const showCopyToast = useCallback((msg: string) => {
    setCopyToast(msg);
    if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
    copyToastTimerRef.current = setTimeout(() => setCopyToast(null), 4000);
  }, []);

  useEffect(() => () => {
    if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
  }, []);

  // Copia la selección actual al clipboard del canvas (localStorage, así el
  // paste funciona también en otro canvas u otra pestaña). Con
  // includeDescendants se agrega la clausura de descendientes de cada nodo
  // seleccionado (mismo criterio que RUN ALL: el flujo que depende del nodo).
  // Copiar está permitido incluso en solo-ver; es una operación de lectura.
  const copySelection = useCallback((includeDescendants: boolean): boolean => {
    const selectedIds = new Set(
      nodes.filter((n) => n.selected || n.id === selectedNodeId).map((n) => n.id)
    );
    if (selectedIds.size === 0) return false;

    const allIds = new Set(selectedIds);
    if (includeDescendants) {
      for (const id of selectedIds) {
        for (const desc of getDescendantNodes(id, edges as unknown as CanvasEdge[])) {
          allIds.add(desc);
        }
      }
    }

    const toCopy = nodes.filter((n) => allIds.has(n.id));
    const payload = buildClipboardPayload(toCopy, edges);
    writeCanvasClipboard(payload);

    const n = payload.nodes.length;
    const m = payload.edges.length;
    if (includeDescendants) {
      showCopyToast(
        `Flujo copiado: ${n} nodo${n === 1 ? "" : "s"} y ${m} conexi${m === 1 ? "ón" : "ones"} · Ctrl+V para pegar`
      );
    } else {
      // Si el nodo tiene flujo aguas abajo que NO se copió, sugiere el atajo.
      const hasDownstream = edges.some((e) => allIds.has(e.source) && !allIds.has(e.target));
      showCopyToast(
        `${n} nodo${n === 1 ? "" : "s"} copiado${n === 1 ? "" : "s"} · Ctrl+V para pegar` +
        (hasDownstream ? " · Ctrl+Shift+C copia también todo el flujo que depende del nodo" : "")
      );
    }
    return true;
  }, [nodes, edges, selectedNodeId, showCopyToast]);

  // Pega el clipboard del canvas: IDs remapeados (sin colisiones), anclado al
  // centro del viewport con un jitter para que pastes repetidos no queden
  // exactamente encima. Mismo flujo de persistencia/colaboración que agregar
  // nodos a mano.
  const pasteClipboard = useCallback(async () => {
    if (!canEdit) return;
    const payload = readCanvasClipboard();
    if (!payload) return;
    await ensureConversation();
    const center = screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    const anchor = {
      x: center.x + Math.random() * 40 - 20,
      y: center.y + Math.random() * 40 - 20,
    };
    const { nodes: pastedNodes, edges: pastedEdges } = remapClipboardForPaste(
      payload,
      anchor,
      new Set(nodes.map((n) => n.id))
    );
    takeSnapshot();
    // Los pegados quedan como única selección (selected: true viene del remap).
    setNodes((nds) => [
      ...nds.map((node) => (node.selected ? { ...node, selected: false } : node)),
      ...pastedNodes,
    ]);
    setEdges((eds) => [...eds, ...pastedEdges]);
    for (const node of pastedNodes) {
      persist.saveNode(node);
      collab.emitNodeAdd(node as unknown as Record<string, unknown>);
    }
    for (const edge of pastedEdges) {
      persist.createEdge(edge);
      collab.emitEdgeAdd(edge as unknown as Record<string, unknown>);
    }
    const n = pastedNodes.length;
    showCopyToast(`${n} nodo${n === 1 ? "" : "s"} pegado${n === 1 ? "" : "s"}`);
  }, [canEdit, ensureConversation, screenToFlowPosition, takeSnapshot, setNodes, setEdges, persist, collab.emitNodeAdd, collab.emitEdgeAdd, showCopyToast, nodes]);

  // Ref para el handler de teclado (declarado en un effect con otras deps).
  const copyPasteRef = useRef<{ copy: (withDescendants: boolean) => boolean; paste: () => void }>({
    copy: () => false,
    paste: () => {},
  });
  copyPasteRef.current.copy = copySelection;
  copyPasteRef.current.paste = pasteClipboard;

  // --- Asistente IA del canvas ("Pídele a la IA") ---
  // El pedido tarda unos segundos: el plan se aplica sobre el estado más
  // reciente (refs), no sobre el de cuando se envió.
  const latestNodesRef = useRef(nodes);
  latestNodesRef.current = nodes;
  // Ediciones de data aún no reflejadas en `nodes` (ver updateNodeData).
  const pendingDataRef = useRef(new Map<string, Record<string, unknown>>());
  useEffect(() => {
    pendingDataRef.current.clear();
  }, [nodes]);
  const latestEdgesRef = useRef(edges);
  latestEdgesRef.current = edges;
  const [aiUndo, setAiUndo] = useState<AssistUndoRecord | null>(null);

  const aiSelectedIds = useMemo(
    () => nodes.filter((n) => n.selected || n.id === selectedNodeId).map((n) => n.id),
    [nodes, selectedNodeId],
  );
  const aiSelectedLabels = useMemo(
    () =>
      aiSelectedIds.map((nid) => {
        const n = nodes.find((x) => x.id === nid);
        return String((n?.data as Record<string, unknown> | undefined)?.label || n?.type || nid);
      }),
    [aiSelectedIds, nodes],
  );

  // "Generar etapas" de un Personaje: crea/actualiza una imagen por etapa y
  // sus conexiones (ver lib/character.ts), persistido y compartido.
  // Recibe el estado sobre el que trabajar (el asistente lo llama justo
  // después de aplicar su plan, antes de que React re-renderice) y devuelve
  // el estado resultante.
  const materializeCharacterFrom = useCallback(async (
    characterId: string,
    curNodes: Node[],
    curEdges: Edge[],
  ): Promise<CharacterMaterializeResult & { nodes: Node[]; edges: Edge[] }> => {
    if (!canEdit) throw new Error("Solo el editor del canvas puede generar etapas.");
    await ensureConversation();
    const character = curNodes.find((n) => n.id === characterId);
    if (!character || character.type !== "character") throw new Error("El Personaje ya no existe.");
    const plan = planCharacterMaterialize(character, curNodes, curEdges);

    const removeNodes = new Set(plan.removeNodeIds);
    const removeEdges = new Set(plan.removeEdgeIds);
    const updatedEdges = new Map(plan.updateEdges.map((e) => [e.id, e]));
    const updatedCharacter: Node = { ...character, data: plan.characterData as unknown as Record<string, unknown> };
    // Imágenes ya creadas cuya etapa cambió de título.
    const renamed = new Map(plan.renameNodes.map((r) => [r.id, r.label]));
    const renamedNodes: Node[] = [];
    const nextNodes = [
      ...curNodes
        .filter((n) => !removeNodes.has(n.id))
        .map((n) => {
          if (n.id === characterId) return updatedCharacter;
          const label = renamed.get(n.id);
          if (label === undefined) return n;
          const next = { ...n, data: { ...n.data, label } };
          renamedNodes.push(next);
          return next;
        }),
      ...plan.addNodes,
    ];
    const nextEdges = [
      ...curEdges.filter((e) => !removeEdges.has(e.id)).map((e) => updatedEdges.get(e.id) ?? e),
      ...plan.addEdges,
    ];

    takeSnapshot();
    setNodes(nextNodes);
    setEdges(nextEdges);

    await Promise.all([persist.saveNode(updatedCharacter), ...plan.addNodes.map((n) => persist.saveNode(n))]);
    collab.emitNodeData(characterId, plan.characterData as unknown as Record<string, unknown>);
    for (const n of renamedNodes) {
      persist.saveNodeData(n);
      collab.emitNodeData(n.id, { label: n.data.label });
    }
    for (const n of plan.addNodes) collab.emitNodeAdd(n as unknown as Record<string, unknown>);
    if (removeNodes.size > 0) {
      persist.deleteNodes([...removeNodes]);
      for (const id of removeNodes) collab.emitNodeRemove(id);
    }
    const explicitEdgeRemovals = plan.removeEdgeIds.filter((id) => {
      const e = curEdges.find((x) => x.id === id);
      return e && !removeNodes.has(e.source) && !removeNodes.has(e.target);
    });
    if (explicitEdgeRemovals.length > 0) {
      persist.deleteEdges(explicitEdgeRemovals);
      for (const id of explicitEdgeRemovals) collab.emitEdgeRemove(id);
    }
    for (const e of [...plan.updateEdges, ...plan.addEdges]) {
      persist.createEdge(e);
      collab.emitEdgeAdd(e as unknown as Record<string, unknown>);
    }

    const parts: string[] = [];
    if (plan.addNodes.length) parts.push(`${plan.addNodes.length} ${plan.addNodes.length === 1 ? "imagen nueva" : "imágenes nuevas"}`);
    if (renamedNodes.length) parts.push(`${renamedNodes.length} ${renamedNodes.length === 1 ? "imagen renombrada" : "imágenes renombradas"}`);
    if (removeNodes.size) parts.push(`${removeNodes.size} sin usar ${removeNodes.size === 1 ? "eliminada" : "eliminadas"}`);
    if (plan.addEdges.length) parts.push(`${plan.addEdges.length} ${plan.addEdges.length === 1 ? "conexión nueva" : "conexiones nuevas"}`);
    if (explicitEdgeRemovals.length) parts.push(`${explicitEdgeRemovals.length} ${explicitEdgeRemovals.length === 1 ? "conexión quitada" : "conexiones quitadas"}`);
    if (plan.addNodes.length > 0) {
      setTimeout(() => fitView({ nodes: [characterId, ...plan.addNodes.map((n) => n.id)].map((id) => ({ id })), padding: 0.2, duration: 500, maxZoom: 1 }), 120);
    }
    return {
      summary: parts.length ? `Listo: ${parts.join(", ")}.` : "Las etapas ya estaban al día.",
      warnings: plan.warnings,
      addedNodeIds: plan.addNodes.map((n) => n.id),
      addedEdgeIds: plan.addEdges.map((e) => e.id),
      nodes: nextNodes,
      edges: nextEdges,
    };
  }, [canEdit, ensureConversation, takeSnapshot, setNodes, setEdges, persist, collab.emitNodeData, collab.emitNodeAdd, collab.emitNodeRemove, collab.emitEdgeRemove, collab.emitEdgeAdd, fitView]);

  // "Generar escenas" de un Guión: plan incremental (lib/script-materialize.ts)
  // aplicado con la persistencia granular y la colaboración de siempre. Nunca
  // borra nodos con resultados ni conexiones del usuario.
  const materializeScript = useCallback(async (scriptId: string, opts: ScriptMaterializeOptions) => {
    if (!canEdit) throw new Error("Solo el editor del canvas puede generar escenas.");
    await ensureConversation();
    const curNodes = latestNodesRef.current;
    const curEdges = latestEdgesRef.current;
    const script = curNodes.find((n) => n.id === scriptId);
    if (!script || script.type !== "script") throw new Error("El Guión ya no existe.");
    const plan = planScriptMaterialize(script, curNodes, curEdges, opts);

    const removeNodes = new Set(plan.removeNodeIds);
    const removeEdges = new Set(plan.removeEdgeIds);
    const updated = new Map(plan.updateNodes.map((u) => [u.id, u.data]));
    const updatedEdges = new Map(plan.updateEdges.map((e) => [e.id, e]));
    const updatedScript: Node = { ...script, data: plan.scriptData as unknown as Record<string, unknown> };
    const changedNodes: Node[] = [];
    const nextNodes = [
      ...curNodes
        .filter((n) => !removeNodes.has(n.id))
        .map((n) => {
          if (n.id === scriptId) return updatedScript;
          const data = updated.get(n.id);
          if (!data) return n;
          const next = { ...n, data };
          changedNodes.push(next);
          return next;
        }),
      ...plan.addNodes,
    ];
    const nextEdges = [
      ...curEdges.filter((e) => !removeEdges.has(e.id)).map((e) => updatedEdges.get(e.id) ?? e),
      ...plan.addEdges,
    ];

    takeSnapshot();
    setNodes(nextNodes);
    setEdges(nextEdges);

    persist.saveNodeData(updatedScript);
    collab.emitNodeData(scriptId, plan.scriptData as unknown as Record<string, unknown>);
    for (const n of changedNodes) {
      persist.saveNodeData(n);
      collab.emitNodeData(n.id, n.data as Record<string, unknown>);
    }
    await Promise.all(plan.addNodes.map((n) => persist.saveNode(n)));
    for (const n of plan.addNodes) collab.emitNodeAdd(n as unknown as Record<string, unknown>);
    if (removeNodes.size > 0) {
      persist.deleteNodes([...removeNodes]);
      for (const id of removeNodes) collab.emitNodeRemove(id);
    }
    const explicitEdgeRemovals = plan.removeEdgeIds.filter((id) => {
      const e = curEdges.find((x) => x.id === id);
      return e && !removeNodes.has(e.source) && !removeNodes.has(e.target);
    });
    if (explicitEdgeRemovals.length > 0) {
      persist.deleteEdges(explicitEdgeRemovals);
      for (const id of explicitEdgeRemovals) collab.emitEdgeRemove(id);
    }
    for (const e of [...plan.updateEdges, ...plan.addEdges]) {
      persist.createEdge(e);
      collab.emitEdgeAdd(e as unknown as Record<string, unknown>);
    }

    const c = plan.counts;
    const parts: string[] = [];
    if (c.scenesAdded) parts.push(`${c.scenesAdded} ${c.scenesAdded === 1 ? "escena nueva" : "escenas nuevas"}`);
    if (c.scenesUpdated) parts.push(`${c.scenesUpdated} ${c.scenesUpdated === 1 ? "escena actualizada" : "escenas actualizadas"}`);
    if (c.scenesRemoved) parts.push(`${c.scenesRemoved} ${c.scenesRemoved === 1 ? "escena quitada" : "escenas quitadas"}`);
    if (c.targetsAdded) parts.push(`${c.targetsAdded} ${c.targetsAdded === 1 ? "destino nuevo" : "destinos nuevos"}`);
    if (plan.addNodes.length > 0) {
      setTimeout(() => fitView({ nodes: [scriptId, ...plan.addNodes.map((n) => n.id)].map((id) => ({ id })), padding: 0.2, duration: 500, maxZoom: 1 }), 120);
    }
    return { summary: parts.length ? `Listo: ${parts.join(", ")}.` : "Las escenas ya estaban al día.", warnings: plan.warnings };
  }, [canEdit, ensureConversation, takeSnapshot, setNodes, setEdges, persist, collab.emitNodeData, collab.emitNodeAdd, collab.emitNodeRemove, collab.emitEdgeRemove, collab.emitEdgeAdd, fitView]);

  const materializeCharacter = useCallback(async (characterId: string): Promise<CharacterMaterializeResult> => {
    const { nodes: _n, edges: _e, ...result } = await materializeCharacterFrom(characterId, latestNodesRef.current, latestEdgesRef.current);
    void _n;
    void _e;
    return result;
  }, [materializeCharacterFrom]);

  const runCanvasAssist = useCallback(async (instruction: string, signal: AbortSignal): Promise<CanvasAiResult> => {
    if (!canEdit) throw new Error("Solo el editor del canvas puede usar la IA.");
    const convId = await ensureConversation();
    const res = await fetch(`/api/conversations/${convId}/canvas/ai/assist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instruction,
        snapshot: buildAssistSnapshot(latestNodesRef.current, latestEdgesRef.current),
        selected_ids: aiSelectedIds,
      }),
      signal,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Error ${res.status}`);
    const plan = body.plan as AssistPlan;
    if (body.empty) return { reply: plan.reply, warnings: plan.warnings, applied: false };

    const curNodes = latestNodesRef.current;
    const curEdges = latestEdgesRef.current;
    const byId = new Map(curNodes.map((n) => [n.id, n]));

    // Lo que ya no existe (otro cambio mientras pensaba la IA) se ignora.
    const removeIds = new Set(plan.removeNodeIds.filter((id) => byId.has(id)));
    const updates = plan.updates.filter((u) => byId.has(u.id) && !removeIds.has(u.id));
    const newIds = new Set(plan.addNodes.map((n) => n.id));
    const alive = (id: string) => (byId.has(id) && !removeIds.has(id)) || newIds.has(id);
    const addEdges = plan.addEdges.filter((e) => alive(e.source) && alive(e.target));
    const removedByNode = curEdges.filter((e) => removeIds.has(e.source) || removeIds.has(e.target));
    const removedExplicit = curEdges.filter(
      (e) => plan.removeEdgeIds.includes(e.id) && !removeIds.has(e.source) && !removeIds.has(e.target),
    );
    const removedEdgeIds = new Set([...removedByNode, ...removedExplicit].map((e) => e.id));

    const keptNodes = curNodes.filter((n) => !removeIds.has(n.id));
    const nextEdges: Edge[] = [
      ...curEdges.filter((e) => !removedEdgeIds.has(e.id)),
      ...addEdges.map((e) => ({ ...e, animated: false })),
    ];

    const center = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 3 });
    const placed = placeNewNodes(keptNodes, plan.addNodes, nextEdges, center);
    const newNodes: Node[] = plan.addNodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: placed.get(n.id) ?? center,
      data: n.data,
    }));
    const patchById = new Map(updates.map((u) => [u.id, u.patch]));
    let nextNodes: Node[] = [
      ...keptNodes.map((n) => (patchById.has(n.id) ? { ...n, data: { ...n.data, ...patchById.get(n.id) } } : n)),
      ...newNodes,
    ];

    const previousPositions: Record<string, { x: number; y: number }> = {};
    if (plan.relayout) {
      const positions = autoLayoutPositions(nextNodes, nextEdges);
      nextNodes = nextNodes.map((n) => {
        const pos = positions.get(n.id);
        if (!pos) return n;
        if (!newIds.has(n.id)) previousPositions[n.id] = { ...n.position };
        return { ...n, position: pos };
      });
    }

    takeSnapshot();
    setNodes(nextNodes);
    setEdges(nextEdges);

    // Persistencia + colaboración: los nodos antes que sus conexiones.
    const finalById = new Map(nextNodes.map((n) => [n.id, n]));
    await Promise.all([
      ...newNodes.map((n) => persist.saveNode(finalById.get(n.id)!)),
      ...updates.map((u) => persist.saveNode(finalById.get(u.id)!)),
    ]);
    for (const n of newNodes) collab.emitNodeAdd(finalById.get(n.id)! as unknown as Record<string, unknown>);
    for (const u of updates) collab.emitNodeData(u.id, u.patch);
    for (const e of addEdges) {
      const edge = nextEdges.find((x) => x.id === e.id)!;
      persist.createEdge(edge);
      collab.emitEdgeAdd(edge as unknown as Record<string, unknown>);
    }
    if (removeIds.size > 0) {
      persist.deleteNodes([...removeIds]);
      for (const id of removeIds) collab.emitNodeRemove(id);
    }
    if (removedExplicit.length > 0) {
      persist.deleteEdges(removedExplicit.map((e) => e.id));
      for (const e of removedExplicit) collab.emitEdgeRemove(e.id);
    }
    for (const id of Object.keys(previousPositions)) {
      const pos = finalById.get(id)!.position;
      persist.moveNode(id, pos.x, pos.y);
      collab.emitNodeMove(id, pos.x, pos.y);
    }

    // "Generar etapas" de los Personajes que pidió la IA, sobre el estado
    // recién aplicado; lo que crea entra al mismo Deshacer.
    const undoRecord: AssistUndoRecord = {
      addedNodeIds: newNodes.map((n) => n.id),
      addedEdgeIds: addEdges.map((e) => e.id),
      previousNodes: [...updates.map((u) => byId.get(u.id)!), ...[...removeIds].map((id) => byId.get(id)!)],
      removedEdges: [...removedByNode, ...removedExplicit],
      previousPositions,
    };
    const stageWarnings: string[] = [];
    let stageImages = 0;
    let stateNodes = nextNodes;
    let stateEdges = nextEdges;
    for (const charId of plan.materializeCharacterIds ?? []) {
      if (!stateNodes.some((n) => n.id === charId)) continue;
      const r = await materializeCharacterFrom(charId, stateNodes, stateEdges);
      stateNodes = r.nodes;
      stateEdges = r.edges;
      undoRecord.addedNodeIds.push(...r.addedNodeIds);
      undoRecord.addedEdgeIds.push(...r.addedEdgeIds);
      stageImages += r.addedNodeIds.length;
      stageWarnings.push(...r.warnings);
    }
    setAiUndo(undoRecord);

    if (newNodes.length === 0 && updates.length > 0) {
      // Solo ediciones: se lleva la vista a lo editado (el usuario pudo haberse
      // movido a otra parte del canvas mientras esperaba).
      setTimeout(() => fitView({ nodes: updates.map((u) => ({ id: u.id })), padding: 0.3, duration: 500, maxZoom: 1 }), 80);
    }
    if (newNodes.length > 0) {
      // Cuando el navegador ya midió los nodos nuevos, se re-ordena el bloque
      // con sus tamaños reales (sin reordenar todo el canvas, solo si no
      // hubo relayout completo) y se centra la vista en él.
      setTimeout(() => {
        if (!plan.relayout) {
          // Incluye las imágenes de etapas recién creadas: se ordenan junto
          // con su Personaje.
          const ids = new Set(undoRecord.addedNodeIds);
          const block = latestNodesRef.current.filter((n) => ids.has(n.id));
          const moves = relayoutMeasuredBlock(block, latestEdgesRef.current);
          if (moves.size > 0) {
            setNodes((nds) => nds.map((n) => (moves.has(n.id) ? { ...n, position: moves.get(n.id)! } : n)));
            for (const [id, pos] of moves) {
              persist.moveNode(id, pos.x, pos.y);
              collab.emitNodeMove(id, pos.x, pos.y);
            }
          }
        }
        setTimeout(() => fitView({ nodes: undoRecord.addedNodeIds.map((id) => ({ id })), padding: 0.25, duration: 500, maxZoom: 1 }), 60);
      }, 250);
    }

    const parts: string[] = [];
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    if (newNodes.length) parts.push(plural(newNodes.length, "nodo nuevo", "nodos nuevos"));
    if (updates.length) {
      const names = updates.map((u) => String((byId.get(u.id)?.data as Record<string, unknown> | undefined)?.label || u.id));
      parts.push(`${plural(updates.length, "editado", "editados")}: ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}`);
    }
    if (removeIds.size) parts.push(plural(removeIds.size, "borrado", "borrados"));
    if (addEdges.length) parts.push(plural(addEdges.length, "conexión", "conexiones"));
    if (removedExplicit.length) parts.push(plural(removedExplicit.length, "conexión quitada", "conexiones quitadas"));
    if (plan.relayout) parts.push("reordenado");
    if (stageImages) parts.push(plural(stageImages, "imagen de etapa", "imágenes de etapas"));
    return { reply: plan.reply, warnings: [...plan.warnings, ...stageWarnings], applied: true, summary: parts.join(", ") };
  }, [materializeCharacterFrom, canEdit, ensureConversation, aiSelectedIds, screenToFlowPosition, takeSnapshot, setNodes, setEdges, persist, collab.emitNodeAdd, collab.emitNodeData, collab.emitEdgeAdd, collab.emitNodeRemove, collab.emitEdgeRemove, collab.emitNodeMove, fitView]);

  // Revierte exactamente lo que aplicó la IA (persistido y compartido), sin
  // tocar lo que el usuario haya cambiado después en otros nodos.
  const undoCanvasAssist = useCallback(async () => {
    const rec = aiUndo;
    if (!rec || !canEdit) return;
    const curNodes = latestNodesRef.current;
    const curEdges = latestEdgesRef.current;
    const addedNodes = new Set(rec.addedNodeIds.filter((id) => curNodes.some((n) => n.id === id)));
    const prevById = new Map(rec.previousNodes.map((n) => [n.id, n]));

    let nextNodes = curNodes.filter((n) => !addedNodes.has(n.id));
    nextNodes = nextNodes.map((n) => {
      const prev = prevById.get(n.id);
      const pos = rec.previousPositions[n.id];
      if (prev) return { ...prev, position: pos ?? prev.position };
      return pos ? { ...n, position: pos } : n;
    });
    const restoredRemoved = rec.previousNodes.filter((p) => !curNodes.some((n) => n.id === p.id));
    nextNodes = [...nextNodes, ...restoredRemoved];
    const ids = new Set(nextNodes.map((n) => n.id));

    const addedEdgeSet = new Set(rec.addedEdgeIds);
    const edgesToDelete = curEdges.filter((e) => addedEdgeSet.has(e.id) && !addedNodes.has(e.source) && !addedNodes.has(e.target));
    let nextEdges = curEdges.filter((e) => !addedEdgeSet.has(e.id) && ids.has(e.source) && ids.has(e.target));
    const edgesToRestore = rec.removedEdges.filter(
      (e) => ids.has(e.source) && ids.has(e.target) && !nextEdges.some((x) => x.id === e.id),
    );
    nextEdges = [...nextEdges, ...edgesToRestore];

    takeSnapshot();
    setNodes(nextNodes);
    setEdges(nextEdges);

    if (addedNodes.size > 0) {
      await persist.deleteNodes([...addedNodes]);
      for (const id of addedNodes) collab.emitNodeRemove(id);
    }
    if (edgesToDelete.length > 0) {
      await persist.deleteEdges(edgesToDelete.map((e) => e.id));
      for (const e of edgesToDelete) collab.emitEdgeRemove(e.id);
    }
    const finalById = new Map(nextNodes.map((n) => [n.id, n]));
    await Promise.all(rec.previousNodes.map((p) => persist.saveNode(finalById.get(p.id) ?? p)));
    for (const p of rec.previousNodes) {
      const node = finalById.get(p.id) ?? p;
      if (restoredRemoved.includes(p)) collab.emitNodeAdd(node as unknown as Record<string, unknown>);
      else collab.emitNodeData(p.id, node.data as Record<string, unknown>);
    }
    for (const e of edgesToRestore) {
      persist.createEdge(e);
      collab.emitEdgeAdd(e as unknown as Record<string, unknown>);
    }
    for (const [id, pos] of Object.entries(rec.previousPositions)) {
      if (prevById.has(id) || !ids.has(id)) continue; // ya guardado con el nodo completo
      persist.moveNode(id, pos.x, pos.y);
      collab.emitNodeMove(id, pos.x, pos.y);
    }
    setAiUndo(null);
  }, [aiUndo, canEdit, takeSnapshot, setNodes, setEdges, persist, collab.emitNodeRemove, collab.emitEdgeRemove, collab.emitNodeAdd, collab.emitNodeData, collab.emitEdgeAdd, collab.emitNodeMove]);

  // Sync collab ref for use in callbacks declared before collab hook
  collabRef.current.emitNodeMove = collab.emitNodeMove;
  collabRef.current.emitEdgeRemove = collab.emitEdgeRemove;
  collabRef.current.emitNodeRemove = collab.emitNodeRemove;
  if (emitNodeDataRef) emitNodeDataRef.current = collab.emitNodeData;

  // Idem para persist (mismo patrón: callbacks declarados arriba usan el ref).
  persistRef.current.moveNode = persist.moveNode;
  persistRef.current.resizeNode = persist.resizeNode;
  persistRef.current.deleteNodes = persist.deleteNodes;
  persistRef.current.deleteEdges = persist.deleteEdges;

  // Handle remote canvas changes from other users
  useEffect(() => {
    collab.onRemoteChange.current = (event, data) => {
      switch (event) {
        case "node:data": {
          const { nodeId, updates } = data as { nodeId: string; updates: Record<string, unknown> };
          console.log("[Collab] Received node:data", nodeId, updates);
          setNodes((nds) => nds.map((n) => n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n));
          break;
        }
        case "node:move": {
          const { nodeId, x, y } = data as { nodeId: string; x: number; y: number };
          setNodes((nds) => nds.map((n) => n.id === nodeId ? { ...n, position: { x, y } } : n));
          break;
        }
        case "node:add": {
          const { node } = data as { node: Node };
          setNodes((nds) => [...nds, node]);
          break;
        }
        case "node:remove": {
          const { nodeId } = data as { nodeId: string };
          setNodes((nds) => nds.filter((n) => n.id !== nodeId));
          setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
          break;
        }
        case "edge:add": {
          const { edge } = data as { edge: Edge };
          // Upsert: el mismo evento se usa para crear un edge y para
          // actualizar su data (p. ej. prioridad de referencia).
          setEdges((eds) =>
            eds.some((e) => e.id === edge.id)
              ? eds.map((e) => (e.id === edge.id ? edge : e))
              : [...eds, edge]
          );
          break;
        }
        case "edge:remove": {
          const { edgeId } = data as { edgeId: string };
          setEdges((eds) => eds.filter((e) => e.id !== edgeId));
          break;
        }
        case "node:status": {
          const { nodeId, status } = data as { nodeId: string; status: string };
          setNodes((nds) => nds.map((n) => n.id === nodeId ? { ...n, data: { ...n.data, status } } : n));
          break;
        }
      }
    };
    return () => { collab.onRemoteChange.current = null; };
  }, [setNodes, setEdges]);

  // Execution
  // Nodos vinculados a otro canvas: la implementación se asigna más abajo
  // (necesita updateNodeData); acá va estable para la ejecución.
  const syncLinkedRef = useRef<(list: Node[]) => Promise<Map<string, Record<string, unknown>>>>(async () => new Map());
  const syncLinkedNodes = useCallback((list: Node[]) => syncLinkedRef.current(list), []);

  const { executeNode, executeAll, executeFromRoot, isExecuting, executionProgress } = useCanvasExecution({
    conversationId: realConversationId,
    nodes,
    edges,
    setNodes,
    generationConfig,
    syncLinkedNodes,
  });
  useBusyScreen("canvas", isExecuting);

  const runnable = useMemo(() => {
    const ai = nodes.filter((n) => AI_NODE_TYPES.has(n.type!));
    return { total: ai.length, pending: ai.filter((n) => (n.data as CanvasNodeData).status !== "completed").length };
  }, [nodes]);

  // Nodos raíz (sin edges entrantes) cuya clausura de descendientes contiene al
  // menos un nodo IA ejecutable. Cada uno muestra su propio botón "RUN ALL" que
  // corre SOLO su flujo.
  const flowRoots = useMemo(() => {
    const aiNodeTypes = new Set(["text", "text-practicante", "image", "video"]);
    const hasIncoming = new Set(edges.map((e) => e.target));
    return nodes.filter((n) => {
      if (hasIncoming.has(n.id)) return false;
      const closure = [n.id, ...getDescendantNodes(n.id, edges as unknown as CanvasEdge[])];
      return closure.some((id) => {
        const node = nodes.find((x) => x.id === id);
        return node ? aiNodeTypes.has(node.type!) : false;
      });
    });
  }, [nodes, edges]);

  // Connection handler with validation. We generate a short edge ID instead of
  // letting xyflow concatenate source+sourceHandle+target+targetHandle, which
  // can exceed canvas_edges.id VARCHAR(255) when handles and node IDs stack up.
  const onConnect: OnConnect = useCallback(
    (connection: Connection) => {
      if (!canEdit) return;
      if (!isValidConnection(connection, nodes, edges)) return;
      if (wouldCreateCycle(edges, connection.source!, connection.target!)) return;
      takeSnapshot();
      const id = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const newEdge: Edge = { ...connection, id, animated: false };
      setEdges((eds) => addEdge(newEdge, eds));
      persist.createEdge(newEdge);
      collab.emitEdgeAdd(newEdge as unknown as Record<string, unknown>);
    },
    [nodes, edges, setEdges, takeSnapshot, persist, collab.emitEdgeAdd]
  );

  // Prioridad de un edge de referencia (null = neutro). Reusa el POST de
  // edges (upsert) para persistir y el evento edge:add (upsert en el remoto)
  // para colaborar.
  const updateEdgePriority = useCallback(
    (edgeId: string, priority: number | null) => {
      if (!canEdit) return;
      const current = edges.find((e) => e.id === edgeId);
      if (!current) return;
      takeSnapshot();
      const { priority: _prev, ...restData } = (current.data ?? {}) as Record<string, unknown>;
      const updated: Edge = {
        ...current,
        data: priority != null ? { ...restData, priority } : restData,
      };
      setEdges((eds) => eds.map((e) => (e.id === edgeId ? updated : e)));
      persist.createEdge(updated);
      collab.emitEdgeAdd(updated as unknown as Record<string, unknown>);
    },
    [canEdit, edges, takeSnapshot, setEdges, persist, collab.emitEdgeAdd]
  );

  const closeDropMenu = useCallback(() => {
    pendingDropRef.current = null;
    setDropMenu(null);
  }, []);

  // Node selection
  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setSelectedNodeId(node.id);
    collab.emitNodeSelect(node.id);
  }, [collab.emitNodeSelect]);

  const justOpenedDropMenuRef = useRef(false);

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null);
    collab.emitNodeSelect(null);
    if (justOpenedDropMenuRef.current) {
      justOpenedDropMenuRef.current = false;
      return;
    }
    closeDropMenu();
  }, [closeDropMenu, collab.emitNodeSelect]);

  // Add node (ensures conversation exists first)
  // Places near toolbar (top-left area of visible canvas)
  const addNode = useCallback(
    async (type: CanvasNodeType) => {
      if (!canEdit) return;
      await ensureConversation();
      takeSnapshot();
      const id = newCanvasNodeId();
      const data = getDefaultNodeData(type);
      // Cerca del centro de lo que se está viendo, sin tapar otros nodos.
      const view = canvasContainerRef.current?.querySelector(".react-flow")?.getBoundingClientRect();
      const center = screenToFlowPosition({
        x: (view?.left ?? 0) + (view?.width ?? window.innerWidth) / 2,
        y: (view?.top ?? 0) + (view?.height ?? window.innerHeight) / 2,
      });
      const position = freeSpot(center, { width: 300, height: 260 }, nodes.map((n) => ({
        ...n.position, width: n.measured?.width ?? 300, height: n.measured?.height ?? 300,
      })));
      const newNode: Node<CanvasNodeData> = {
        id,
        type,
        position,
        data,
      };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(id);
      // Si el espacio libre quedó fuera de la pantalla, mostrarlo.
      const at = flowToScreenPosition(position);
      if (view && (at.x < view.left || at.y < view.top || at.x + 200 > view.right || at.y + 150 > view.bottom)) {
        setTimeout(() => fitView({ nodes: [{ id }], padding: 0.6, duration: 400, maxZoom: 1 }), 50);
      }
      persist.saveNode(newNode);
      collab.emitNodeAdd(newNode as unknown as Record<string, unknown>);
    },
    [nodes, setNodes, ensureConversation, takeSnapshot, screenToFlowPosition, flowToScreenPosition, fitView, persist, collab.emitNodeAdd]
  );

  // "Vincular de otro canvas": crea un nodo vinculado (solo lectura) con la
  // vista del original ya resuelta, al centro de la pantalla.
  const openLinkPicker = useCallback(async () => {
    if (!canEdit) return;
    await ensureConversation();
    setLinkPickerOpen(true);
  }, [canEdit, ensureConversation]);

  const addLinkedNode = useCallback(
    async (source: { conversationId: number; nodeId: string }) => {
      if (!canEdit) return;
      const convId = await ensureConversation();
      const [r] = await fetchLinkResolutions(convId, [source]);
      if (!r || r.state !== "ok" || !r.snapshot) {
        throw new Error(r?.state === "forbidden" ? "No tienes acceso a ese canvas." : "Ese nodo ya no existe.");
      }
      takeSnapshot();
      const id = newCanvasNodeId();
      const flowPos = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
      const data: LinkedNodeData = {
        ...(getDefaultNodeData("linked") as LinkedNodeData),
        sourceType: r.snapshot.kind,
        sourceConversationId: source.conversationId,
        sourceNodeId: source.nodeId,
        sourceCanvasTitle: r.sourceCanvasTitle,
        label: r.snapshot.label,
        linkSnapshot: r.snapshot,
        linkHash: r.hash,
        linkState: "ok",
        linkSyncedAt: new Date().toISOString(),
        imageOutputs: {},
      };
      const newNode: Node<CanvasNodeData> = { id, type: "linked", position: flowPos, data };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(id);
      persist.saveNode(newNode);
      collab.emitNodeAdd(newNode as unknown as Record<string, unknown>);
      setLinkPickerOpen(false);
    },
    [canEdit, ensureConversation, takeSnapshot, screenToFlowPosition, setNodes, persist, collab.emitNodeAdd],
  );

  // Vincular varios de una vez (Personajes, Escenas, imágenes): una sola
  // resolución, un solo deshacer. Quedan debajo de lo que ya hay, una fila
  // por canvas de origen (en el orden recibido) que se parte cada 6 nodos.
  // Devuelve cuántos creó y cuántos no se pudieron vincular.
  const addLinkedNodes = useCallback(
    async (refs: { conversationId: number; nodeId: string }[]): Promise<{ created: number; failed: number }> => {
      if (!canEdit || refs.length === 0) return { created: 0, failed: 0 };
      const convId = await ensureConversation();
      const results = await fetchLinkResolutions(convId, refs);
      const byKey = new Map(results.map((r) => [`${r.conversationId}|${r.nodeId}`, r]));
      const existing = latestNodesRef.current;
      const bottom = existing.length
        ? Math.max(...existing.map((n) => n.position.y + (n.measured?.height ?? (typeof n.height === "number" ? n.height : 300))))
        : 0;
      const left = existing.length ? Math.min(...existing.map((n) => n.position.x)) : 100;
      const COL = 420;
      const PER_ROW = 6;
      const heightOf = (kind: string) => (kind === "character" ? 640 : kind === "image" ? 420 : 320);
      const now = new Date().toISOString();
      const created: Node<CanvasNodeData>[] = [];
      let failed = 0;
      let y = existing.length ? bottom + 300 : 100;
      let col = 0;
      let rowH = 0;
      let rowConv: number | null = null;
      const seen = new Set<string>();
      for (const ref of refs) {
        const key = `${ref.conversationId}|${ref.nodeId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const r = byKey.get(key);
        if (!r || r.state !== "ok" || !r.snapshot) {
          failed++;
          continue;
        }
        if (col > 0 && (col >= PER_ROW || rowConv !== ref.conversationId)) {
          y += rowH + 100;
          col = 0;
          rowH = 0;
        }
        rowConv = ref.conversationId;
        const data: LinkedNodeData = {
          ...(getDefaultNodeData("linked") as LinkedNodeData),
          sourceType: r.snapshot.kind,
          sourceConversationId: ref.conversationId,
          sourceNodeId: ref.nodeId,
          sourceCanvasTitle: r.sourceCanvasTitle,
          label: r.snapshot.label,
          linkSnapshot: r.snapshot,
          linkHash: r.hash,
          linkState: "ok",
          linkSyncedAt: now,
          imageOutputs: {},
        };
        created.push({ id: newCanvasNodeId(), type: "linked", position: { x: left + col * COL, y }, data });
        col++;
        rowH = Math.max(rowH, heightOf(r.snapshot.kind));
      }
      if (created.length === 0) return { created: 0, failed };
      takeSnapshot();
      setNodes((nds) => [...nds, ...created]);
      for (const n of created) {
        persist.saveNode(n);
        collab.emitNodeAdd(n as unknown as Record<string, unknown>);
      }
      if (failed === 0) setLinkPickerOpen(false);
      setTimeout(() => fitView({ nodes: created.map((n) => ({ id: n.id })), padding: 0.15, duration: 400 }), 100);
      return { created: created.length, failed };
    },
    [canEdit, ensureConversation, takeSnapshot, setNodes, persist, collab.emitNodeAdd, fitView],
  );

  // Videos del canvas (propios y vinculados), para el botón "Videos".
  const videoCount = useMemo(
    () => nodes.filter((n) => (n.type === "video" && !!(n.data as { outputUrl?: string }).outputUrl) || (n.type === "linked" && (n.data as LinkedNodeData).linkSnapshot?.kind === "video")).length,
    [nodes],
  );

  // Imágenes del canvas (propias y vinculadas), para el botón "Imágenes".
  const imageCount = useMemo(() => countCanvasImages(nodes as never), [nodes]);

  // Orígenes ya vinculados en este canvas ("conv|nodo"): "Traer videos" no los repite.
  const alreadyLinked = useMemo(
    () =>
      new Set(
        nodes
          .filter((n) => n.type === "linked")
          .map((n) => `${(n.data as LinkedNodeData).sourceConversationId}|${(n.data as LinkedNodeData).sourceNodeId}`),
      ),
    [nodes],
  );

  // "Traer videos del guion": vincula varios videos de una vez y los ordena
  // como línea de tiempo debajo de lo que ya hay (una fila por canvas, en el
  // orden de las escenas). Un solo deshacer.
  const addLinkedVideos = useCallback(
    async (groups: { conversationId: number; title: string; nodeIds: string[] }[]): Promise<number> => {
      if (!canEdit) return 0;
      const convId = await ensureConversation();
      const refs = groups.flatMap((g) => g.nodeIds.map((nodeId) => ({ conversationId: g.conversationId, nodeId })));
      const results = await fetchLinkResolutions(convId, refs);
      const byKey = new Map(results.map((r) => [`${r.conversationId}|${r.nodeId}`, r]));
      const existing = latestNodesRef.current;
      const bottom = existing.length
        ? Math.max(...existing.map((n) => n.position.y + (n.measured?.height ?? (typeof n.height === "number" ? n.height : 300))))
        : 0;
      const left = existing.length ? Math.min(...existing.map((n) => n.position.x)) : 100;
      const COL = 420;
      const now = new Date().toISOString();
      const created: Node<CanvasNodeData>[] = [];
      let y = existing.length ? bottom + 300 : 100;
      for (const g of groups) {
        let x = left;
        let rowH = 0;
        for (const nodeId of g.nodeIds) {
          const r = byKey.get(`${g.conversationId}|${nodeId}`);
          if (!r || r.state !== "ok" || !r.snapshot || r.snapshot.kind !== "video") continue;
          const vertical = (r.snapshot.aspectRatio ?? "").startsWith("9:");
          const data: LinkedNodeData = {
            ...(getDefaultNodeData("linked") as LinkedNodeData),
            sourceType: "video",
            sourceConversationId: g.conversationId,
            sourceNodeId: nodeId,
            sourceCanvasTitle: r.sourceCanvasTitle,
            label: `${r.sourceCanvasTitle ?? g.title} · ${r.snapshot.label}`,
            linkSnapshot: r.snapshot,
            linkHash: r.hash,
            linkState: "ok",
            linkSyncedAt: now,
            imageOutputs: {},
          };
          created.push({ id: newCanvasNodeId(), type: "linked", position: { x, y }, data });
          x += COL;
          rowH = Math.max(rowH, vertical ? 720 : 320);
        }
        if (rowH) y += rowH + 100;
      }
      if (created.length === 0) return 0;
      takeSnapshot();
      setNodes((nds) => [...nds, ...created]);
      for (const n of created) {
        persist.saveNode(n);
        collab.emitNodeAdd(n as unknown as Record<string, unknown>);
      }
      setLinkPickerOpen(false);
      setTimeout(() => fitView({ nodes: created.map((n) => ({ id: n.id })), padding: 0.15, duration: 400 }), 100);
      return created.length;
    },
    [canEdit, ensureConversation, takeSnapshot, setNodes, persist, collab.emitNodeAdd, fitView],
  );

  // Update node data — persiste el nodo completo tras el merge (UPSERT
  // en backend). Se invoca el persist con el state ya merged para evitar
  // leer del nodes en clausura (que puede estar desactualizado).
  const updateNodeData = useCallback(
    (nodeId: string, updates: Partial<CanvasNodeData>) => {
      // En solo-ver no se edita nada (chokepoint del context persistNodeData
      // y de onUpdateData de los paneles de config).
      if (!canEdit) return;
      setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...updates } } : n)));
      // El nodo a persistir se arma acá y no dentro del updater de setNodes:
      // con varias ediciones seguidas (ej. agregar N fotos a una galería)
      // React no corre el updater de inmediato y esas ediciones no se
      // guardaban. pendingDataRef acumula las ediciones hasta el re-render.
      const current = latestNodesRef.current.find((n) => n.id === nodeId);
      if (!current) return;
      const data = { ...(pendingDataRef.current.get(nodeId) ?? current.data), ...updates };
      pendingDataRef.current.set(nodeId, data);
      persist.saveNodeData({ ...current, data });
      collab.emitNodeData(nodeId, updates as Record<string, unknown>);
    },
    [canEdit, setNodes, persist, collab.emitNodeData]
  );

  // Lleva la vista a un nodo y lo deja seleccionado (ej. "Editar en el
  // Personaje" desde el panel de una imagen de etapa).
  const focusNode = useCallback(
    (nodeId: string) => {
      setNodes((nds) => nds.map((n) => (n.selected !== (n.id === nodeId) ? { ...n, selected: n.id === nodeId } : n)));
      setSelectedNodeId(nodeId);
      collab.emitNodeSelect(nodeId);
      setTimeout(() => fitView({ nodes: [{ id: nodeId }], padding: 0.4, duration: 500, maxZoom: 1 }), 30);
    },
    [setNodes, fitView, collab.emitNodeSelect],
  );

  // Delete node — el backend soft-deletea también los edges incidentes.
  const deleteNode = useCallback(
    (nodeId: string) => {
      if (!canEdit) return;
      setNodes((nds) => nds.filter((n) => n.id !== nodeId));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
      if (selectedNodeId === nodeId) setSelectedNodeId(null);
      persist.deleteNodes([nodeId]);
      collab.emitNodeRemove(nodeId);
    },
    [setNodes, setEdges, selectedNodeId, persist]
  );

  // --- Drop-on-empty: create node from dangling connection ---
  const connectStartRef = useRef<{
    nodeId: string;
    handleId: string;
    handleType: "source" | "target";
  } | null>(null);
  const pendingDropRef = useRef<{
    start: { nodeId: string; handleId: string; handleType: "source" | "target" };
    flowPosition: { x: number; y: number };
    options: { type: string; label: string; handle: string }[];
  } | null>(null);
  const [dropMenu, setDropMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const onConnectStart = useCallback((_: unknown, params: { nodeId: string | null; handleId: string | null; handleType: "source" | "target" | null }) => {
    if (params.nodeId && params.handleId && params.handleType) {
      connectStartRef.current = {
        nodeId: params.nodeId,
        handleId: params.handleId,
        handleType: params.handleType,
      };
      collab.emitConnectorStart(params.nodeId, params.handleId, params.handleType);
    }
  }, []);

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent, connectionState?: unknown) => {
    collab.emitConnectorEnd();
    const start = connectStartRef.current;
    connectStartRef.current = null;
    if (!start) return;

    // If the connection was completed successfully (dropped on a valid handle), skip
    const cs = connectionState as { isValid?: boolean | null } | undefined;
    if (cs?.isValid === true) return;

    const sourceNode = nodes.find((n) => n.id === start.nodeId);
    if (!sourceNode || !sourceNode.type) return;

    const clientX = "changedTouches" in event ? event.changedTouches[0].clientX : (event as MouseEvent).clientX;
    const clientY = "changedTouches" in event ? event.changedTouches[0].clientY : (event as MouseEvent).clientY;
    const flowPos = screenToFlowPosition({ x: clientX, y: clientY });

    let options: { type: string; label: string; handle: string }[];

    if (start.handleType === "source") {
      options = getCompatibleTargetTypes(sourceNode.type, start.handleId).map((o) => ({
        type: o.type, label: o.label, handle: o.targetHandle,
      }));
    } else {
      options = getCompatibleSourceTypes(sourceNode.type, start.handleId).map((o) => ({
        type: o.type, label: o.label, handle: o.sourceHandle,
      }));
    }

    if (options.length === 0) return;

    pendingDropRef.current = { start, flowPosition: flowPos, options };
    justOpenedDropMenuRef.current = true;
    setDropMenu({ x: clientX, y: clientY });
  }, [nodes, screenToFlowPosition]);

  const handleDropMenuSelect = useCallback(
    async (option: { type: string; label: string; handle: string }) => {
      const pending = pendingDropRef.current;
      if (!pending) { setDropMenu(null); return; }

      await ensureConversation();
      takeSnapshot();
      const newId = newCanvasNodeId();
      const data = getDefaultNodeData(option.type as CanvasNodeType);
      const newNode: Node<CanvasNodeData> = {
        id: newId,
        type: option.type,
        position: pending.flowPosition,
        data,
      };
      setNodes((nds) => [...nds, newNode]);
      persist.saveNode(newNode);

      const { start } = pending;
      const edgeId = `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const edge: Edge = start.handleType === "source"
        ? { id: edgeId, source: start.nodeId, sourceHandle: start.handleId, target: newId, targetHandle: option.handle }
        : { id: edgeId, source: newId, sourceHandle: option.handle, target: start.nodeId, targetHandle: start.handleId };

      setEdges((eds) => addEdge(edge, eds));
      persist.createEdge(edge);
      setSelectedNodeId(newId);
      pendingDropRef.current = null;
      setDropMenu(null);
    },
    [ensureConversation, setNodes, setEdges, takeSnapshot, persist]
  );

  // (closeDropMenu moved earlier, before onPaneClick)

  // --- "Conectar con…": clic (sin arrastrar) en un conector ---
  // Lista los conectores de otros nodos con los que se puede conectar, así no
  // hay que arrastrar la conexión a través de todo el canvas. Los conectores de
  // cada nodo salen de lo que React Flow midió (solo los que el nodo muestra).
  const storeApi = useStoreApi();
  const [connectPicker, setConnectPicker] = useState<{
    x: number;
    y: number;
    origin: HandleRef;
    flowPosition: { x: number; y: number };
    candidates: ConnectCandidate[];
  } | null>(null);
  const hoveredNodeElRef = useRef<HTMLElement | null>(null);

  const clearPickerHover = useCallback(() => {
    if (hoveredNodeElRef.current) hoveredNodeElRef.current.style.outline = "";
    hoveredNodeElRef.current = null;
  }, []);

  const closeConnectPicker = useCallback(() => {
    clearPickerHover();
    setConnectPicker(null);
  }, [clearPickerHover]);

  const openConnectPicker = useCallback(
    (origin: HandleRef, clientX: number, clientY: number) => {
      const { nodeLookup } = storeApi.getState();
      const handlesOf = (nodeId: string) => {
        const hb = nodeLookup.get(nodeId)?.internals.handleBounds;
        return {
          source: (hb?.source ?? []).map((h) => h.id ?? "").filter(Boolean),
          target: (hb?.target ?? []).map((h) => h.id ?? "").filter(Boolean),
        };
      };
      const candidates = listConnectCandidates(origin, nodes, edges, handlesOf);
      const flow = screenToFlowPosition({ x: clientX, y: clientY });
      setConnectPicker({
        x: clientX + 12,
        y: clientY + 12,
        origin,
        flowPosition: { x: flow.x + (origin.handleType === "source" ? 120 : -460), y: flow.y - 40 },
        candidates,
      });
    },
    [storeApi, nodes, edges, screenToFlowPosition]
  );

  const connectPickerItems = useMemo(() => {
    if (!connectPicker) return [];
    return connectPicker.candidates.map((c) => {
      const n = nodes.find((x) => x.id === c.nodeId);
      const d = (n?.data ?? {}) as Record<string, unknown>;
      return {
        key: `${c.nodeId}|${c.handleId}`,
        group: c.group,
        nodeLabel: (typeof d.label === "string" && d.label.trim()) || nodeTypeLabel(n?.type),
        typeLabel: nodeTypeLabel(n?.type),
        handleLabel: handleName(c.handleId),
        thumb: n ? galleryImagesOf(n as never)[0]?.url ?? null : null,
      };
    });
  }, [connectPicker, nodes]);

  const connectPickerCreateOptions = useMemo(() => {
    if (!connectPicker) return [];
    const { origin } = connectPicker;
    const type = nodes.find((n) => n.id === origin.nodeId)?.type;
    if (!type) return [];
    const opts = origin.handleType === "source"
      ? getCompatibleTargetTypes(type, origin.handleId).map((o) => ({ type: o.type, label: o.label, handle: o.targetHandle }))
      : getCompatibleSourceTypes(type, origin.handleId).map((o) => ({ type: o.type, label: o.label, handle: o.sourceHandle }));
    return opts.map((o) => ({ ...o, key: `${o.type}|${o.handle}` }));
  }, [connectPicker, nodes]);

  const pickConnectCandidate = useCallback(
    (key: string) => {
      const c = connectPicker?.candidates.find((x) => `${x.nodeId}|${x.handleId}` === key);
      closeConnectPicker();
      if (c) onConnect(c.connection);
    },
    [connectPicker, closeConnectPicker, onConnect]
  );

  const createFromConnectPicker = useCallback(
    (key: string) => {
      const picker = connectPicker;
      const option = connectPickerCreateOptions.find((o) => o.key === key);
      closeConnectPicker();
      if (!picker || !option) return;
      pendingDropRef.current = { start: picker.origin, flowPosition: picker.flowPosition, options: [option] };
      void handleDropMenuSelect(option);
    },
    [connectPicker, connectPickerCreateOptions, closeConnectPicker, handleDropMenuSelect]
  );

  const hoverConnectCandidate = useCallback(
    (key: string | null) => {
      clearPickerHover();
      if (!key) return;
      const nodeId = key.slice(0, key.lastIndexOf("|"));
      const el = canvasContainerRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`);
      if (el) {
        el.style.outline = "3px solid #a855f7";
        el.style.outlineOffset = "4px";
        hoveredNodeElRef.current = el;
      }
    },
    [clearPickerHover]
  );

  // Clic sin arrastre sobre un conector. React Flow no avisa de eso
  // (connectOnClick va apagado), así que se escucha en el contenedor.
  const openConnectPickerRef = useRef(openConnectPicker);
  useEffect(() => {
    openConnectPickerRef.current = openConnectPicker;
  }, [openConnectPicker]);
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el || !canEdit) return;
    let down: { x: number; y: number; handle: Element } | null = null;
    const onDown = (e: PointerEvent) => {
      const handle = (e.target as Element | null)?.closest?.(".react-flow__handle");
      down = handle && e.button === 0 ? { x: e.clientX, y: e.clientY, handle } : null;
    };
    const onUp = (e: PointerEvent) => {
      const start = down;
      down = null;
      if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
      const handle = (e.target as Element | null)?.closest?.(".react-flow__handle");
      if (handle !== start.handle) return;
      const nodeId = handle.getAttribute("data-nodeid");
      const handleId = handle.getAttribute("data-handleid");
      const handleType = handle.classList.contains("source") ? "source" : handle.classList.contains("target") ? "target" : null;
      if (!nodeId || !handleId || !handleType) return;
      const { clientX, clientY } = e;
      // Después de que React Flow cierre su arrastre (y su menú de soltar, si se abrió).
      setTimeout(() => {
        pendingDropRef.current = null;
        setDropMenu(null);
        openConnectPickerRef.current({ nodeId, handleId, handleType }, clientX, clientY);
      }, 0);
    };
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
    };
  }, [canEdit]);

  // Clone canvas into a new conversation
  const cloneCanvas = useCallback(async () => {
    if (!realConversationId || nodes.length === 0) return;
    if (!window.confirm("¿Clonar todo el canvas en una nueva conversación?")) return;

    try {
      // Get a default text model for the new conversation
      const textConfig = generationConfig.find((c) => c.generation_type === "text");
      const defaultModel = textConfig?.models?.find((m) => m.is_default) || textConfig?.models?.[0];

      // Create new conversation
      const convRes = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          model_id: defaultModel?.id || null,
          generation_type: "canvas",
          title: "Canvas (clon)",
        }),
      });
      if (!convRes.ok) throw new Error("Error creando conversación");
      const newConv = await convRes.json();

      // Save current canvas state to the new conversation
      const saveRes = await fetch(`/api/conversations/${newConv.id}/canvas`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodes, edges }),
      });
      if (!saveRes.ok) throw new Error("Error guardando canvas clonado");

      // Navigate to the new conversation
      window.open(`${window.location.pathname.split("/conversation/")[0]}/conversation/${newConv.id}`, "_blank");
    } catch (err) {
      console.error("Error cloning canvas:", err);
      alert("Error al clonar el canvas");
    }
  }, [realConversationId, nodes, edges, projectId, generationConfig]);

  // Auto-layout: reordena todo el canvas (ver lib/auto-layout.ts)
  // Colapsar / expandir TODOS los nodos del canvas (botones de la barra). Por
  // nodo se hace con el botón sobre cada uno; por defecto nada se colapsa.
  const setAllCollapsed = useCallback((collapsed: boolean) => {
    if (!canEdit) return;
    const targets = latestNodesRef.current.filter((n) => (n.data?.collapsed === true) !== collapsed);
    if (targets.length === 0) return;
    takeSnapshot();
    for (const n of targets) updateNodeData(n.id, { collapsed } as Partial<CanvasNodeData>);
  }, [canEdit, takeSnapshot, updateNodeData]);
  const anyCollapsed = nodes.some((n) => n.data?.collapsed === true);
  const anyExpanded = nodes.some((n) => n.data?.collapsed !== true);

  const reorderNodes = useCallback(() => {
    if (!canEdit || nodes.length === 0) return;
    const confirmed = window.confirm(
      "¿Reordenar todos los nodos?\n\n" +
      "Con Guión o Personajes: arriba los Personajes (cada uno en su columna con sus etapas) y los " +
      "vinculados; abajo el Guión con una fila por escena (Escena → Imagen → Video).\n" +
      "Lo demás se ordena de arriba hacia abajo, cada nodo debajo de lo que lo alimenta.\n\n" +
      "Las posiciones actuales se perderán (puedes deshacer con Ctrl+Z)."
    );
    if (!confirmed) return;
    const positions = autoLayoutPositions(nodes, edges);
    if (positions.size === 0) return;
    takeSnapshot();
    setNodes((nds) =>
      nds.map((n) => {
        const pos = positions.get(n.id);
        if (!pos) return n;
        return { ...n, position: pos };
      })
    );
    // Persiste y broadcastea cada nueva posición.
    // persist.moveNode batchea internamente todos los movimientos en un PATCH.
    for (const [nodeId, pos] of positions.entries()) {
      persist.moveNode(nodeId, pos.x, pos.y);
      collab.emitNodeMove(nodeId, pos.x, pos.y);
    }
  }, [nodes, edges, setNodes, takeSnapshot, persist, collab.emitNodeMove]);

  // Lock/unlock all nodes
  const isAllLocked = nodes.length > 0 && nodes.every((n) => (n.data as Record<string, unknown>).locked === true);

  const lockAllNodes = useCallback(() => {
    if (!canEdit) return;
    const newLocked = !isAllLocked;
    takeSnapshot();
    let updatedNodes: Node[] = [];
    setNodes((nds) => {
      updatedNodes = nds.map((n) => ({ ...n, data: { ...n.data, locked: newLocked } }));
      return updatedNodes;
    });
    // Persiste por nodo. Con muchos nodos esto dispara N fetches; en una
    // iteración futura conviene un endpoint batch para esto.
    for (const node of updatedNodes) {
      persist.saveNode(node);
    }
  }, [isAllLocked, setNodes, takeSnapshot, persist]);

  // Save viewport to localStorage on move
  const onMoveEnd = useCallback(
    (_: unknown, viewport: { x: number; y: number; zoom: number }) => {
      if (typeof window !== "undefined") {
        localStorage.setItem(`canvas-viewport-${realConversationId}`, JSON.stringify(viewport));
      }
    },
    [realConversationId]
  );

  // Capture Escape inside the canvas to prevent it from closing the conversation
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  // Pellizco del trackpad para hacer zoom también con el puntero sobre un nodo.
  usePinchZoomOverNodes(canvasContainerRef, 0.1, 2);
  // Nodos seleccionados (para destacar sus conexiones). El Set solo cambia
  // cuando cambia la selección, no en cada movimiento.
  const selectedKey = useMemo(
    () => nodes.filter((n) => n.selected).map((n) => n.id).sort().join(","),
    [nodes],
  );
  const selectedNodeIds = useMemo(() => new Set(selectedKey ? selectedKey.split(",") : []), [selectedKey]);
  useSelectedNodesPresence(selectedKey);
  // --- Uso en otros canvas (vinculados) ---
  // Dónde se usan los Personajes / Escenas de este canvas. Se carga al abrir y
  // al volver a la ventana (otro canvas pudo vincular o desconectar algo).
  const [linkUsage, setLinkUsage] = useState<LinkUsage>({});
  const hasLinkableNodes = useMemo(
    () => nodes.some((n) => n.type === "character" || n.type === "scene" || n.type === "image" || n.type === "static-image" || n.type === "video"),
    [nodes],
  );
  useEffect(() => {
    if (!isLoaded || !realConversationId || !hasLinkableNodes) return;
    let cancelled = false;
    const load = () => {
      fetch(`/api/conversations/${realConversationId}/canvas/links/usage`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (!cancelled && json?.usage) setLinkUsage(json.usage as LinkUsage);
        })
        .catch(() => {});
    };
    load();
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [isLoaded, realConversationId, hasLinkableNodes]);

  // Borrar un Personaje / Escena vinculado en otros canvas: esos vinculados
  // quedan con su última vista y sin poder actualizarse. Se pide confirmación.
  const confirmLinkedDelete = useCallback(
    async ({ nodes: toDelete, edges: edgesToDelete }: { nodes: Node[]; edges: Edge[] }) => {
      const used = toDelete.filter((n) => (linkUsage[n.id]?.length ?? 0) > 0);
      if (used.length === 0) return { nodes: toDelete, edges: edgesToDelete };
      const lines = used.map((n) => {
        const label = String((n.data as Record<string, unknown>).label || (n.type === "scene" ? "Escena" : n.type === "character" ? "Personaje" : n.type === "video" ? "Video" : "Imagen"));
        const where = linkUsage[n.id].map((u) => `${u.title} (${u.connections} ${u.connections === 1 ? "conexión" : "conexiones"})`).join(", ");
        return `• ${label}: ${where}`;
      });
      const ok = window.confirm(
        `Estos nodos están vinculados en otros canvas:\n${lines.join("\n")}\n\nSi los borras, esos vinculados conservan su última versión pero ya no se actualizan. ¿Borrar igual?`,
      );
      return ok ? { nodes: toDelete, edges: edgesToDelete } : false;
    },
    [linkUsage]
  );

  // Estable para el contexto (el padre pasa una función nueva en cada render).
  const onOpenCanvasRef = useRef(onOpenCanvas);
  useEffect(() => {
    onOpenCanvasRef.current = onOpenCanvas;
  }, [onOpenCanvas]);
  const hasOpenCanvas = !!onOpenCanvas;
  const openCanvasStable = useCallback((id: number, nodeId?: string) => onOpenCanvasRef.current?.(id, nodeId), []);

  // Al llegar desde otro canvas: centra y selecciona el nodo pedido.
  useEffect(() => {
    if (!isLoaded || !focusNodeId) return;
    const target = nodes.find((n) => n.id === focusNodeId);
    onFocusHandled?.();
    if (!target) return;
    // Después de que se asiente la carga (la sincronización inicial reemplaza los nodos).
    setTimeout(() => {
      setNodes((nds) => nds.map((n) => (n.selected === (n.id === focusNodeId) ? n : { ...n, selected: n.id === focusNodeId })));
      setSelectedNodeId(focusNodeId);
      fitView({ nodes: [{ id: focusNodeId }], padding: 0.4, duration: 500, maxZoom: 1 });
    }, 400);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cargar o al pedir otro nodo
  }, [isLoaded, focusNodeId]);

  // En teléfono el panel del nodo tapa la mitad inferior: el nodo se acomoda arriba,
  // con un zoom en que se alcance a ver.
  useEffect(() => {
    const node = isPhone() && nodes.find((n) => n.id === selectedNodeId);
    const view = canvasContainerRef.current;
    if (!node || !view || !PANEL_TYPES.includes(node.type ?? "")) return;
    const zoom = Math.max(getZoom(), 0.45);
    const width = node.measured?.width ?? 300;
    void setViewport({ x: view.clientWidth / 2 - (node.position.x + width / 2) * zoom, y: 70 - node.position.y * zoom, zoom }, { duration: 300 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al elegir otro nodo
  }, [selectedNodeId]);

  // Primera vez que se abre en este navegador: sin una vista guardada se veía el
  // origen, muchas veces una esquina vacía. Se encuadra todo.
  useEffect(() => {
    if (!isLoaded || focusNodeId || nodes.length === 0) return;
    try {
      if (localStorage.getItem(`canvas-viewport-${realConversationId}`)) return;
    } catch {}
    const timer = setTimeout(() => fitView({ padding: 0.1, maxZoom: 1 }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cargar
  }, [isLoaded]);

  // Generaciones desactualizadas (lib/input-stamps.ts). Se recalcula con los
  // nodos, pero el objeto solo cambia cuando cambian los avisos, así los
  // nodos no se re-renderizan al arrastrar.
  const staleKey = useMemo(() => {
    if (!nodes.some((n) => (n.data as Record<string, unknown>).inputStamps)) return "{}";
    const lookup = lookupFrom(nodes as never);
    const out: Record<string, string> = {};
    for (const n of nodes) {
      if (!(n.data as Record<string, unknown>).inputStamps) continue;
      const items = staleInputs(n as never, lookup, edges as never);
      if (items.length > 0) out[n.id] = describeStale(items);
    }
    return JSON.stringify(out);
  }, [nodes, edges]);
  const staleMessages = useMemo(() => JSON.parse(staleKey) as Record<string, string>, [staleKey]);
  const staleIds = useMemo(() => Object.keys(staleMessages), [staleMessages]);
  const showStaleNodes = useCallback(() => {
    if (staleIds.length === 0) return;
    const ids = new Set(staleIds);
    setNodes((nds) => nds.map((n) => ({ ...n, selected: ids.has(n.id) })));
    fitView({ nodes: staleIds.map((id) => ({ id })), padding: 0.3, duration: 500, maxZoom: 1 });
  }, [staleIds, setNodes, fitView]);
  // Solo re-renderiza al cruzar el umbral de la vista alejada.
  const zoomedOut = useIsZoomedOut();
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el) return;

    // Escape stays in CAPTURE so it pre-empts the conversation modal close.
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      if (dropMenu) {
        closeDropMenu();
      } else if (selectedNodeId) {
        setSelectedNodeId(null);
      }
    };

    // Undo/Redo runs in BUBBLE so inner nodes (e.g. script-node with local
    // history) can intercept first via stopPropagation. Native browser undo
    // inside form fields is preserved by skipping editable targets here.
    const handleUndoRedo = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;

      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select, [contenteditable='true']")) {
        return; // let the browser handle native undo within inputs
      }

      if (e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        undo();
      } else if (e.key === "y" || (e.key === "z" && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        redo();
      }
    };

    // Copy/paste de nodos. BUBBLE y saltando campos editables para no pisar
    // el copy/paste nativo de texto. Ctrl+C copia la selección, Ctrl+Shift+C
    // agrega los descendientes, Ctrl+V pega. Lee vía ref para no re-registrar
    // el listener en cada cambio de nodes/edges.
    const handleCopyPaste = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "c" && key !== "v") return;

      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select, [contenteditable='true']")) {
        return; // copy/paste nativo dentro de campos de texto
      }

      if (key === "c") {
        // Si hay texto seleccionado en la página, respeta el copy nativo.
        if (window.getSelection()?.toString()) return;
        if (copyPasteRef.current.copy(e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
        }
      } else {
        if (e.shiftKey) return;
        if (!readCanvasClipboard()) return;
        e.preventDefault();
        e.stopPropagation();
        copyPasteRef.current.paste();
      }
    };

    // Figma-style V/H to toggle select/pan mode. Skip when typing.
    const handleModeShortcut = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "v" || e.key === "V") {
        e.preventDefault();
        setCanvasMode("select");
      } else if (e.key === "h" || e.key === "H") {
        e.preventDefault();
        setCanvasMode("pan");
      }
    };

    el.addEventListener("keydown", handleEscape, true);
    el.addEventListener("keydown", handleUndoRedo, false);
    el.addEventListener("keydown", handleCopyPaste, false);
    el.addEventListener("keydown", handleModeShortcut, false);
    return () => {
      el.removeEventListener("keydown", handleEscape, true);
      el.removeEventListener("keydown", handleUndoRedo, false);
      el.removeEventListener("keydown", handleCopyPaste, false);
      el.removeEventListener("keydown", handleModeShortcut, false);
    };
  }, [dropMenu, selectedNodeId, closeDropMenu, undo, redo]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  // Stable emit fn for context (always points to current collab impl)
  const emitNodeDataStable = useCallback((nodeId: string, updates: Record<string, unknown>) => {
    collab.emitNodeData(nodeId, updates);
  }, [collab.emitNodeData]);

  // Valor del context estable: si cambia, se re-renderizan TODOS los nodos
  // (el memo de cada nodo no corta un cambio de context). updateNodeData y
  // materializeCharacter cambian en cada render (dependen de `persist`), así
  // que se pasan por refs.
  const updateNodeDataRef = useRef(updateNodeData);
  const materializeCharacterRef = useRef(materializeCharacter);
  const materializeScriptRef = useRef(materializeScript);
  useEffect(() => {
    updateNodeDataRef.current = updateNodeData;
    materializeCharacterRef.current = materializeCharacter;
    materializeScriptRef.current = materializeScript;
  });
  const materializeScriptStable = useCallback(
    (scriptId: string, opts: ScriptMaterializeOptions) => materializeScriptRef.current(scriptId, opts),
    [],
  );

  // Actualiza los nodos vinculados con su origen: persiste si soy el editor;
  // en solo-ver, solo en pantalla.
  useEffect(() => {
    syncLinkedRef.current = async (list: Node[]) => {
      const patches = await computeLinkPatches(realConversationId, list);
      for (const [id, patch] of patches) {
        if (canEdit) updateNodeDataRef.current(id, patch as Partial<CanvasNodeData>);
        else setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
      }
      return patches as Map<string, Record<string, unknown>>;
    };
  });
  // Al abrir el canvas (y otra vez si recién paso a ser el editor, para
  // persistir lo que cambió).
  const linkSyncKeyRef = useRef("");
  useEffect(() => {
    if (!isLoaded || !realConversationId) return;
    const key = `${realConversationId}:${canEdit}`;
    if (linkSyncKeyRef.current === key) return;
    linkSyncKeyRef.current = key;
    if (!latestNodesRef.current.some((n) => n.type === "linked")) return;
    syncLinkedRef.current(latestNodesRef.current).catch((err) => console.warn("[canvas] vinculados:", err));
  }, [isLoaded, realConversationId, canEdit]);
  const persistNodeDataStable = useCallback(
    (nodeId: string, updates: Partial<CanvasNodeData>) => updateNodeDataRef.current(nodeId, updates),
    [],
  );
  const materializeCharacterStable = useCallback(
    (characterId: string) => materializeCharacterRef.current(characterId),
    [],
  );
  const canvasContextValue = useMemo(
    () => ({
      projectId,
      conversationId: realConversationId,
      generationConfig,
      openImagePicker: openImagePicker || noopImagePicker,
      emitNodeData: emitNodeDataStable,
      persistNodeData: persistNodeDataStable,
      canEdit,
      materializeCharacter: materializeCharacterStable,
      materializeScript: materializeScriptStable,
      linkUsage,
      openCanvas: hasOpenCanvas ? openCanvasStable : undefined,
    }),
    [projectId, realConversationId, generationConfig, openImagePicker, emitNodeDataStable, persistNodeDataStable, canEdit, materializeCharacterStable, materializeScriptStable, linkUsage, hasOpenCanvas, openCanvasStable],
  );

  return (
    <CanvasProvider value={canvasContextValue}>
    <div ref={canvasContainerRef} className="flex h-full w-full relative" tabIndex={-1}>
      <div className="flex-1 h-full">
        <SelectedNodesProvider value={selectedNodeIds}>
        <StaleNodesProvider value={staleMessages}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={onConnectStart}
          onConnectEnd={onConnectEnd}
          onBeforeDelete={confirmLinkedDelete}
          connectOnClick={false}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          onMoveEnd={onMoveEnd}
          onMouseMove={(e: React.MouseEvent) => {
            const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
            collab.emitCursorMove(flowPos.x, flowPos.y);
          }}
          nodeTypes={nodeTypes}
          defaultViewport={defaultViewport}
          fitView={!isLoaded || nodes.length === 0}
          nodesDraggable={canEdit}
          nodesConnectable={canEdit}
          edgesReconnectable={canEdit}
          deleteKeyCode={canEdit ? ["Backspace", "Delete"] : null}
          minZoom={0.1}
          maxZoom={2}
          edgeTypes={edgeTypes}
          defaultEdgeOptions={defaultEdgeOptions}
          proOptions={{ hideAttribution: true }}
          panOnDrag={canvasMode === "pan" ? true : [1, 2]}
          selectionOnDrag={canvasMode === "select"}
          selectionMode={SelectionMode.Partial}
          selectionKeyCode={canvasMode === "select" ? null : "Shift"}
          onNodeDragStop={endSnapDrag}
          onSelectionDragStop={endSnapDrag}
          snapToGrid={snapPrefs.grid}
          snapGrid={[24, 24]}
        >
          <SnapGuidesOverlay guides={snapGuides} />
          <CollapsedNodeStyles />
          <Background variant={BackgroundVariant.Lines} gap={24} size={1} color="var(--color-border)" className="opacity-30" />
          <ZoomControls />
          <LodZoomVar target={canvasContainerRef} />

          {/* Botón "RUN ALL" por nodo raíz: corre solo el flujo de esa raíz.
              Solo para el editor (en solo-ver no se ejecuta nada). Con la
              vista alejada se ocultan: tapaban los nombres y entre sí. */}
          {canEdit && !zoomedOut && flowRoots.map((root) => (
            <NodeToolbar
              key={`run-${root.id}`}
              nodeId={root.id}
              isVisible
              position={Position.Top}
              align="start"
              offset={8}
            >
              <button
                onClick={() => executeFromRoot(root.id)}
                disabled={isExecuting}
                title="Ejecutar solo este flujo (este nodo y todo lo que depende de él)"
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-brand text-brand-foreground text-xs font-bold shadow-lg cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isExecuting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                Ejecutar flujo
              </button>
            </NodeToolbar>
          ))}

          {/* En teléfono, "Solo lectura" va en una segunda fila: arriba no cabe. */}
          <Panel position="top-left" className={cn("!left-12", !canEdit && "max-md:!top-12 max-md:!left-0")}>
            <CanvasStatus
              canEdit={canEdit}
              editorName={editorName}
              saveStatus={persist.saveStatus}
              lastSavedAt={persist.lastSavedAt}
              staleCount={staleIds.length}
              onShowStale={showStaleNodes}
            />
          </Panel>
          <Panel position="top-right" className="flex items-center gap-2 max-md:flex-col max-md:items-end">
            <CanvasToolbar
              onRun={executeAll}
              runMessage={executionProgress?.message}
              runnableCount={runnable.total}
              pendingCount={runnable.pending}
              onClone={cloneCanvas}
              onLockAll={lockAllNodes}
              onReorder={reorderNodes}
              onCollapseAll={() => setAllCollapsed(true)}
              onExpandAll={() => setAllCollapsed(false)}
              canCollapseAll={anyExpanded}
              canExpandAll={anyCollapsed}
              onSaveTemplate={() => setSaveTemplateOpen(true)}
              onOpenTemplates={() => setTemplatePickerOpen(true)}
              snapGuides={snapPrefs.guides}
              snapGrid={snapPrefs.grid}
              onSnapChange={setSnapPrefs}
              isExecuting={isExecuting}
              isAllLocked={isAllLocked}
              nodeCount={nodes.length}
              onOpenHistory={() => setHistoryOpen(true)}
              videoCount={videoCount}
              onOpenVideos={() => { setImagesOpen(false); setVideosOpen(true); }}
              imageCount={imageCount}
              onOpenImages={() => { setVideosOpen(false); setImagesOpen(true); }}
              canEdit={canEdit}
            />
            <PresenceBar
              remoteUsers={collab.remoteUsers}
              localUser={collabUser && collab.myColor ? { name: collabUser.name, image: collabUser.image, color: collab.myColor } : undefined}
              isConnected={collab.isConnected}
            />
          </Panel>
          <Panel position="bottom-center" className="!mx-0 !mb-4 w-full pointer-events-none">
            <CanvasDock
              canvasMode={canvasMode}
              onCanvasModeChange={setCanvasMode}
              onAddNode={addNode}
              onOpenLinkPicker={openLinkPicker}
              isExecuting={isExecuting}
              canEdit={canEdit}
            />
          </Panel>
          {SHOW_AI_BAR && (
            <Panel position="bottom-center" className="!mb-20">
              <CanvasAiBar
                canEdit={canEdit}
                selectedCount={aiSelectedIds.length}
                selectedLabels={aiSelectedLabels}
                onSubmit={runCanvasAssist}
                canUndo={aiUndo !== null}
                onUndo={undoCanvasAssist}
              />
            </Panel>
          )}
          <CursorOverlay remoteUsers={collab.remoteUsers} />
          <ConnectorGhost remoteUsers={collab.remoteUsers} />
        </ReactFlow>
        </StaleNodesProvider>
        </SelectedNodesProvider>
      </div>

      {/* Drop-on-empty context menu */}
      {connectPicker && (
        <ConnectPicker
          x={connectPicker.x}
          y={connectPicker.y}
          title={connectPicker.origin.handleType === "source"
            ? `Conectar ${handleName(connectPicker.origin.handleId)} con…`
            : `Conectar a ${handleName(connectPicker.origin.handleId)} desde…`}
          direction={connectPicker.origin.handleType === "source" ? "out" : "in"}
          items={connectPickerItems}
          createOptions={connectPickerCreateOptions}
          onPick={pickConnectCandidate}
          onCreate={createFromConnectPicker}
          onHover={hoverConnectCandidate}
          onClose={closeConnectPicker}
        />
      )}

      {dropMenu && pendingDropRef.current && (
        <>
          <div className="fixed inset-0 z-40" onClick={closeDropMenu} />
          <div
            className="fixed z-50 bg-popover border border-border rounded-lg shadow-xl p-1 min-w-[160px]"
            style={{
              left: Math.max(8, Math.min(dropMenu.x, window.innerWidth - 220)),
              top: Math.max(8, Math.min(dropMenu.y, window.innerHeight - 50 - pendingDropRef.current.options.length * 34)),
            }}
          >
            <div className="px-3 py-1.5 text-[10px] text-muted-foreground uppercase tracking-wider">
              Crear nodo
            </div>
            {pendingDropRef.current.options.map(({ type, label, handle }) => {
              const iconMap: Record<string, typeof MessageSquare> = { text: MessageSquare, "text-practicante": Bot, image: ImageIcon, video: Video, note: StickyNote, "static-text": Type, "static-image": ImagePlus, "static-image-group": Images, "params-text": Settings, "params-image": Settings, "params-video": Settings, "params-scene": Settings, script: Sparkles, scene: Film, character: UserRound, linked: Link2 };
              const colorMap: Record<string, string> = { text: "text-blue-400", "text-practicante": "text-amber-400", image: "text-purple-400", video: "text-amber-400", note: "text-amber-500", "static-text": "text-blue-400", "static-image": "text-emerald-400", "static-image-group": "text-teal-400", "params-text": "text-yellow-400", "params-image": "text-yellow-400", "params-video": "text-yellow-400", "params-scene": "text-yellow-400", script: "text-fuchsia-400", scene: "text-violet-400", character: "text-pink-400", linked: "text-pink-400" };
              const isAI = !type.startsWith("static-") && type !== "scene" && type !== "note";
              const Icon = iconMap[type] || MessageSquare;
              const color = colorMap[type] || "text-muted-foreground";
              return (
                <button
                  key={`${type}-${handle}`}
                  onClick={() => handleDropMenuSelect({ type, label, handle })}
                  className="flex items-center gap-2 w-full px-3 py-1.5 text-sm rounded-md hover:bg-accent transition-colors"
                >
                  <Icon className={`h-3.5 w-3.5 ${color}`} />
                  {label}
                  {isAI && <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold px-1 py-0.5 rounded bg-primary/10 text-primary ml-auto"><Zap className="h-2.5 w-2.5" />IA</span>}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Node config panel - only for AI generation nodes */}
      {selectedNode && ["text", "image", "video"].includes(selectedNode.type!) && (
        <NodeConfigPanel
          node={selectedNode}
          nodes={nodes}
          generationConfig={generationConfig}
          edges={edges}
          onUpdateData={updateNodeData}
          onUpdateEdgePriority={updateEdgePriority}
          onDelete={deleteNode}
          onExecute={executeNode}
          isExecuting={isExecuting}
          onClose={() => setSelectedNodeId(null)}
          onFocusNode={focusNode}
        />
      )}

      {/* Practicante config panel */}
      {selectedNode && selectedNode.type === "text-practicante" && (
        <PracticanteConfigPanel
          node={selectedNode}
          edges={edges}
          onUpdateData={updateNodeData}
          onDelete={deleteNode}
          onExecute={executeNode}
          isExecuting={isExecuting}
          onClose={() => setSelectedNodeId(null)}
        />
      )}

      {/* Script config panel */}
      {selectedNode && selectedNode.type === "script" && (
        <ScriptConfigPanel
          node={selectedNode}
          generationConfig={generationConfig}
          edges={edges}
          onUpdateData={updateNodeData}
          onDelete={deleteNode}
          onClose={() => setSelectedNodeId(null)}
        />
      )}

      {/* Dry-run analysis panel (third column) */}
      {selectedNode &&
        selectedNode.type === "text-practicante" &&
        (selectedNode.data as { dryRunResponse?: string } | null)?.dryRunResponse && (
          <DryRunPanel node={selectedNode} onClose={() => {
            updateNodeData(selectedNode.id, { dryRunResponse: undefined } as Record<string, unknown>);
          }} />
        )}

      {/* Toast de copy/paste de nodos */}
      {copyToast && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-50 bg-popover border border-border rounded-lg shadow-xl px-3.5 py-2 text-xs text-foreground pointer-events-none max-w-[90%] text-center">
          {copyToast}
        </div>
      )}

      {/* Guardar canvas como template global */}
      <SaveTemplateModal
        isOpen={saveTemplateOpen}
        onClose={() => setSaveTemplateOpen(false)}
        conversationId={realConversationId}
        nodeCount={nodes.length}
      />

      {/* Picker de templates: inserción estilo snippet, solo para el editor.
          Se auto-abre en canvas vacío y también se abre desde el toolbar
          sobre un canvas con contenido. */}
      {canEdit && (
        <TemplatePicker
          isOpen={templatePickerOpen}
          onClose={() => setTemplatePickerOpen(false)}
          onUseTemplate={applyTemplate}
          emptyCanvas={nodes.length === 0}
        />
      )}

      {canEdit && realConversationId > 0 && (
        <LinkPicker
          isOpen={linkPickerOpen}
          conversationId={realConversationId}
          onClose={() => setLinkPickerOpen(false)}
          onLink={addLinkedNode}
          onLinkMany={addLinkedNodes}
          onLinkVideos={addLinkedVideos}
          alreadyLinked={alreadyLinked}
        />
      )}

      <VideosPanel
        conversationId={realConversationId}
        isOpen={videosOpen}
        nodes={nodes}
        edges={edges}
        onClose={() => setVideosOpen(false)}
        onFocusNode={(nodeId) => {
          setNodes((nds) => nds.map((n) => (n.selected === (n.id === nodeId) ? n : { ...n, selected: n.id === nodeId })));
          fitView({ nodes: [{ id: nodeId }], padding: 0.6, duration: 400, maxZoom: 1 });
        }}
      />

      <ImagesPanel
        conversationId={realConversationId}
        isOpen={imagesOpen}
        nodes={nodes}
        edges={edges}
        onClose={() => setImagesOpen(false)}
        onFocusNode={(nodeId) => {
          setNodes((nds) => nds.map((n) => (n.selected === (n.id === nodeId) ? n : { ...n, selected: n.id === nodeId })));
          fitView({ nodes: [{ id: nodeId }], padding: 0.6, duration: 400, maxZoom: 1 });
        }}
      />

      {/* History / Trash panel */}
      {realConversationId > 0 && (
        <HistoryPanel
          conversationId={realConversationId}
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          onCanvasRestored={handleCanvasRestored}
        />
      )}
    </div>
    </CanvasProvider>
  );
}

export function CanvasWorkspace(props: CanvasWorkspaceProps) {
  const [pickerState, setPickerState] = useState<{
    isOpen: boolean;
    onSelect: ((url: string) => void) | null;
    title: string;
  }>({ isOpen: false, onSelect: null, title: "" });

  const openImagePicker = useCallback((onSelect: (url: string) => void, title = "Seleccionar imagen") => {
    setPickerState({ isOpen: true, onSelect, title });
  }, []);

  const closeImagePicker = useCallback(() => {
    setPickerState({ isOpen: false, onSelect: null, title: "" });
  }, []);

  // Ref for collab emitNodeData - populated by CanvasWorkspaceInner
  const emitNodeDataRef = useRef<(nodeId: string, updates: Record<string, unknown>) => void>(() => {});

  return (
    <>
      <ReactFlowProvider>
        <CanvasWorkspaceInner {...props} emitNodeDataRef={emitNodeDataRef} openImagePicker={openImagePicker} />
      </ReactFlowProvider>

      {/* Image picker modal - rendered outside ReactFlow to avoid transform issues */}
      <ImagePickerModal
        projectId={props.projectId}
        isOpen={pickerState.isOpen}
        onClose={closeImagePicker}
        onSelect={(imageUrl) => {
          pickerState.onSelect?.(imageUrl);
        }}
        title={pickerState.title}
        multiSelect
      />
    </>
  );
}
