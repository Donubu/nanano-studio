"use client";

import { useState, useEffect, useCallback, useRef, memo } from "react";
import NextImage from "next/image";
import {
  LayoutGrid, ImageIcon, Video, Settings, Star, Download, Trash2,
  Undo2, ZoomIn, X, Loader2, ChevronLeft, ChevronRight, VolumeX,
  Upload, Clock, ChevronUp, RectangleHorizontal, RectangleVertical, Square,
  AlertTriangle, Play, PanelLeft, PanelLeftClose, RotateCcw, SlidersHorizontal, Eye, EyeOff,
  FolderPlus, Folder, ArrowLeft, Pencil, MoreHorizontal, Search, Volume2, Tag,
  MessageSquare, Brain, Send, ChevronDown, Copy, Check, Share2, Link, ExternalLink
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MessageInput, AttachedFile, MessageInputHandle } from "./message-input";
import { type ReferenceImage } from "./video-input-frames";
import { TopazStudio } from "./topaz-studio";
import { TopazStudioVideo } from "./topaz-studio-video";
import { VideoPlayer } from "./video-player";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ProjectModel as ConfigModel } from "./quality-selector";
import { ReasoningSelector, type ThinkingLevel } from "./reasoning-selector";
import { cn, formatDateTimeLocal } from "@/lib/utils";
import { getOpenRouterModelCaps } from "@/lib/openrouter-video-caps";
import { useNavigation } from "@/contexts/navigation-context";
import { type ImagenAspectRatio, getDailyPin } from "./image-settings";
import { supportsTextThinking as modelSupportsThinking } from "@/lib/text-thinking";
import { isNanoBananaModelId } from "@/lib/image-model-family";

// ---- Types ----

type MediaFilter = "all" | "images" | "videos" | "texts" | "favorites" | "deleted";
type FullFormat = "image" | "video" | "text";
type VideoMode = "none" | "keyframes" | "ingredients";

interface TagInfo {
  id: number;
  name: string;
  color: string;
}

interface Generation {
  type: "image" | "video" | "text";
  status?: "generating" | "completed" | "error";
  id: number;
  user_id?: number | null;
  conversation_id: number;
  conversation_user_id: number;
  conversation_title: string;
  user_name: string | null;
  user_image: string | null;
  content: string | null;
  quality_tier: string | null;
  model_name: string | null;
  model_id: number | null;
  generation_seed: number | null;
  is_favorite: boolean;
  reference_images: Array<{ url: string; mime_type: string | null }>;
  image_url: string | null;
  image_mime_type: string | null;
  image_file_size: number | null;
  image_aspect_ratio: string | null;
  image_size: string | null;
  has_2x: boolean;
  video_url: string | null;
  video_mime_type: string | null;
  video_file_size: number | null;
  video_duration: number | null;
  video_has_audio: boolean | null;
  video_aspect_ratio: string | null;
  audio_url: string | null;
  audio_mime_type: string | null;
  audio_file_size: number | null;
  audio_duration: number | null;
  audio_voice_config: null;
  music_url: string | null;
  music_mime_type: string | null;
  music_file_size: number | null;
  music_duration: number | null;
  music_config: null;
  text_content: string | null;
  thought: string | null;
  created_at: string;
  deleted_at: string | null;
  tags: TagInfo[];
}

interface InProgressItem {
  id: number;
  type: "image" | "video" | "text";
  status: string;
  progress?: number;
  ratio: number;
  userName?: string | null;
  userImage?: string | null;
  textContent?: string;
}

interface Collection {
  id: number;
  conversation_id: number;
  name: string;
  item_count: number;
  thumbnail_image_url: string | null;
  thumbnail_video_url: string | null;
  created_at: string;
  search_text: string | null;
}

interface GenerationConfigItem {
  generation_type: string;
  is_enabled: boolean;
  models: ConfigModel[];
}

interface FullModeWorkspaceProps {
  conversationId: number;
  // Crea la conversación real si el tab es draft (id 0) y devuelve su id.
  // Necesario para subir archivos al grid antes del primer mensaje.
  onEnsureConversation?: () => Promise<number | null>;
  projectId: number;
  messages: Array<{
    id: number;
    role: string;
    content: string;
    content_type?: string;
    image_url?: string | null;
    video_url?: string | null;
    isVideoGenerating?: boolean;
    videoProgress?: { status: string; message: string; progress?: number };
    isStreaming?: boolean;
    // Metadata for error reuse
    model_id?: number | null;
    quality_tier?: string | null;
    image_aspect_ratio?: string | null;
    image_size?: string | null;
    video_aspect_ratio?: string | null;
    video_duration?: number | null;
    video_has_audio?: boolean | null;
    images?: Array<{ url: string; mime_type: string | null }>;
  }>;
  isSending: boolean;
  generationConfig: GenerationConfigItem[];
  selectedConfigModelId: number | null;
  onSelectConfigModel: (id: number | null) => void;
  onSendImage: (content: string, files?: AttachedFile[], modelIdOverride?: number | null, imageSettings?: {
    aspectRatio: string; size: string; negativePrompt?: string; isImagen4?: boolean; seed?: number; numberOfImages?: number; supportsMultiImage?: boolean;
  }, generationTypeOverride?: "image", noContext?: boolean) => void;
  onSendVideo: (content: string, seed?: number, assetFiles?: AttachedFile[], numVariations?: number, videoInputsOverride?: { firstFrame?: string | null; lastFrame?: string | null; referenceImages?: ReferenceImage[] }) => void;
  onToggleFavorite: (messageId: number) => void;
  onArchiveMessage: (messageId: number) => void;
  videoDuration: number;
  videoAspectRatio: string;
  videoResolution: string;
  videoAudioEnabled: boolean;
  videoNegativePrompt: string;
  onVideoSettingsChange: (settings: { duration?: number; aspectRatio?: string; resolution?: string; audioEnabled?: boolean; negativePrompt?: string }) => void;
  imageAspectRatio: string;
  imageSize: string;
  imageNegativePrompt: string;
  numberOfImages: number;
  onImageSettingsChange: (settings: { aspectRatio?: string; size?: string; negativePrompt?: string; numberOfImages?: number }) => void;
  reusePrompt: string | null;
  onReusePromptUsed: () => void;
  isAdmin?: boolean;
  leftSidebarOpen: boolean;
  onToggleLeftSidebar: () => void;
  currentUserId: number;
}

// ---- Model capability helpers ----

function getVideoBackend(model: ConfigModel | undefined): "veo" | "xai" | "kling" | "kling26" | "omni" | "seedance" | null {
  if (!model) return null;
  if (model.api_backend === "xai") return "xai";
  // OpenRouter (Seedance y HappyWan): capacidades por model_id en
  // lib/openrouter-video-caps.ts (misma tabla que valida el backend).
  if (model.api_backend === "openrouter") return "seedance";
  // Gemini Omni: solo por api_backend ("kling-v3-omni" también contiene "omni")
  if (model.api_backend === "omni") return "omni";
  if (model.model_id === "kling-v2-6") return "kling26";
  if (model.api_backend === "kling" || model.model_id?.includes("kling")) return "kling";
  return "veo";
}

function getImageBackend(model: ConfigModel | undefined): "imagen4" | "grok" | "kling" | "nanoBanana" | null {
  if (!model) return null;
  if (model.api_backend === "xai" || model.model_id?.includes("grok")) return "grok";
  if (model.api_backend === "kling" || model.model_id?.includes("kling")) return "kling";
  if (isNanoBananaModelId(model.model_id)) return "nanoBanana";
  return "imagen4";
}

function getSupportedImageResolutions(backend: ReturnType<typeof getImageBackend>): string[] {
  if (backend === "grok" || backend === "kling") return ["1K", "2K"];
  // Imagen4 and Nano Banana support all three
  return ["1K", "2K", "4K"];
}

function getSupportedVideoResolutions(backend: ReturnType<typeof getVideoBackend>, modelId?: string): string[] {
  if (backend === "xai") return ["480p", "720p"];
  if (backend === "seedance") return [...getOpenRouterModelCaps(modelId ?? "").resolutions];
  if (backend === "kling" || backend === "kling26") return ["720p", "1080p"];
  if (backend === "omni") return ["720p"]; // fijo, sin selector
  // VEO 3.1 supports 720p, 1080p, and 4K
  return ["720p", "1080p", "4K"];
}

function getSupportedDurations(backend: ReturnType<typeof getVideoBackend>, modelId?: string): number[] {
  switch (backend) {
    case "veo": return [4, 6, 8];
    case "seedance": {
      const caps = getOpenRouterModelCaps(modelId ?? "");
      return Array.from({ length: caps.maxDuration - caps.minDuration + 1 }, (_, i) => caps.minDuration + i);
    }
    case "xai": return [4, 6, 8, 15];
    case "kling": return [4, 6, 8, 15];
    case "kling26": return [5, 10];
    // Omni: sin control de duración (se pide en el prompt) → lista vacía
    // oculta el selector y muestra el hint.
    case "omni": return [];
    default: return [4, 6, 8];
  }
}

function getSupportedVideoAspectRatios(backend: ReturnType<typeof getVideoBackend>, modelId?: string): string[] {
  switch (backend) {
    case "veo": return ["16:9", "9:16"];
    case "seedance": return [...getOpenRouterModelCaps(modelId ?? "").aspectRatios];
    case "xai": return ["16:9", "9:16", "1:1", "4:3", "3:4"];
    case "kling": return ["16:9", "9:16", "1:1"];
    case "kling26": return ["16:9", "9:16", "1:1"];
    case "omni": return ["16:9", "9:16"];
    default: return ["16:9", "9:16"];
  }
}

function getMaxVideoVariations(backend: ReturnType<typeof getVideoBackend>): number {
  return backend === "veo" ? 4 : 1;
}

function supportsVideoKeyframes(backend: ReturnType<typeof getVideoBackend>): boolean {
  // All backends support at least first frame (Omni v1: SOLO first frame; el
  // slot de last frame se oculta en el render igual que para xAI).
  return backend !== null;
}

function supportsVideoIngredients(backend: ReturnType<typeof getVideoBackend>): boolean {
  // Omni: referencias vía <IMAGE_REF_N> (el server traduce las menciones @refN
  // del prompt; mismo sistema que el nodo de video omni en canvas).
  // Seedance: input_references + @refN → @ImageN (lib/openrouter-video.ts).
  return backend === "veo" || backend === "kling" || backend === "omni" || backend === "seedance";
}

function getMaxVideoReferences(backend: ReturnType<typeof getVideoBackend>, modelId?: string): number {
  // Omni corta a 3 en lib/omni-video.ts; mostrar más slots solo confunde.
  if (backend === "omni") return 3;
  if (backend === "seedance") return getOpenRouterModelCaps(modelId ?? "").maxReferenceImages;
  return 14;
}

function supportsVideoAudio(backend: ReturnType<typeof getVideoBackend>): boolean {
  // Omni genera audio siempre pero sin toggle → false para ocultar el switch
  return backend === "veo" || backend === "kling" || backend === "kling26" || backend === "seedance";
}

// Modelos con arrobado @refN en el prompt (el backend traduce al marcador nativo).
function supportsRefMentions(backend: ReturnType<typeof getVideoBackend>): boolean {
  return backend === "omni" || backend === "seedance";
}

// ---- Component ----

export function FullModeWorkspace({
  conversationId,
  onEnsureConversation,
  projectId,
  messages,
  isSending,
  generationConfig,
  selectedConfigModelId,
  onSelectConfigModel,
  onSendImage,
  onSendVideo,
  onToggleFavorite,
  onArchiveMessage,
  videoDuration,
  videoAspectRatio,
  videoResolution,
  videoAudioEnabled,
  videoNegativePrompt,
  onVideoSettingsChange,
  imageAspectRatio,
  imageSize,
  imageNegativePrompt,
  numberOfImages,
  onImageSettingsChange,
  reusePrompt,
  onReusePromptUsed,
  isAdmin = false,
  leftSidebarOpen,
  onToggleLeftSidebar,
  currentUserId,
}: FullModeWorkspaceProps) {
  const navigation = useNavigation();

  // ---- State ----
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [activeCollectionId, setActiveCollectionId] = useState<number | null>(null);
  const [collectionGenerations, setCollectionGenerations] = useState<Generation[]>([]);
  const [dragOverCollectionId, setDragOverCollectionId] = useState<number | null>(null);
  const [editingCollectionName, setEditingCollectionName] = useState<number | null>(null);
  const [projectTags, setProjectTags] = useState<Array<{ id: number; name: string; color: string }>>([]);
  const [activeTagId, setActiveTagId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareState, setShareState] = useState<{ is_shared: boolean; share_url: string | null; visit_count: number } | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [format, setFormat] = useState<FullFormat>("image");
  const [videoMode, setVideoMode] = useState<VideoMode>("none");
  const [numVariations, setNumVariations] = useState(1);
  const [pinDialogFor, setPinDialogFor] = useState<number | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem("img_pin_unlocked") === getDailyPin();
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewSettingsOpen, setViewSettingsOpen] = useState(false);
  const [gridSize, setGridSizeState] = useState<"S" | "M" | "L">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("full-grid-size");
      if (saved === "S" || saved === "M" || saved === "L") return saved;
    }
    return "M";
  });
  const [showLabels, setShowLabelsState] = useState(() => {
    if (typeof window !== "undefined") return localStorage.getItem("full-show-labels") === "true";
    return false;
  });
  const [hoverAudio, setHoverAudioState] = useState(() => {
    if (typeof window !== "undefined") return localStorage.getItem("full-hover-audio") === "true";
    return false;
  });
  const setGridSize = (v: "S" | "M" | "L") => { setGridSizeState(v); localStorage.setItem("full-grid-size", v); };
  const setShowLabels = (v: boolean) => { setShowLabelsState(v); localStorage.setItem("full-show-labels", String(v)); };
  const setHoverAudio = (v: boolean) => { setHoverAudioState(v); localStorage.setItem("full-hover-audio", String(v)); };

  // Pagination
  const [pageSize, setPageSizeState] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("full-gallery-page-size");
      if (saved) { const n = Number(saved); if ([20, 50, 150, 200, 0].includes(n)) return n; }
    }
    return 50;
  });
  const [currentPage, setCurrentPage] = useState(0);
  const setPageSize = (v: number) => { setPageSizeState(v); localStorage.setItem("full-gallery-page-size", String(v)); setCurrentPage(0); };
  const rowHeight = GRID_SIZES[gridSize];
  const [reuseWarning, setReuseWarning] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<Generation | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showTopaz, setShowTopaz] = useState(false);
  const [showTopazVideo, setShowTopazVideo] = useState(false);
  const [videoFirstFrame, setVideoFirstFrame] = useState<string | null>(null);
  const [videoLastFrame, setVideoLastFrame] = useState<string | null>(null);
  const [videoReferenceImages, setVideoReferenceImages] = useState<ReferenceImage[]>([]);
  const [veoAvailableSlots, setVeoAvailableSlots] = useState<number | null>(null);
  const [internalPrompt, setInternalPrompt] = useState<string | null>(null);
  // Track selected model per format independently
  const [selectedImageModelId, setSelectedImageModelId] = useState<number | null>(null);
  const [selectedVideoModelId, setSelectedVideoModelId] = useState<number | null>(null);
  // Text format state
  const [selectedTextModelId, setSelectedTextModelId] = useState<number | null>(null);
  const [textThinkingLevel, setTextThinkingLevel] = useState<ThinkingLevel>("none");
  const [textShowThoughts, setTextShowThoughts] = useState(false);
  const [textStreamingItems, setTextStreamingItems] = useState<Map<string, { textContent: string; thought: string }>>(new Map());
  const [selectedTextItem, setSelectedTextItem] = useState<Generation | null>(null);
  const [selectedTextItemImages, setSelectedTextItemImages] = useState<string[]>([]);
  const [textModalMessages, setTextModalMessages] = useState<Array<{ role: "user" | "model"; content: string; thought?: string; user_name?: string | null; user_image?: string | null; created_at?: string; attachedImages?: string[] }>>([]);
  const [textModalStreaming, setTextModalStreaming] = useState(false);
  const [textModalStreamContent, setTextModalStreamContent] = useState("");

  // Kling asset tracking
  const [klingAssetList, setKlingAssetList] = useState<Array<{ assetId: string; type: string; label: string }>>([]);

  // Upload placeholders
  const [uploadingItems, setUploadingItems] = useState<Array<{ tempId: string; name: string; type: "image" | "video" }>>([]);

  // Drag-and-drop state
  const [isDragging, setIsDragging] = useState(false);
  const [dragOverTarget, setDragOverTarget] = useState<"first" | "last" | "reference" | null>(null);
  const [draggedMediaType, setDraggedMediaType] = useState<"image" | "video" | null>(null);
  const dragCounter = useRef(0);
  const messageInputRef = useRef<MessageInputHandle>(null);

  const gridRef = useRef<HTMLDivElement>(null);

  // ---- Derived: models & capabilities ----
  const imageConfig = generationConfig.find(c => c.generation_type === "image");
  const videoConfig = generationConfig.find(c => c.generation_type === "video");
  const textConfig = generationConfig.find(c => c.generation_type === "text");
  const imageModels = imageConfig?.models || [];
  const videoModels = videoConfig?.models || [];
  const textModels = textConfig?.models || [];

  // Resolve active model per format using local state, falling back to project default
  const activeVideoModel = videoModels.find(m => m.id === selectedVideoModelId) || videoModels.find(m => m.is_default) || videoModels[0];
  const videoBackend = getVideoBackend(activeVideoModel);
  const isVeoProvider = format === "video" && videoBackend === "veo";
  const isKlingOmni = videoBackend === "kling"; // v3 Omni — supports inline assets with @mentions
  const isKling26 = videoBackend === "kling26"; // v2.6 — text/frames only
  const klingHasVideoInput = klingAssetList.some(a => a.type === "video");
  const klingMaxAssets = klingHasVideoInput ? 5 : 7;
  const isKlingAssetMode = format === "video" && isKlingOmni;

  const activeImageModel = imageModels.find(m => m.id === selectedImageModelId) || imageModels.find(m => m.is_default) || imageModels[0];
  const isImagen4 = activeImageModel?.model_id?.includes("imagen-4") || activeImageModel?.model_id?.includes("grok-imagine-image") || activeImageModel?.model_id?.includes("kling-omni-image");
  const supportsMultiImage = isNanoBananaModelId(activeImageModel?.model_id);

  const activeTextModel = textModels.find(m => m.id === selectedTextModelId) || textModels.find(m => m.is_default) || textModels[0];
  const supportsTextThinking = modelSupportsThinking(activeTextModel?.model_id);

  // Current model for display
  const currentModel = format === "text" ? activeTextModel : format === "image" ? activeImageModel : activeVideoModel;

  // Sync parent selectedConfigModelId when format changes
  useEffect(() => {
    const model = format === "text" ? activeTextModel : format === "image" ? activeImageModel : activeVideoModel;
    if (model) onSelectConfigModel(model.id);
  }, [format]); // eslint-disable-line react-hooks/exhaustive-deps

  // Migrate or clear attached files when switching format or assetMode (model switch within video)
  const prevAssetMode = useRef(isKlingAssetMode);
  const prevFormat = useRef(format);
  useEffect(() => {
    if (prevFormat.current !== format || prevAssetMode.current !== isKlingAssetMode) {
      const prevFmt = prevFormat.current;
      const wasAssetMode = prevAssetMode.current;
      const currentFiles = messageInputRef.current?.getFiles() || [];

      if (format === "text" && prevFmt !== "text") {
        // Switching TO text: keep image files, clear video-specific state
        setVideoReferenceImages([]);
        setVideoFirstFrame(null);
        setVideoLastFrame(null);
      } else if (prevFmt === "text" && format !== "text") {
        // Switching FROM text: keep image files, clear video-specific state
        setVideoReferenceImages([]);
        setVideoFirstFrame(null);
        setVideoLastFrame(null);
      } else if (prevFmt === format && format === "video") {
        // Same format (video), but model changed (assetMode toggled)
        if (!wasAssetMode && isKlingAssetMode) {
          // VEO → Kling Omni: migrate videoReferenceImages to Kling assets
          // Strip assetId so addFiles assigns fresh sequential IDs
          const imageFiles: AttachedFile[] = videoReferenceImages.map((ref, i) => ({
            dataUrl: ref.image,
            mimeType: "image/png",
            name: `reference_${i + 1}.png`,
            type: "image" as const,
            size: ref.image.length,
          }));
          setVideoReferenceImages([]);
          setVideoMode("none");
          messageInputRef.current?.clearFiles();
          if (imageFiles.length > 0) {
            // Use requestAnimationFrame to ensure React has committed the new assetMode prop
            requestAnimationFrame(() => messageInputRef.current?.addFiles(imageFiles));
          }
        } else if (wasAssetMode && !isKlingAssetMode) {
          // Kling Omni → VEO/other: migrate Kling image assets to videoReferenceImages
          const imageAssets = currentFiles.filter(f => f.type === "image");
          messageInputRef.current?.clearFiles();
          if (imageAssets.length > 0 && hasIngredients) {
            const refs = imageAssets.slice(0, 3).map(f => ({ image: f.dataUrl, type: "ASSET" as const }));
            setVideoReferenceImages(refs);
            setVideoMode("ingredients");
          }
        } else {
          messageInputRef.current?.clearFiles();
        }
      } else if (prevFmt === "image" && format === "video" && currentFiles.length > 0) {
        // Image → Video: migrate image references
        // Strip assetId from files so addFiles assigns fresh sequential IDs
        const imageFiles: AttachedFile[] = currentFiles.filter(f => f.type === "image").map(({ assetId, ...rest }) => rest);
        if (isKlingAssetMode) {
          // Kling Omni: re-add as assets
          messageInputRef.current?.clearFiles();
          if (imageFiles.length > 0) {
            requestAnimationFrame(() => messageInputRef.current?.addFiles(imageFiles));
          }
        } else if (hasIngredients && imageFiles.length > 0) {
          // VEO/other: migrate to videoReferenceImages (max 3)
          const refs = imageFiles.slice(0, 3).map(f => ({ image: f.dataUrl, type: "ASSET" as const }));
          setVideoReferenceImages(refs);
          setVideoMode("ingredients");
          messageInputRef.current?.clearFiles();
        } else {
          messageInputRef.current?.clearFiles();
        }
      } else if (prevFmt === "video" && format === "image") {
        // Video → Image: migrate references back to file attachments
        const allRefs = [
          ...videoReferenceImages.map((ref, i) => ({
            dataUrl: ref.image,
            mimeType: "image/png",
            name: `reference_${i + 1}.png`,
            type: "image" as const,
            size: ref.image.length,
          })),
          ...currentFiles.filter(f => f.type === "image"),
        ];
        setVideoReferenceImages([]);
        messageInputRef.current?.clearFiles();
        if (allRefs.length > 0) {
          requestAnimationFrame(() => messageInputRef.current?.addFiles(allRefs));
        }
      } else {
        messageInputRef.current?.clearFiles();
      }

      prevFormat.current = format;
      prevAssetMode.current = isKlingAssetMode;
    }
  }, [format, isKlingAssetMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle model selection: save per-format and notify parent
  // Note: file migration between video models (VEO↔Kling) is handled by the useEffect on isKlingAssetMode
  const handleSelectModel = useCallback((id: number) => {
    if (format === "text") {
      setSelectedTextModelId(id);
    } else if (format === "image") {
      setSelectedImageModelId(id);
    } else {
      setSelectedVideoModelId(id);
    }
    onSelectConfigModel(id);
  }, [format, onSelectConfigModel]);

  // Video capability checks
  const supportedDurations = getSupportedDurations(videoBackend, activeVideoModel?.model_id);
  const supportedVideoAR = getSupportedVideoAspectRatios(videoBackend, activeVideoModel?.model_id);
  const maxVideoVariations = getMaxVideoVariations(videoBackend);
  const hasKeyframes = supportsVideoKeyframes(videoBackend);
  const hasIngredients = supportsVideoIngredients(videoBackend);
  const hasAudioToggle = supportsVideoAudio(videoBackend);
  const maxVideoReferences = getMaxVideoReferences(videoBackend, activeVideoModel?.model_id);
  const isOmniVideo = videoBackend === "omni";
  // Omni y Seedance: referencias arrobables como @refN en el prompt.
  const hasRefMentions = supportsRefMentions(videoBackend);

  // Track placeholder IDs so we can clean them up after generation
  const placeholderIdsRef = useRef<number[]>([]);
  // Todos los marcadores que puso esta pestaña: ya se ven como progreso local.
  const [ownPlaceholderIds, setOwnPlaceholderIds] = useState<ReadonlySet<number>>(() => new Set());

  // In-progress items from local messages (current user's generations)
  const localInProgress: InProgressItem[] = messages
    .filter(m => m.role === "model" && (m.isVideoGenerating || m.isStreaming) && !m.image_url && !m.video_url)
    .map(m => {
      const isVideo = m.content_type === "video" || !!m.isVideoGenerating;
      const ar = isVideo ? videoAspectRatio : imageAspectRatio;
      const parts = ar.split(":");
      const ratio = parts.length === 2 ? parseFloat(parts[0]) / parseFloat(parts[1]) : 1;
      return {
        id: m.id,
        type: isVideo ? "video" as const : "image" as const,
        status: m.videoProgress?.message || (m.isStreaming ? "Generando imagen..." : "Procesando..."),
        progress: m.videoProgress?.progress,
        ratio,
      };
    });

  // En curso según la BD: de otras personas y las propias que no empezaron en
  // esta pestaña (Claude por MCP, otra pestaña). Las de esta pestaña ya están en
  // localInProgress: las imágenes se reconocen por su marcador; un video lo crea
  // la ruta, así que se descuentan tantos propios como haya en curso acá.
  let localVideos = localInProgress.filter(i => i.type === "video").length;
  const remoteInProgress: InProgressItem[] = generations
    .filter(g => g.status === "generating" && !ownPlaceholderIds.has(g.id))
    .filter(g => g.user_id !== currentUserId || g.type !== "video" || localVideos-- <= 0)
    .map(g => {
      const ar = g.type === "video"
        ? (g.video_aspect_ratio || videoAspectRatio)
        : (g.image_aspect_ratio || imageAspectRatio);
      const parts = ar.split(":");
      const ratio = parts.length === 2 ? parseFloat(parts[0]) / parseFloat(parts[1]) : 1;
      return {
        id: g.id,
        type: g.type,
        status: g.user_id === currentUserId
          ? `Generando ${g.type === "video" ? "video" : "imagen"}...`
          : `${g.user_name || "Alguien"} está generando...`,
        ratio,
        userName: g.user_name,
        userImage: g.user_image,
      };
    });

  const inProgressItems: InProgressItem[] = [...localInProgress, ...remoteInProgress];

  // Error items from messages (failed generations)
  const errorItems = messages
    .filter(m => m.role === "model" && !m.isVideoGenerating && !m.isStreaming && !m.image_url && !m.video_url && m.content && m.content.startsWith("Error:"))
    .map(m => {
      // Find the closest preceding user message (by id) to recover the prompt and references
      const precedingUserMsg = messages
        .filter(um => um.role === "user" && um.id < m.id)
        .sort((a, b) => b.id - a.id)[0];
      // Determine type from error metadata or content
      const isVideo = m.video_aspect_ratio || m.video_duration || m.content.includes("video");
      return {
        id: m.id,
        type: (isVideo ? "video" : "image") as "image" | "video",
        message: m.content.replace(/^Error:\s*/, ""),
        prompt: precedingUserMsg?.content || null,
        model_id: m.model_id || null,
        image_aspect_ratio: m.image_aspect_ratio || null,
        image_size: m.image_size || null,
        video_aspect_ratio: m.video_aspect_ratio || null,
        video_duration: m.video_duration || null,
        video_has_audio: m.video_has_audio,
        reference_images: precedingUserMsg?.images || [],
      };
    });

  // Filtered generations
  const activeGenerations = generations.filter(g => !g.deleted_at);
  const deletedGenerations = generations.filter(g => !!g.deleted_at);
  const searchLower = searchQuery.toLowerCase().trim();
  const searchWords = searchLower ? searchLower.split(/\s+/).filter(Boolean) : [];

  // Search scoring: 2 = exact phrase match, 1 = all words match, 0.5 = any word match, -1 = no match
  const searchScore = (text: string | null | undefined): number => {
    if (!searchLower || !text) return searchLower ? -1 : 0;
    const lower = text.toLowerCase();
    if (lower.includes(searchLower)) return 2; // exact phrase
    if (searchWords.length > 1 && searchWords.every(w => lower.includes(w))) return 1; // all words
    if (searchWords.some(w => lower.includes(w))) return 0.5; // any word
    return -1;
  };

  const filteredGenerations = (filter === "deleted"
    ? deletedGenerations
    : activeGenerations.filter(g => {
        if (filter === "images") return g.type === "image";
        if (filter === "videos") return g.type === "video";
        if (filter === "texts") return g.type === "text";
        if (filter === "favorites") return g.is_favorite;
        return true;
      })
  ).filter(g => searchScore(g.content) >= 0)
   .filter(g => !activeTagId || g.tags.some(t => t.id === activeTagId))
   .filter(g => g.status !== "generating"); // Generating items shown via inProgressItems

  // Reset page when filters change
  const filterKey = `${filter}-${searchLower}-${activeTagId}`;
  const prevFilterKey = useRef(filterKey);
  if (prevFilterKey.current !== filterKey) {
    prevFilterKey.current = filterKey;
    if (currentPage !== 0) setCurrentPage(0);
  }

  // Paginate filtered generations
  const totalFilteredCount = filteredGenerations.length;
  const totalPages = pageSize === 0 ? 1 : Math.ceil(totalFilteredCount / pageSize);
  const paginatedGenerations = pageSize === 0
    ? filteredGenerations
    : filteredGenerations.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  const imageCount = activeGenerations.filter(g => g.type === "image").length;
  const videoCount = activeGenerations.filter(g => g.type === "video").length;
  const textCount = activeGenerations.filter(g => g.type === "text").length;
  const favoriteCount = activeGenerations.filter(g => g.is_favorite).length;
  const hasImages = imageCount > 0;
  const hasVideos = videoCount > 0;
  const hasTexts = textCount > 0;
  const hasFavorites = favoriteCount > 0;
  const hasDeleted = deletedGenerations.length > 0;

  // Tags in use across visible generations (main grid or active collection)
  const visibleGens = activeCollectionId ? collectionGenerations : activeGenerations;
  const usedTags = projectTags.filter(t => visibleGens.some(g => g.tags.some(gt => gt.id === t.id)));

  // Supported resolutions per model
  const imageBackend = getImageBackend(activeImageModel);
  const supportedImageResolutions = getSupportedImageResolutions(imageBackend);
  const supportedVideoResolutions = getSupportedVideoResolutions(videoBackend, activeVideoModel?.model_id);

  // ---- Auto-correct settings when model changes ----
  useEffect(() => {
    if (format === "video") {
      // supportedDurations vacío = el modelo no tiene control de duración (Omni)
      if (supportedDurations.length > 0 && !supportedDurations.includes(videoDuration)) {
        onVideoSettingsChange({ duration: supportedDurations[supportedDurations.length - 1] });
      }
      if (!supportedVideoAR.includes(videoAspectRatio)) {
        onVideoSettingsChange({ aspectRatio: supportedVideoAR[0] });
      }
      if (!supportedVideoResolutions.includes(videoResolution)) {
        onVideoSettingsChange({ resolution: supportedVideoResolutions[supportedVideoResolutions.length - 1] });
      }
      if (numVariations > maxVideoVariations) {
        setNumVariations(maxVideoVariations);
      }
      if (videoMode === "ingredients" && !hasIngredients) {
        setVideoMode("none");
      }
      if (videoMode === "keyframes" && !hasKeyframes) {
        setVideoMode("none");
      }
      // Limpiar estado que el nuevo modelo no soporta. Sin esto las
      // referencias quedaban invisibles en el UI (videoMode "none" no las
      // pinta) pero handleSend las seguía enviando y backends como Omni las
      // consumían igual → generaciones con referencias fantasma.
      if (!hasIngredients && videoReferenceImages.length > 0) {
        setVideoReferenceImages([]);
      }
      if (videoReferenceImages.length > maxVideoReferences) {
        setVideoReferenceImages(videoReferenceImages.slice(0, maxVideoReferences));
      }
      if ((videoBackend === "xai" || videoBackend === "omni") && videoLastFrame) {
        setVideoLastFrame(null);
      }
    }
  }, [activeVideoModel?.id, format]);

  useEffect(() => {
    if (format === "image" && !supportedImageResolutions.includes(imageSize)) {
      onImageSettingsChange({ size: supportedImageResolutions[supportedImageResolutions.length - 1] });
    }
  }, [activeImageModel?.id, format]);

  // ---- Data fetching ----
  const fetchGenerations = useCallback(async () => {
    try {
      const [genRes, colRes, tagRes] = await Promise.all([
        fetch(`/api/conversations/${conversationId}/generations`),
        fetch(`/api/conversations/${conversationId}/collections`),
        fetch(`/api/projects/${projectId}/tags`),
      ]);
      if (genRes.ok) {
        const data = await genRes.json();
        setGenerations(data);
      }
      if (colRes.ok) {
        const data = await colRes.json();
        setCollections(data.collections || []);
      }
      if (tagRes.ok) {
        const data = await tagRes.json();
        setProjectTags(data || []);
      }
    } catch (err) {
      console.error("Error fetching generations:", err);
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  const fetchCollectionItems = useCallback(async (colId: number) => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}/collections/${colId}`);
      if (res.ok) {
        const data = await res.json();
        setCollectionGenerations(data.generations || []);
      }
    } catch (err) {
      console.error("Error fetching collection items:", err);
    }
  }, [conversationId]);

  useEffect(() => {
    if (activeCollectionId) {
      fetchCollectionItems(activeCollectionId);
    } else {
      setCollectionGenerations([]);
    }
  }, [activeCollectionId, fetchCollectionItems]);

  const handleCreateCollection = async () => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Sin nombre" }),
      });
      if (res.ok) {
        const col = await res.json();
        setCollections(prev => [col, ...prev]);
        setEditingCollectionName(col.id);
      }
    } catch (err) {
      console.error("Error creating collection:", err);
    }
  };

  const handleRenameCollection = async (colId: number, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await fetch(`/api/conversations/${conversationId}/collections/${colId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      setCollections(prev => prev.map(c => c.id === colId ? { ...c, name: trimmed } : c));
    } catch (err) {
      console.error("Error renaming collection:", err);
    }
    setEditingCollectionName(null);
  };

  const handleDeleteCollection = async (colId: number) => {
    const col = collections.find(c => c.id === colId);
    if (!confirm(`¿Eliminar la colección "${col?.name || ""}"? Los items volverán a la grilla principal.`)) return;
    try {
      await fetch(`/api/conversations/${conversationId}/collections/${colId}`, { method: "DELETE" });
      setCollections(prev => prev.filter(c => c.id !== colId));
      if (activeCollectionId === colId) setActiveCollectionId(null);
      // Re-fetch generations since items return to main grid
      fetchGenerations();
    } catch (err) {
      console.error("Error deleting collection:", err);
    }
  };

  const handleDropOnCollection = async (colId: number, generationId: number) => {
    setDragOverCollectionId(null);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/collections/${colId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: [generationId] }),
      });
      if (res.ok) {
        const data = await res.json();
        const gen = generations.find(g => g.id === generationId);
        const genContent = gen?.content || "";
        setGenerations(prev => prev.filter(g => g.id !== generationId));
        setCollections(prev => prev.map(c => c.id === colId ? {
          ...c,
          item_count: data.item_count,
          thumbnail_image_url: data.thumbnail_image_url,
          thumbnail_video_url: data.thumbnail_video_url,
          search_text: c.search_text ? `${c.search_text} ${genContent}` : genContent,
        } : c));
      }
    } catch (err) {
      console.error("Error adding to collection:", err);
    }
  };

  const handleRemoveFromCollection = async (colId: number, generationId: number) => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}/collections/${colId}/items`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: [generationId] }),
      });
      if (res.ok) {
        setCollectionGenerations(prev => prev.filter(g => g.id !== generationId));
        // Update collection count and thumbnail
        const remaining = collectionGenerations.filter(g => g.id !== generationId);
        const firstRemaining = remaining[0];
        setCollections(prev => prev.map(c => c.id === colId ? {
          ...c,
          item_count: Math.max(0, c.item_count - 1),
          thumbnail_image_url: firstRemaining?.image_url || null,
          thumbnail_video_url: firstRemaining?.video_url || null,
        } : c));
        fetchGenerations();
      }
    } catch (err) {
      console.error("Error removing from collection:", err);
    }
  };

  useEffect(() => {
    if (conversationId > 0) {
      fetchGenerations();
    } else {
      setLoading(false);
    }
  }, [conversationId, fetchGenerations]);

  // Refresh when in-progress items complete and clean up DB placeholders
  const prevLocalInProgressCount = useRef(localInProgress.length);
  useEffect(() => {
    if (prevLocalInProgressCount.current > 0 && localInProgress.length < prevLocalInProgressCount.current) {
      // Clean up DB placeholders
      const ids = placeholderIdsRef.current;
      if (ids.length > 0) {
        fetch(`/api/conversations/${conversationId}/messages/placeholder`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
        }).catch(() => {});
        placeholderIdsRef.current = [];
      }
      fetchGenerations();
    }
    prevLocalInProgressCount.current = localInProgress.length;
  }, [localInProgress.length, fetchGenerations, conversationId]);

  // Polling for shared conversations - detect new generations from other users
  const generationsRef = useRef(generations);
  useEffect(() => { generationsRef.current = generations; }, [generations]);

  useEffect(() => {
    if (conversationId <= 0) return;

    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/conversations/${conversationId}/generations`);
        if (!res.ok) return;
        const serverGenerations: Generation[] = await res.json();
        const localGens = generationsRef.current;

        // Detect any difference: new items, removed items, or status changes
        const serverIds = new Set(serverGenerations.map(g => g.id));
        const localIds = new Set(localGens.map(g => g.id));
        const hasNew = serverGenerations.some(g => !localIds.has(g.id));
        const hasRemoved = localGens.some(g => !serverIds.has(g.id));
        const hasStatusChange = serverGenerations.some(sg => {
          const local = localGens.find(g => g.id === sg.id);
          return local && local.status !== sg.status;
        });

        if (hasNew || hasRemoved || hasStatusChange) {
          fetchGenerations();
        }
      } catch { /* ignore */ }
    }, 5000);

    return () => clearInterval(pollInterval);
  }, [conversationId, fetchGenerations]);

  // Poll VEO slots — only when video is generating or format is video (initial fetch)
  const hasVideoGenerating = messages.some(m => m.isVideoGenerating);
  useEffect(() => {
    if (!isVeoProvider) { setVeoAvailableSlots(null); return; }
    const fetchSlots = async () => {
      try {
        const res = await fetch("/api/veo-slots");
        if (res.ok) {
          const data = await res.json();
          setVeoAvailableSlots(data.available);
          if (data.available > 0 && numVariations > data.available) setNumVariations(data.available);
        }
      } catch { /* ignore */ }
    };
    fetchSlots();
    if (!hasVideoGenerating) return; // only poll continuously when generating
    const interval = setInterval(fetchSlots, 10000);
    return () => clearInterval(interval);
  }, [isVeoProvider, hasVideoGenerating]);

  // ---- Handlers ----

  // Upload external file to grid (from file picker, paste, or desktop drag — NOT from grid drag)
  const handleExternalFileAdded = useCallback(async (file: AttachedFile) => {
    if (!file.dataUrl || (!file.type.startsWith?.("image") && file.type !== "image" && file.type !== "video")) return;
    const tempId = `upload_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const fileType = (file.type === "video" ? "video" : "image") as "image" | "video";

    // Show placeholder while uploading
    setUploadingItems(prev => [...prev, { tempId, name: file.name, type: fileType }]);

    // Detect aspect ratio from image dimensions
    let detectedAspectRatio: string | undefined;
    if (fileType === "image" && file.dataUrl) {
      try {
        const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
          img.onerror = reject;
          img.src = file.dataUrl!;
        });
        if (dims.w > 0 && dims.h > 0) {
          const r = dims.w / dims.h;
          if (Math.abs(r - 16 / 9) < 0.1) detectedAspectRatio = "16:9";
          else if (Math.abs(r - 9 / 16) < 0.1) detectedAspectRatio = "9:16";
          else if (Math.abs(r - 4 / 3) < 0.1) detectedAspectRatio = "4:3";
          else if (Math.abs(r - 3 / 4) < 0.1) detectedAspectRatio = "3:4";
          else if (Math.abs(r - 1) < 0.1) detectedAspectRatio = "1:1";
          else detectedAspectRatio = `${dims.w}:${dims.h}`;
        }
      } catch { /* ignore detection errors */ }
    }

    try {
      // Conversación nueva en blanco (tab draft, id 0): crearla primero o el
      // upload va a /api/conversations/0/uploads → "Conversación no encontrada".
      let targetConversationId = conversationId;
      if (targetConversationId <= 0) {
        const ensured = await onEnsureConversation?.();
        if (!ensured) {
          setUploadError("No se pudo crear la conversación para subir el archivo");
          setTimeout(() => setUploadError(null), 6000);
          return;
        }
        targetConversationId = ensured;
      }

      const res = await fetch(`/api/conversations/${targetConversationId}/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataUrl: file.dataUrl,
          mimeType: file.mimeType,
          name: file.name,
          aspectRatio: detectedAspectRatio,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        // Replace placeholder with real grid item
        const newGen: Generation = {
          type: data.type,
          id: data.id,
          conversation_id: targetConversationId,
          conversation_user_id: 0,
          conversation_title: "",
          user_name: null,
          user_image: null,
          content: `Archivo subido: ${data.name}`,
          quality_tier: null,
          model_name: null,
          model_id: null,
          generation_seed: null,
          reference_images: [],
          is_favorite: false,
          image_url: data.type === "image" ? data.url : null,
          image_mime_type: data.type === "image" ? data.mimeType : null,
          image_file_size: data.type === "image" ? data.fileSize : null,
          image_aspect_ratio: data.type === "image" ? (detectedAspectRatio || null) : null,
          image_size: null,
          has_2x: false,
          video_url: data.type === "video" ? data.url : null,
          video_mime_type: data.type === "video" ? data.mimeType : null,
          video_file_size: data.type === "video" ? data.fileSize : null,
          video_duration: null,
          video_has_audio: null,
          video_aspect_ratio: data.type === "video" ? (detectedAspectRatio || null) : null,
          audio_url: null, audio_mime_type: null, audio_file_size: null, audio_duration: null, audio_voice_config: null,
          music_url: null, music_mime_type: null, music_file_size: null, music_duration: null, music_config: null,
          text_content: null,
          thought: null,
          created_at: new Date().toISOString(),
          deleted_at: null,
          tags: [],
        };
        setGenerations(prev => [newGen, ...prev]);
      } else {
        const errData = await res.json().catch(() => null);
        const msg = errData?.error || "Error al subir el archivo";
        setUploadError(msg);
        setTimeout(() => setUploadError(null), 6000);
      }
    } catch (err) {
      console.error("Error uploading external file:", err);
    } finally {
      setUploadingItems(prev => prev.filter(u => u.tempId !== tempId));
    }
  }, [conversationId, onEnsureConversation]);

  const handleSendText = async (content: string, files?: AttachedFile[]) => {
    if (!content.trim() || !activeTextModel) return;
    const tempId = `text_${Date.now()}`;

    // Add streaming placeholder
    setTextStreamingItems(prev => {
      const next = new Map(prev);
      next.set(tempId, { textContent: "", thought: "" });
      return next;
    });

    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content,
          ...(files && files.length > 0 && { files }),
          selected_model_id: activeTextModel.id,
          generation_type_override: "text",
          no_context: true,
          ...(supportsTextThinking && textThinkingLevel !== "none" && { thinking_level: textThinkingLevel }),
          ...(supportsTextThinking && textThinkingLevel !== "none" && { include_thoughts: true }),
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Stream failed");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accText = "";
      let accThought = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "chunk") {
              accText += data.text;
              setTextStreamingItems(prev => {
                const next = new Map(prev);
                next.set(tempId, { textContent: accText, thought: accThought });
                return next;
              });
            } else if (data.type === "thought") {
              accThought += data.text;
            } else if (data.type === "complete" || data.type === "error") {
              break;
            }
          } catch { /* ignore parse errors */ }
        }
      }
    } catch (err) {
      console.error("Text generation error:", err);
    } finally {
      // Remove streaming item and refresh gallery
      setTextStreamingItems(prev => {
        const next = new Map(prev);
        next.delete(tempId);
        return next;
      });
      fetchGenerations();
    }
  };

  const handleSend = async (content: string, files?: AttachedFile[]) => {
    if (!content.trim()) return;

    // Text format: handle via direct SSE (no placeholders needed)
    if (format === "text") {
      handleSendText(content, files);
      return;
    }

    // Create DB placeholders so other users see generation in progress
    // Skip for imagen4 and video endpoints since they create their own placeholders
    const endpointCreatesPlaceholders = format === "video" || !!isImagen4;
    if (!endpointCreatesPlaceholders) {
      try {
        const res = await fetch(`/api/conversations/${conversationId}/messages/placeholder`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "image",
            count: numVariations,
            aspectRatio: imageAspectRatio,
            size: imageSize,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          placeholderIdsRef.current = data.ids || [];
          setOwnPlaceholderIds(prev => new Set([...prev, ...placeholderIdsRef.current]));
        }
      } catch { /* ignore */ }
    }

    if (format === "video") {
      onSendVideo(content, undefined, files, numVariations, {
        firstFrame: videoFirstFrame,
        lastFrame: videoLastFrame,
        referenceImages: videoReferenceImages.length > 0 ? videoReferenceImages : undefined,
      });
      setVideoFirstFrame(null);
      setVideoLastFrame(null);
      setVideoReferenceImages([]);
    } else {
      const imgSettings = {
        aspectRatio: imageAspectRatio,
        size: imageSize,
        negativePrompt: imageNegativePrompt || undefined,
        isImagen4: !!isImagen4,
        numberOfImages: numVariations,
        supportsMultiImage: !!supportsMultiImage,
      };
      onSendImage(content, files, undefined, imgSettings, "image", true);
    }
  };

  const handleToggleFavorite = async (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    onToggleFavorite(id);
    setGenerations(prev => prev.map(g => g.id === id ? { ...g, is_favorite: !g.is_favorite } : g));
    if (selectedItem?.id === id) setSelectedItem(prev => prev ? { ...prev, is_favorite: !prev.is_favorite } : prev);
    if (selectedTextItem?.id === id) setSelectedTextItem(prev => prev ? { ...prev, is_favorite: !prev.is_favorite } : prev);
  };

  const handleDelete = async (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!confirm("¿Eliminar este elemento?")) return;
    onArchiveMessage(id);
    // Find the generation to get its URL and remove from references
    const gen = generations.find(g => g.id === id);
    if (gen) {
      const url = gen.image_url || gen.video_url;
      if (url) {
        // Remove from VEO reference images (match by sourceUrl or image)
        setVideoReferenceImages(prev => prev.filter(ref => ref.sourceUrl !== url && ref.image !== url));
        // Remove from MessageInput attached files (match by sourceUrl)
        messageInputRef.current?.removeFileByUrl(url);
      }
    }
    setGenerations(prev => prev.map(g => g.id === id ? { ...g, deleted_at: new Date().toISOString() } : g));
    if (selectedItem?.id === id) setSelectedItem(prev => prev ? { ...prev, deleted_at: new Date().toISOString() } : prev);
  };

  const handleRestore = async (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const res = await fetch(`/api/messages/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });
      if (res.ok) {
        setGenerations(prev => prev.map(g => g.id === id ? { ...g, deleted_at: null } : g));
        if (selectedItem?.id === id) setSelectedItem(prev => prev ? { ...prev, deleted_at: null } : prev);
      }
    } catch (err) {
      console.error("Error restoring message:", err);
    }
  };

  const projectTagsRef = useRef(projectTags);
  projectTagsRef.current = projectTags;

  const handleToggleTag = async (genId: number, tagId: number) => {
    const gen = generations.find(g => g.id === genId) || collectionGenerations.find(g => g.id === genId);
    if (!gen) return;
    const hasTag = gen.tags.some(t => t.id === tagId);
    try {
      if (hasTag) {
        await fetch(`/api/messages/${genId}/tags`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tag_id: tagId }),
        });
      } else {
        await fetch(`/api/messages/${genId}/tags`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tag_id: tagId }),
        });
      }
      const tag = projectTagsRef.current.find(t => t.id === tagId);
      if (!tag) return;
      const updateTags = (g: Generation) => {
        if (g.id !== genId) return g;
        const newTags = hasTag ? g.tags.filter(t => t.id !== tagId) : [...g.tags, { id: tag.id, name: tag.name, color: tag.color }];
        return { ...g, tags: newTags };
      };
      setGenerations(prev => prev.map(updateTags));
      setCollectionGenerations(prev => prev.map(updateTags));
      setSelectedItem(prev => prev && prev.id === genId ? updateTags(prev) : prev);
    } catch (err) {
      console.error("Error toggling tag:", err);
    }
  };

  const handleCreateTag = async (name: string, color: string): Promise<{ id: number; name: string; color: string } | null> => {
    try {
      const res = await fetch(`/api/projects/${projectId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color }),
      });
      if (res.ok) {
        const tag = await res.json();
        setProjectTags(prev => [...prev, { id: tag.id, name: tag.name, color: tag.color }]);
        return { id: tag.id, name: tag.name, color: tag.color };
      }
    } catch (err) {
      console.error("Error creating tag:", err);
    }
    return null;
  };

  const handleApplyConfig = (gen: Generation) => {
    // Switch format
    setFormat(gen.type);
    // Restore model
    if (gen.model_id) {
      if (gen.type === "text") {
        const m = textModels.find(m => m.id === gen.model_id);
        if (m) setSelectedTextModelId(m.id);
      } else if (gen.type === "image") {
        const m = imageModels.find(m => m.id === gen.model_id);
        if (m) setSelectedImageModelId(m.id);
      } else {
        const m = videoModels.find(m => m.id === gen.model_id);
        if (m) setSelectedVideoModelId(m.id);
      }
    }
    // Restore settings
    if (gen.type === "image") {
      const updates: Record<string, string | number> = {};
      if (gen.image_aspect_ratio) updates.aspectRatio = gen.image_aspect_ratio;
      if (gen.image_size) updates.size = gen.image_size;
      if (Object.keys(updates).length > 0) onImageSettingsChange(updates);
    } else {
      const updates: Record<string, string | number | boolean> = {};
      if (gen.video_aspect_ratio) updates.aspectRatio = gen.video_aspect_ratio;
      if (gen.video_duration) updates.duration = gen.video_duration;
      if (gen.video_has_audio != null) updates.audioEnabled = gen.video_has_audio;
      if (Object.keys(updates).length > 0) onVideoSettingsChange(updates);
    }
  };

  const handleDownload = async (gen: Generation) => {
    const url = gen.image_url || gen.video_url;
    if (!url) return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const ext = gen.image_mime_type?.split("/")[1] || gen.video_mime_type?.split("/")[1] || (gen.type === "video" ? "mp4" : "png");
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${gen.type}_${gen.id}.${ext}`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, "_blank");
    }
  };

  const handleReusePrompt = async (gen: Generation, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!gen.content) return;

    // 1. Switch format
    setFormat(gen.type);

    // 2. Restore model selection
    if (gen.model_id) {
      if (gen.type === "text") {
        const matchedModel = textModels.find(m => m.id === gen.model_id);
        if (matchedModel) setSelectedTextModelId(matchedModel.id);
      } else if (gen.type === "image") {
        const matchedModel = imageModels.find(m => m.id === gen.model_id);
        if (matchedModel) setSelectedImageModelId(matchedModel.id);
      } else {
        const matchedModel = videoModels.find(m => m.id === gen.model_id);
        if (matchedModel) setSelectedVideoModelId(matchedModel.id);
      }
    }

    // 3. Restore settings
    if (gen.type === "image") {
      const updates: Record<string, string | number> = {};
      if (gen.image_aspect_ratio) updates.aspectRatio = gen.image_aspect_ratio;
      if (gen.image_size) updates.size = gen.image_size;
      if (Object.keys(updates).length > 0) onImageSettingsChange(updates);
    } else {
      const updates: Record<string, string | number | boolean> = {};
      if (gen.video_aspect_ratio) updates.aspectRatio = gen.video_aspect_ratio;
      if (gen.video_duration) updates.duration = gen.video_duration;
      if (gen.video_has_audio != null) updates.audioEnabled = gen.video_has_audio;
      if (Object.keys(updates).length > 0) onVideoSettingsChange(updates);
    }

    // 4. Restore reference images / assets
    // Clear existing first
    messageInputRef.current?.clearFiles();
    setVideoReferenceImages([]);
    setVideoFirstFrame(null);
    setVideoLastFrame(null);

    const refImages = gen.reference_images || [];
    const unavailableRefs: string[] = [];

    if (refImages.length > 0) {
      // Determine which model will be active after state updates
      const targetModel = gen.type === "video"
        ? (gen.model_id ? videoModels.find(m => m.id === gen.model_id) : null) || activeVideoModel
        : (gen.model_id ? imageModels.find(m => m.id === gen.model_id) : null) || activeImageModel;
      const targetBackend = gen.type === "video" ? getVideoBackend(targetModel) : null;
      const targetIsKlingOmni = targetBackend === "kling";

      // Fetch reference images and convert to AttachedFile
      const loadedFiles: AttachedFile[] = [];
      for (const ref of refImages) {
        try {
          const res = await fetch(ref.url);
          if (!res.ok) throw new Error("not found");
          const blob = await res.blob();
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
          });
          const isVideo = blob.type.startsWith("video/");
          loadedFiles.push({
            dataUrl: base64,
            mimeType: blob.type || ref.mime_type || "image/png",
            name: `ref_${loadedFiles.length + 1}.${blob.type.split("/")[1] || "png"}`,
            type: isVideo ? "video" : "image",
            size: blob.size,
          });
        } catch {
          unavailableRefs.push(ref.url);
        }
      }

      if (loadedFiles.length > 0) {
        if (gen.type === "image" || targetIsKlingOmni) {
          // Image mode or Kling Omni: inject as files (Kling will get asset labels)
          requestAnimationFrame(() => messageInputRef.current?.addFiles(loadedFiles));
        } else if (gen.type === "video") {
          // VEO/other: set as video reference images
          const refs = loadedFiles
            .filter(f => f.type === "image")
            .slice(0, 3)
            .map(f => ({ image: f.dataUrl, type: "ASSET" as const }));
          if (refs.length > 0) {
            setVideoReferenceImages(refs);
            setVideoMode("ingredients");
          }
        }
      }
    }

    // 5. Restore prompt text (transform Kling <<<image_N>>> back to @assetN)
    let prompt = gen.content;
    const targetModel = gen.type === "video"
      ? (gen.model_id ? videoModels.find(m => m.id === gen.model_id) : null) || activeVideoModel
      : null;
    const targetIsKlingOmni = targetModel ? getVideoBackend(targetModel) === "kling" : false;

    if (targetIsKlingOmni) {
      // Transform <<<image_N>>> or <<<video_N>>> back to @assetN
      prompt = prompt.replace(/<<<(?:image|video)_(\d+)>>>/g, (_, num) => `@asset${num}`);
    }
    // Gemini Omni: des-transformar los marcadores a su forma arrobable.
    // Los marcadores de la API son 0-based; el arrobado @refN es 1-based.
    if (targetModel && getVideoBackend(targetModel) === "omni") {
      prompt = prompt.replace(/<IMAGE_REF_(\d+)>/g, (_, num) => `@ref${Number(num) + 1}`);
    }

    setInternalPrompt(prompt);
    requestAnimationFrame(() => messageInputRef.current?.focus());

    // 6. Show toast for unavailable references
    if (unavailableRefs.length > 0) {
      setReuseWarning(`${unavailableRefs.length} referencia(s) no disponible(s) (eliminadas o inaccesibles)`);
      setTimeout(() => setReuseWarning(null), 5000);
    }
  };

  const handleReuseError = async (item: typeof errorItems[number]) => {
    // 1. Switch format
    setFormat(item.type);

    // 2. Restore model selection
    if (item.model_id) {
      if (item.type === "image") {
        const matchedModel = imageModels.find(m => m.id === item.model_id);
        if (matchedModel) setSelectedImageModelId(matchedModel.id);
      } else {
        const matchedModel = videoModels.find(m => m.id === item.model_id);
        if (matchedModel) setSelectedVideoModelId(matchedModel.id);
      }
    }

    // 3. Restore settings
    if (item.type === "image") {
      const updates: Record<string, string | number> = {};
      if (item.image_aspect_ratio) updates.aspectRatio = item.image_aspect_ratio;
      if (item.image_size) updates.size = item.image_size;
      if (Object.keys(updates).length > 0) onImageSettingsChange(updates);
    } else {
      const updates: Record<string, string | number | boolean> = {};
      if (item.video_aspect_ratio) updates.aspectRatio = item.video_aspect_ratio;
      if (item.video_duration) updates.duration = item.video_duration;
      if (item.video_has_audio != null) updates.audioEnabled = item.video_has_audio;
      if (Object.keys(updates).length > 0) onVideoSettingsChange(updates);
    }

    // 4. Restore reference images from preceding user message
    messageInputRef.current?.clearFiles();
    setVideoReferenceImages([]);
    setVideoFirstFrame(null);
    setVideoLastFrame(null);

    const refImages = item.reference_images || [];
    const unavailableRefs: string[] = [];

    if (refImages.length > 0) {
      const targetModel = item.type === "video"
        ? (item.model_id ? videoModels.find(m => m.id === item.model_id) : null) || activeVideoModel
        : (item.model_id ? imageModels.find(m => m.id === item.model_id) : null) || activeImageModel;
      const targetBackend = item.type === "video" ? getVideoBackend(targetModel) : null;
      const targetIsKlingOmni = targetBackend === "kling";

      const loadedFiles: AttachedFile[] = [];
      for (const ref of refImages) {
        try {
          const res = await fetch(ref.url);
          if (!res.ok) throw new Error("not found");
          const blob = await res.blob();
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
          });
          const isVideo = blob.type.startsWith("video/");
          loadedFiles.push({
            dataUrl: base64,
            mimeType: blob.type || ref.mime_type || "image/png",
            name: `ref_${loadedFiles.length + 1}.${blob.type.split("/")[1] || "png"}`,
            type: isVideo ? "video" : "image",
            size: blob.size,
          });
        } catch {
          unavailableRefs.push(ref.url);
        }
      }

      if (loadedFiles.length > 0) {
        if (item.type === "image" || targetIsKlingOmni) {
          requestAnimationFrame(() => messageInputRef.current?.addFiles(loadedFiles));
        } else if (item.type === "video") {
          const refs = loadedFiles
            .filter(f => f.type === "image")
            .slice(0, 3)
            .map(f => ({ image: f.dataUrl, type: "ASSET" as const }));
          if (refs.length > 0) {
            setVideoReferenceImages(refs);
            setVideoMode("ingredients");
          }
        }
      }
    }

    // 5. Restore prompt
    if (item.prompt) {
      let prompt = item.prompt;
      const targetModel = item.type === "video"
        ? (item.model_id ? videoModels.find(m => m.id === item.model_id) : null) || activeVideoModel
        : null;
      const targetIsKlingOmni = targetModel ? getVideoBackend(targetModel) === "kling" : false;
      if (targetIsKlingOmni) {
        prompt = prompt.replace(/<<<(?:image|video)_(\d+)>>>/g, (_, num) => `@asset${num}`);
      }
      setInternalPrompt(prompt);
      requestAnimationFrame(() => messageInputRef.current?.focus());
    }

    // 6. Show toast for unavailable references
    if (unavailableRefs.length > 0) {
      setReuseWarning(`${unavailableRefs.length} referencia(s) no disponible(s) (eliminadas o inaccesibles)`);
      setTimeout(() => setReuseWarning(null), 5000);
    }
  };

  const openGeneration = (index: number, gen: Generation) => {
    setSettingsOpen(false);
    if (gen.type === "text") {
      setSelectedTextItem(gen);
      setTextModalMessages([]);
      setTextModalStreamContent("");
      setSelectedTextItemImages([]);
      // Load follow-up thread from DB (messages after this model message)
      fetch(`/api/conversations/${conversationId}/messages`)
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (!data) return;
          const allMsgs = Array.isArray(data) ? data : data.messages || [];
          // Find the original user message (preceding the root model message) to get its images
          const originalUserMsg = allMsgs
            .filter((m: Record<string, unknown>) => m.role === "user" && (m.id as number) < gen.id)
            .sort((a: Record<string, unknown>, b: Record<string, unknown>) => (b.id as number) - (a.id as number))[0];
          if (originalUserMsg) {
            const origImages = (originalUserMsg.images as string[]) || [];
            if (origImages.length > 0) setSelectedTextItemImages(origImages);
          }
          // Find messages after the root model message
          const afterRoot = allMsgs.filter((m: Record<string, unknown>) => (m.id as number) > gen.id);
          const followUps: Array<{ role: "user" | "model"; content: string; thought?: string; user_name?: string | null; user_image?: string | null; created_at?: string; attachedImages?: string[] }> = [];
          for (const msg of afterRoot) {
            const isTextMsg = msg.role === "user" || (msg.role === "model" && msg.content_type === "text" && !msg.image_url && !msg.video_url);
            if (!isTextMsg) break;
            if (!msg.content) continue;
            const msgImages = (msg.images as string[]) || [];
            followUps.push({
              role: msg.role as "user" | "model",
              content: msg.content as string,
              thought: (msg.thought as string) || undefined,
              user_name: (msg.user_name as string) || null,
              user_image: (msg.user_image as string) || null,
              created_at: (msg.created_at as string) || undefined,
              ...(msg.role === "user" && msgImages.length > 0 ? { attachedImages: msgImages } : {}),
            });
          }
          if (followUps.length > 0) setTextModalMessages(followUps);
        })
        .catch(() => {});
      return;
    }
    setSelectedItem(gen);
    setSelectedIndex(index);
  };

  const handleCloseModal = () => {
    setSelectedItem(null);
    setSelectedIndex(null);
    setShowTopaz(false);
    setShowTopazVideo(false);
  };

  // Navigable list: collection items when inside a collection, otherwise paginated generations
  const navigableList = activeCollectionId ? collectionGenerations : paginatedGenerations;

  const goToPrev = () => {
    if (selectedIndex !== null && selectedIndex > 0) {
      const newIdx = selectedIndex - 1;
      setSelectedItem(navigableList[newIdx]);
      setSelectedIndex(newIdx);
    }
  };

  const goToNext = () => {
    if (selectedIndex !== null && selectedIndex < navigableList.length - 1) {
      const newIdx = selectedIndex + 1;
      setSelectedItem(navigableList[newIdx]);
      setSelectedIndex(newIdx);
    }
  };

  // Register navigation layer when modal opens so Escape closes modal, not conversation
  const modalLayerRegistered = useRef(false);
  useEffect(() => {
    if (selectedItem && !modalLayerRegistered.current) {
      navigation.registerLayer(() => {
        setSelectedItem(null);
        setSelectedIndex(null);
        setShowTopaz(false);
        setShowTopazVideo(false);
      });
      modalLayerRegistered.current = true;
    }
    if (!selectedItem) {
      modalLayerRegistered.current = false;
    }
  }, [selectedItem]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close settings dropdown on any focus loss (window blur, visibility change)
  useEffect(() => {
    if (!settingsOpen) return;
    const close = () => setSettingsOpen(false);
    window.addEventListener("blur", close);
    document.addEventListener("visibilitychange", close);
    return () => {
      window.removeEventListener("blur", close);
      document.removeEventListener("visibilitychange", close);
    };
  }, [settingsOpen]);

  // Escape handler: close settings dropdown, or absorb Escape to prevent conversation close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // If modal is open, navigation layer handles it — let it through
      if (selectedItem) return;
      // If settings dropdown is open, close it
      if (settingsOpen) {
        e.preventDefault();
        e.stopPropagation();
        setSettingsOpen(false);
        return;
      }
      // In full mode, absorb Escape so it doesn't close the conversation
      e.preventDefault();
      e.stopPropagation();
    };
    // Use capture phase to intercept before navigation context
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [selectedItem, settingsOpen]);

  // Arrow key navigation for modal
  useEffect(() => {
    if (!selectedItem) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") goToPrev();
      if (e.key === "ArrowRight") goToNext();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedItem, selectedIndex, navigableList.length]);

  // ---- Drag-and-drop handlers ----
  // Determine what drop zones to show based on current format/mode
  // Show frame zones only when user has explicitly selected keyframes mode
  const showFrameDropZones = isDragging && format === "video" && videoMode === "keyframes";
  // Show reference zone in all other cases (image mode, video text/ingredients mode)
  const showReferenceDropZone = isDragging && !showFrameDropZones;

  // Can accept reference/asset drops? Check model support and dragged media type
  const canAcceptReferences = (() => {
    if (format === "image") {
      // Image mode only accepts images as references
      if (draggedMediaType === "video") return false;
      return !!activeImageModel;
    }
    // Kling Omni uses inline assets (images + videos via @mentions)
    if (isKlingOmni) return true;
    // VEO supports reference images only (not videos)
    if (draggedMediaType === "video") return false;
    return hasIngredients;
  })();

  // Reason why references can't be accepted (for UI message)
  const referenceDisabledReason = (() => {
    if (canAcceptReferences) return null;
    if (format === "image" && draggedMediaType === "video") {
      return "No se pueden usar videos como referencia en modo imagen";
    }
    if (format === "video") {
      if (draggedMediaType === "video" && !isKlingOmni) {
        return `${currentModel?.display_name || "Este modelo"} no soporta videos como referencia`;
      }
      return `${currentModel?.display_name || "Este modelo"} no soporta referencias`;
    }
    return `${currentModel?.display_name || "Este modelo"} no soporta referencias`;
  })();

  const handleWorkspaceDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current++;
    if (dragCounter.current === 1) {
      setIsDragging(true);
      // Close settings dropdown so it doesn't block drop zones
      if (settingsOpen) setSettingsOpen(false);
    }
  };

  const handleWorkspaceDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current--;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
      setDragOverTarget(null);
    }
  };

  const handleWorkspaceDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleWorkspaceDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setIsDragging(false);
    setDragOverTarget(null);
  };

  const handleFrameDrop = async (target: "first" | "last", e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    setDragOverTarget(null);
    const media = await extractDragMedia(e);
    if (!media || media.mediaType !== "image") return;

    // Upload external files to grid
    if (media.isExternal) {
      handleExternalFileAdded({
        dataUrl: media.base64,
        mimeType: media.mimeType,
        name: `frame_${Date.now()}.${media.mimeType.split("/")[1] || "png"}`,
        type: "image",
        size: media.base64.length,
      });
    }

    if (target === "first") setVideoFirstFrame(media.base64);
    else setVideoLastFrame(media.base64);
  };

  const extractDragMedia = async (e: React.DragEvent): Promise<{ base64: string; mediaType: "image" | "video"; mimeType: string; isExternal: boolean; sourceUrl?: string } | null> => {
    // Check for nanano image data (from grid items — already in grid)
    const nanonoData = e.dataTransfer.getData("application/x-nanano-image");
    if (nanonoData) {
      try {
        const parsed = JSON.parse(nanonoData);
        const res = await fetch(parsed.url);
        const blob = await res.blob();
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(blob);
        });
        return { base64, mediaType: parsed.mediaType || "image", mimeType: blob.type || "image/png", isExternal: false, sourceUrl: parsed.url };
      } catch { return null; }
    }
    // Check for files (from desktop/external — needs upload to grid)
    const file = e.dataTransfer.files[0];
    if (file && (file.type.startsWith("image/") || file.type.startsWith("video/"))) {
      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });
      return { base64, mediaType: file.type.startsWith("video/") ? "video" : "image", mimeType: file.type, isExternal: true };
    }
    return null;
  };

  const handleReferenceDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    setDragOverTarget(null);
    const media = await extractDragMedia(e);
    if (!media) return;

    // Upload external files to grid
    if (media.isExternal) {
      const file: AttachedFile = {
        dataUrl: media.base64,
        mimeType: media.mimeType,
        name: `${media.mediaType}_${Date.now()}.${media.mimeType.split("/")[1] || "bin"}`,
        type: media.mediaType,
        size: media.base64.length,
      };
      handleExternalFileAdded(file);
    }

    if (format === "video" && isKlingOmni) {
      // Kling Omni: add as inline asset via MessageInput (supports images + videos)
      const file: AttachedFile = {
        dataUrl: media.base64,
        mimeType: media.mimeType,
        name: `${media.mediaType}_${Date.now()}.${media.mimeType.split("/")[1] || "bin"}`,
        type: media.mediaType,
        size: media.base64.length,
        sourceUrl: media.sourceUrl,
      };
      messageInputRef.current?.addFiles([file]);
    } else if (format === "video") {
      // VEO/Omni/other: only accept images as references
      if (media.mediaType !== "image") return;
      if (videoReferenceImages.length < maxVideoReferences) {
        setVideoReferenceImages(prev => [...prev, { image: media.base64, type: "ASSET", sourceUrl: media.sourceUrl }]);
        if (videoMode !== "ingredients") setVideoMode("ingredients");
      }
    } else {
      // Image mode: inject as attached file into MessageInput
      if (media.mediaType !== "image") return;
      const file: AttachedFile = {
        dataUrl: media.base64,
        mimeType: media.mimeType,
        name: `reference_${Date.now()}.${media.mimeType.split("/")[1] || "png"}`,
        type: "image",
        size: media.base64.length,
        sourceUrl: media.sourceUrl,
      };
      messageInputRef.current?.addFiles([file]);
    }
  };

  // ---- Summary label for compact badge ----
  const settingsSummary = (() => {
    const parts: string[] = [];
    if (format === "text") {
      if (currentModel) parts.push(currentModel.display_name);
      if (supportsTextThinking && textThinkingLevel !== "none") parts.push(`🧠 ${textThinkingLevel}`);
    } else if (format === "image") {
      parts.push(imageAspectRatio);
      parts.push(imageSize);
      if (currentModel) parts.push(currentModel.display_name);
    } else {
      parts.push(`${videoDuration}s`);
      parts.push(videoAspectRatio);
      parts.push(videoResolution);
      if (currentModel) parts.push(currentModel.display_name);
    }
    if (format !== "text" && numVariations > 1) parts.push(`x${numVariations}`);
    return parts.join(" · ");
  })();

  // ---- Render ----
  return (
    <div
      className="flex-1 flex flex-col overflow-hidden relative"
      onDragEnter={handleWorkspaceDragEnter}
      onDragLeave={handleWorkspaceDragLeave}
      onDragOver={handleWorkspaceDragOver}
      onDrop={handleWorkspaceDrop}
    >
      {/* Main area: filter bar + grid (full height, prompt floats on top) */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left filter bar */}
        <div className={cn("w-10 flex flex-col items-center gap-1 py-2 border-r border-border/30 bg-card/30 shrink-0", viewSettingsOpen ? "z-[30]" : "z-10")}>
          <button
            onClick={onToggleLeftSidebar}
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors mb-1"
            title={leftSidebarOpen ? "Ocultar panel" : "Mostrar panel"}
          >
            {leftSidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>
          <div className="w-5 border-b border-border/50 my-1" />
          <FilterButton active={filter === "all"} onClick={() => setFilter("all")} icon={<LayoutGrid className="h-4 w-4" />} title={`Todos (${activeGenerations.length})`} />
          {hasImages && <FilterButton active={filter === "images"} onClick={() => setFilter("images")} icon={<ImageIcon className="h-4 w-4" />} title={`Imágenes (${imageCount})`} />}
          {hasVideos && <FilterButton active={filter === "videos"} onClick={() => setFilter("videos")} icon={<Video className="h-4 w-4" />} title={`Videos (${videoCount})`} />}
          {hasTexts && <FilterButton active={filter === "texts"} onClick={() => setFilter("texts")} icon={<MessageSquare className="h-4 w-4" />} title={`Textos (${textCount})`} />}
          {hasFavorites && <FilterButton active={filter === "favorites"} onClick={() => setFilter("favorites")} icon={<Star className="h-4 w-4" />} title={`Favoritos (${favoriteCount})`} />}
          <FilterButton active={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (!searchOpen) requestAnimationFrame(() => searchInputRef.current?.focus()); else setSearchQuery(""); }} icon={<Search className="h-4 w-4" />} title="Buscar" />
          <div className="relative">
            <FilterButton active={shareOpen} onClick={async () => {
              if (!shareOpen) {
                try {
                  const res = await fetch(`/api/conversations/${conversationId}/share`);
                  if (res.ok) setShareState(await res.json());
                } catch {}
              }
              setShareOpen(!shareOpen);
            }} icon={<Share2 className="h-4 w-4" />} title="Compartir" />
            {shareOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShareOpen(false)} />
                <div className="absolute left-full top-0 ml-1 z-50 w-64 bg-card border border-border/50 rounded-lg shadow-xl p-3 space-y-3">
                  <p className="text-xs font-medium">Compartir Estudio</p>
                  {shareState?.is_shared ? (
                    <>
                      <div className="flex items-center gap-1.5">
                        <input
                          readOnly
                          value={shareState.share_url || ""}
                          className="flex-1 bg-muted rounded px-2 py-1.5 text-[11px] text-foreground outline-none truncate"
                          onClick={(e) => (e.target as HTMLInputElement).select()}
                        />
                        <button
                          onClick={() => {
                            if (shareState.share_url) {
                              navigator.clipboard.writeText(shareState.share_url);
                              setShareCopied(true);
                              setTimeout(() => setShareCopied(false), 2000);
                            }
                          }}
                          className="shrink-0 p-1.5 rounded hover:bg-muted transition-colors"
                          title="Copiar link"
                        >
                          {shareCopied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5 text-muted-foreground" />}
                        </button>
                        <a
                          href={shareState.share_url || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 p-1.5 rounded hover:bg-muted transition-colors"
                          title="Abrir en nueva pestaña"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                        </a>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-muted-foreground">{shareState.visit_count} visita{shareState.visit_count !== 1 ? "s" : ""}</span>
                        <button
                          onClick={async () => {
                            await fetch(`/api/conversations/${conversationId}/share`, { method: "DELETE" });
                            setShareState({ is_shared: false, share_url: null, visit_count: 0 });
                          }}
                          className="text-[11px] text-red-400 hover:text-red-300 transition-colors"
                        >
                          Dejar de compartir
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-[11px] text-muted-foreground">Genera un link público para que otros vean este estudio en tiempo real.</p>
                      <button
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/conversations/${conversationId}/share`, { method: "POST" });
                            if (res.ok) {
                              const data = await res.json();
                              setShareState({ is_shared: true, share_url: data.share_url, visit_count: 0 });
                            }
                          } catch {}
                        }}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                      >
                        <Link className="h-3.5 w-3.5" />
                        Crear link público
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
          {hasDeleted && (
            <>
              <div className="w-5 border-b border-border/50 my-1" />
              <FilterButton active={filter === "deleted"} onClick={() => setFilter("deleted")} icon={<Trash2 className="h-4 w-4" />} title={`Eliminados (${deletedGenerations.length})`} />
            </>
          )}
          {/* Create collection + Visual settings */}
          <div className="mt-auto flex flex-col items-center gap-1">
            {!activeCollectionId && (
              <FilterButton active={false} onClick={handleCreateCollection} icon={<FolderPlus className="h-4 w-4" />} title="Nueva colección" />
            )}
          </div>
          <div className="relative">
            <FilterButton active={viewSettingsOpen} onClick={() => setViewSettingsOpen(!viewSettingsOpen)} icon={<SlidersHorizontal className="h-4 w-4" />} title="Vista" />
            {viewSettingsOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setViewSettingsOpen(false)} />
                <div className="absolute left-full bottom-0 ml-1 z-50 w-40 bg-card border border-border/50 rounded-lg shadow-xl p-2.5 space-y-2.5">
                  {/* Grid size */}
                  <div>
                    <p className="text-[10px] text-muted-foreground font-medium mb-1.5">Tamaño</p>
                    <div className="flex gap-1">
                      {(["S", "M", "L"] as const).map(size => (
                        <button
                          key={size}
                          onClick={() => setGridSize(size)}
                          className={cn(
                            "flex-1 py-1 rounded text-xs font-medium transition-colors",
                            gridSize === size
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Show labels */}
                  <div>
                    <button
                      onClick={() => setShowLabels(!showLabels)}
                      className="flex items-center gap-2 w-full text-xs text-left"
                    >
                      {showLabels ? <Eye className="h-3.5 w-3.5 text-primary" /> : <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />}
                      <span className={showLabels ? "text-foreground" : "text-muted-foreground"}>Mostrar prompts</span>
                    </button>
                  </div>
                  {/* Hover audio */}
                  <div>
                    <button
                      onClick={() => setHoverAudio(!hoverAudio)}
                      className="flex items-center gap-2 w-full text-xs text-left"
                    >
                      {hoverAudio ? <Volume2 className="h-3.5 w-3.5 text-primary" /> : <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />}
                      <span className={hoverAudio ? "text-foreground" : "text-muted-foreground"}>Audio en hover</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Media grid */}
        <div ref={gridRef} className="flex-1 min-w-0 overflow-y-auto p-4 pb-48 max-md:p-3 max-md:pb-64">
          {/* Search bar */}
          {searchOpen && (
            <div className="flex items-center gap-2 mb-3">
              <div className="flex-1 flex items-center gap-2 bg-card border border-border/50 rounded-lg px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por prompt..."
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/50"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery("")} className="text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button onClick={() => { setSearchOpen(false); setSearchQuery(""); }} className="text-xs text-muted-foreground hover:text-foreground">
                Cerrar
              </button>
            </div>
          )}
          {/* Tag filter bar */}
          {usedTags.length > 0 && (
            <div className="flex items-center gap-1.5 mb-3 flex-wrap">
              {activeTagId && (
                <button onClick={() => setActiveTagId(null)} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-muted text-muted-foreground hover:text-foreground transition-colors">
                  <X className="h-2.5 w-2.5" /> Todos
                </button>
              )}
              {usedTags.map(tag => (
                <button
                  key={tag.id}
                  onClick={() => setActiveTagId(activeTagId === tag.id ? null : tag.id)}
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[11px] font-medium transition-all",
                    activeTagId === tag.id
                      ? "text-white ring-2 ring-offset-1 ring-offset-background"
                      : "text-white/80 opacity-70 hover:opacity-100"
                  )}
                  style={{ backgroundColor: tag.color, ...(activeTagId === tag.id ? { ringColor: tag.color } : {}) }}
                >
                  {tag.name}
                </button>
              ))}
            </div>
          )}
          {/* Collection detail header */}
          {activeCollectionId && (
            <div className="flex items-center gap-2 mb-4">
              <button onClick={() => setActiveCollectionId(null)} className="p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <p className="text-[10px] text-muted-foreground leading-none mb-0.5"><span className="font-bold">Colección</span> · {collectionGenerations.length} {collectionGenerations.length === 1 ? "item" : "items"}</p>
                <CollectionNameEditor
                  name={collections.find(c => c.id === activeCollectionId)?.name || ""}
                  onRename={(name) => handleRenameCollection(activeCollectionId, name)}
                />
              </div>
              {collectionGenerations.length > 0 && (
                <button
                  onClick={async () => {
                    for (const gen of collectionGenerations) {
                      const url = gen.image_url || gen.video_url;
                      if (!url) continue;
                      try {
                        const res = await fetch(url);
                        const blob = await res.blob();
                        const ext = gen.image_mime_type?.split("/")[1] || gen.video_mime_type?.split("/")[1] || (gen.type === "video" ? "mp4" : "png");
                        const blobUrl = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = blobUrl;
                        a.download = `${gen.type}_${gen.id}.${ext}`;
                        a.click();
                        URL.revokeObjectURL(blobUrl);
                      } catch { /* skip */ }
                    }
                  }}
                  className="ml-auto p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                  title="Descargar todo"
                >
                  <Download className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : activeCollectionId ? (
            /* Collection detail view */
            (() => {
              const filteredColGens = activeTagId
                ? collectionGenerations.filter(g => g.tags.some(t => t.id === activeTagId))
                : collectionGenerations;
              return filteredColGens.length === 0 ? (
              <div className="flex items-center justify-center h-64 text-muted-foreground">
                <div className="text-center">
                  <Folder className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">Arrastra items aquí para agregarlos</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3 content-start">
                {filteredColGens.map((gen, index) => (
                  <div key={gen.id} className="relative max-w-full group/col">
                    <GridItem key={`${gen.type}-${gen.id}`} gen={gen} index={index} rowHeight={rowHeight} showLabels={showLabels} hoverAudio={hoverAudio} onOpen={openGeneration} onFavorite={handleToggleFavorite} onDelete={handleDelete} onRestore={handleRestore} onDownload={handleDownload} onReuse={handleReusePrompt} onDragStarted={setDraggedMediaType} onDragEnded={() => setDraggedMediaType(null)} />
                    {/* Remove from collection button */}
                    <button
                      onClick={(e) => { e.stopPropagation(); handleRemoveFromCollection(activeCollectionId, gen.id); }}
                      className="absolute top-8 left-2 p-1 rounded-md bg-black/70 hover:bg-red-600 transition-colors opacity-0 group-hover/col:opacity-100 [@media(hover:none)]:opacity-100 z-[3]"
                      title="Quitar de colección"
                    >
                      <X className="h-3.5 w-3.5 text-white/80" />
                    </button>
                  </div>
                ))}
              </div>
            );
            })()
          ) : filteredGenerations.length === 0 && collections.length === 0 && inProgressItems.length === 0 && errorItems.length === 0 && uploadingItems.length === 0 && textStreamingItems.size === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <div className="text-center">
                <LayoutGrid className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">
                  {generations.length === 0 ? "Escribe un prompt para empezar a generar" : "No hay resultados para este filtro"}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3 content-start">
              {/* Upload placeholders */}
              {uploadingItems.map(item => (
                <div key={item.tempId} className="group relative rounded-lg overflow-hidden bg-card border border-blue-500/30 animate-pulse" style={{ height: rowHeight, width: rowHeight, maxWidth: "100%" }}>
                  <div className="flex flex-col items-center justify-center h-full gap-2 p-3">
                    <Upload className="h-6 w-6 animate-bounce text-blue-500" />
                    <p className="text-xs text-center text-muted-foreground line-clamp-2">Subiendo {item.name}...</p>
                  </div>
                </div>
              ))}
              {/* In-progress placeholders */}
              {inProgressItems.map(item => (
                <div key={`progress-${item.id}`} className="group relative rounded-lg overflow-hidden bg-card border border-primary/30 animate-pulse" style={{ width: Math.round(rowHeight * item.ratio), maxWidth: "100%", aspectRatio: item.ratio }}>
                  <div className="flex flex-col items-center justify-center h-full gap-2 p-3">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    {item.userImage && (
                      <img src={item.userImage} alt="" className="w-5 h-5 rounded-full" />
                    )}
                    <p className="text-xs text-center text-muted-foreground line-clamp-2">{item.status}</p>
                    {item.progress != null && item.progress > 0 && (
                      <div className="w-full max-w-[80%] h-1 bg-muted rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${item.progress}%` }} />
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {/* Text streaming placeholders */}
              {Array.from(textStreamingItems.entries()).map(([tempId, item]) => (
                <div key={`text-stream-${tempId}`} className="group relative rounded-lg overflow-hidden bg-gradient-to-br from-blue-500/10 to-purple-500/10 dark:from-blue-500/5 dark:to-purple-500/5 border border-blue-500/30" style={{ height: rowHeight, width: rowHeight, maxWidth: "100%" }}>
                  <div className="flex flex-col h-full p-3 overflow-hidden">
                    <div className="flex items-center gap-1.5 mb-2 shrink-0">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                      <span className="text-[10px] text-blue-500 font-medium">Generando texto...</span>
                    </div>
                    <div className="flex-1 overflow-hidden">
                      <p className="text-[11px] text-foreground/80 leading-relaxed line-clamp-[10]">{item.textContent || "..."}</p>
                    </div>
                  </div>
                </div>
              ))}
              {/* Error items */}
              {errorItems.map(item => (
                <div key={`error-${item.id}`} className="group relative rounded-lg overflow-hidden bg-destructive/10 border border-destructive/30" style={{ height: rowHeight, width: rowHeight, maxWidth: "100%" }}>
                  <div className="flex flex-col items-center justify-center h-full gap-2 p-3">
                    <AlertTriangle className="h-6 w-6 text-destructive" />
                    <p className="text-xs text-center text-destructive line-clamp-3">{item.message}</p>
                  </div>
                  {/* Full error + actions on hover */}
                  <div className="absolute inset-0 bg-destructive/10 backdrop-blur-sm rounded-lg p-3 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity overflow-y-auto flex flex-col items-center justify-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
                    <p className="text-[11px] text-center text-destructive leading-relaxed">{item.message}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      {item.prompt && (
                        <button
                          onClick={() => handleReuseError(item)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-primary/20 hover:bg-primary/30 text-primary text-[11px] transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reutilizar
                        </button>
                      )}
                      <button
                        onClick={() => onArchiveMessage(item.id)}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-destructive/20 hover:bg-destructive/30 text-destructive text-[11px] transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                        Descartar
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {/* Generated items + collections interleaved by date */}
              {(() => {
                // Only show collections in "all" filter on main grid, filtered by search
                const showCollections = filter === "all";
                const visibleCollections = showCollections
                  ? collections.filter(c => {
                      if (!searchLower) return true;
                      const nameScore = searchScore(c.name);
                      const contentScore = searchScore(c.search_text);
                      return Math.max(nameScore, contentScore) >= 0;
                    })
                  : [];
                type GridEntry = { kind: "generation"; data: Generation; index: number; score: number } | { kind: "collection"; data: Collection; score: number };
                const entries: GridEntry[] = [
                  ...paginatedGenerations.map((data, index) => ({ kind: "generation" as const, data, index, score: searchScore(data.content) })),
                  ...visibleCollections.map(data => ({ kind: "collection" as const, data, score: Math.max(searchScore(data.name), searchScore(data.search_text)) })),
                ];
                // When searching, sort by relevance (score desc) then date; otherwise just by date
                if (searchLower) {
                  entries.sort((a, b) => b.score - a.score || new Date(b.data.created_at).getTime() - new Date(a.data.created_at).getTime());
                } else {
                  entries.sort((a, b) => new Date(b.data.created_at).getTime() - new Date(a.data.created_at).getTime());
                }
                return entries.map(entry => {
                  if (entry.kind === "collection") {
                    return <CollectionGridItem key={`col-${entry.data.id}`} collection={entry.data} rowHeight={rowHeight} isEditing={editingCollectionName === entry.data.id} onOpen={() => { setActiveCollectionId(entry.data.id); setFilter("all"); }} onDelete={() => handleDeleteCollection(entry.data.id)} onRename={(name) => handleRenameCollection(entry.data.id, name)} onStartEditing={() => setEditingCollectionName(entry.data.id)} onStopEditing={() => setEditingCollectionName(null)} dragOverCollectionId={dragOverCollectionId} onDragOver={() => setDragOverCollectionId(entry.data.id)} onDragLeave={() => setDragOverCollectionId(null)} onDrop={(genId) => { setDragOverCollectionId(null); handleDropOnCollection(entry.data.id, genId); }} />;
                  }
                  return <GridItem key={`${entry.data.type}-${entry.data.id}`} gen={entry.data} index={entry.index} rowHeight={rowHeight} showLabels={showLabels} hoverAudio={hoverAudio} onOpen={openGeneration} onFavorite={handleToggleFavorite} onDelete={handleDelete} onRestore={handleRestore} onDownload={handleDownload} onReuse={handleReusePrompt} onDragStarted={setDraggedMediaType} onDragEnded={() => setDraggedMediaType(null)} />;
                });
              })()}
            </div>
          )}

          {/* Pagination controls */}
          {!activeCollectionId && totalFilteredCount > 20 && (
            <div className="relative z-10 mx-auto mt-4 mb-20 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border/60 bg-card/80 backdrop-blur-sm px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground mr-1">Mostrar:</span>
                {[20, 50, 150, 200, 0].map(size => (
                  <button
                    key={size}
                    onClick={() => setPageSize(size)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${pageSize === size ? "bg-primary text-primary-foreground shadow-sm" : "hover:bg-muted text-muted-foreground"}`}
                  >
                    {size === 0 ? "Todas" : size}
                  </button>
                ))}
              </div>
              {pageSize > 0 && totalPages > 1 && (
                <div className="flex items-center gap-3 max-md:w-full max-md:justify-between max-md:gap-1 max-md:whitespace-nowrap">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(0, p - 1))}
                    disabled={currentPage === 0}
                    className="px-3 max-md:px-1 py-1.5 rounded-lg text-sm font-medium hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    ← Anterior
                  </button>
                  <div className="flex items-center gap-1.5 text-sm font-medium tabular-nums">
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={currentPage + 1}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (val >= 1 && val <= totalPages) setCurrentPage(val - 1);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                      className="w-12 text-center rounded-md border border-border bg-muted/50 px-1 py-1 text-sm tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <span className="text-muted-foreground">/ {totalPages}</span>
                    <span className="text-muted-foreground text-xs">({totalFilteredCount})</span>
                  </div>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages - 1, p + 1))}
                    disabled={currentPage >= totalPages - 1}
                    className="px-3 max-md:px-1 py-1.5 rounded-lg text-sm font-medium hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    Siguiente →
                  </button>
                </div>
              )}
              {pageSize > 0 && totalPages <= 1 && (
                <span className="text-sm text-muted-foreground">{totalFilteredCount} items</span>
              )}
            </div>
          )}
        </div>

        {/* Floating bottom prompt bar */}
        <div className="absolute bottom-0 left-10 right-0 z-20 pointer-events-none">
          {/* Warning toast for unavailable references */}
          {reuseWarning && (
            <div className="flex justify-center px-4 pb-1 pointer-events-auto">
              <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 rounded-lg px-3 py-1.5 text-xs backdrop-blur-sm">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{reuseWarning}</span>
                <button onClick={() => setReuseWarning(null)} className="ml-1 hover:text-foreground"><X className="h-3 w-3" /></button>
              </div>
            </div>
          )}
          {/* Upload error toast */}
          {uploadError && (
            <div className="flex justify-center px-4 pb-1 pointer-events-auto">
              <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 rounded-lg px-3 py-1.5 text-xs backdrop-blur-sm">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{uploadError}</span>
                <button onClick={() => setUploadError(null)} className="ml-1 hover:text-foreground"><X className="h-3 w-3" /></button>
              </div>
            </div>
          )}

          <div className="pointer-events-auto">
            <div className="max-w-4xl mx-auto px-4 py-3 max-md:px-2 max-md:py-2 relative">
          {/* Drop zones overlay (absolute, on top of prompt) — always rendered, visibility toggled via CSS to avoid DOM changes during drag */}
          <div className={cn(
            "absolute inset-0 z-10 px-4 py-3 flex items-stretch transition-opacity",
            (showFrameDropZones || showReferenceDropZone) ? "opacity-100" : "opacity-0 pointer-events-none"
          )}>
            {showFrameDropZones ? (
              <div className="flex gap-3 w-full">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOverTarget("first"); }}
                  onDragLeave={() => setDragOverTarget(null)}
                  onDrop={(e) => handleFrameDrop("first", e)}
                  className={cn(
                    "flex-1 rounded-lg border-2 border-dashed flex items-center justify-center gap-2 transition-colors",
                    dragOverTarget === "first"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/50 bg-background text-muted-foreground"
                  )}
                >
                  <Upload className="h-5 w-5" />
                  <span className="text-sm font-medium">Primer Frame</span>
                </div>
                {videoBackend !== "xai" && (
                  <div
                    onDragOver={(e) => { e.preventDefault(); setDragOverTarget("last"); }}
                    onDragLeave={() => setDragOverTarget(null)}
                    onDrop={(e) => handleFrameDrop("last", e)}
                    className={cn(
                      "flex-1 rounded-lg border-2 border-dashed flex items-center justify-center gap-2 transition-colors",
                      dragOverTarget === "last"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/50 bg-background text-muted-foreground"
                    )}
                  >
                    <Upload className="h-5 w-5" />
                    <span className="text-sm font-medium">Último Frame</span>
                  </div>
                )}
              </div>
            ) : (
              <div
                onDragOver={(e) => { e.preventDefault(); if (canAcceptReferences) setDragOverTarget("reference"); }}
                onDragLeave={() => setDragOverTarget(null)}
                onDrop={canAcceptReferences ? handleReferenceDrop : (e: React.DragEvent) => { e.preventDefault(); dragCounter.current = 0; setIsDragging(false); setDragOverTarget(null); }}
                className={cn(
                  "flex-1 rounded-lg border-2 border-dashed flex items-center justify-center gap-2 transition-colors",
                  !canAcceptReferences
                    ? "border-border/30 bg-background text-muted-foreground/40 opacity-60"
                    : dragOverTarget === "reference"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/50 bg-background text-muted-foreground"
                )}
              >
                <Upload className="h-5 w-5" />
                <span className="text-sm font-medium">
                  {!canAcceptReferences
                    ? (referenceDisabledReason || `${currentModel?.display_name || "Este modelo"} no soporta referencias`)
                    : isKlingOmni
                      ? "Agregar como asset"
                      : "Agregar como referencia"}
                </span>
                {canAcceptReferences && format === "video" && !isKlingOmni && videoReferenceImages.length >= 3 && (
                  <span className="text-xs text-destructive ml-1">(máximo alcanzado)</span>
                )}
                {canAcceptReferences && isKlingOmni && klingAssetList.length >= klingMaxAssets && (
                  <span className="text-xs text-destructive ml-1">(máximo alcanzado)</span>
                )}
              </div>
            )}
          </div>

          {/* Prompt input (always mounted) */}
          <div className="flex items-end gap-2">
            {/* Compact video frame thumbnails inline (left of prompt) */}
            {format === "video" && videoMode !== "none" && (
              <div className="shrink-0 flex flex-col gap-1 bg-card border border-border/50 rounded-lg p-1.5">
                {videoMode === "keyframes" && (
                  <>
                    <CompactFrameSlot
                      image={videoFirstFrame}
                      label="1st"
                      onSet={setVideoFirstFrame}
                      onClear={() => setVideoFirstFrame(null)}
                      disabled={isSending}
                      projectId={projectId}

                    />
                    {videoBackend !== "xai" && videoBackend !== "omni" && (
                      <CompactFrameSlot
                        image={videoLastFrame}
                        label="End"
                        onSet={setVideoLastFrame}
                        onClear={() => setVideoLastFrame(null)}
                        disabled={isSending}
                        projectId={projectId}

                      />
                    )}
                  </>
                )}
                {videoMode === "ingredients" && (
                  <>
                    {videoReferenceImages.map((ref, i) => (
                      <CompactFrameSlot
                        key={i}
                        image={ref.image}
                        // Omni / Seedance: el nombre @N es arrobable en el
                        // prompt como @refN (mismo sistema que el nodo de canvas).
                        label={hasRefMentions ? `@${i + 1}` : ref.type === "STYLE" ? "S" : "A"}
                        onSet={() => {}}
                        onClear={() => {
                          const next = [...videoReferenceImages];
                          next.splice(i, 1);
                          setVideoReferenceImages(next);
                        }}
                        disabled={isSending}
                        projectId={projectId}

                      />
                    ))}
                    {videoReferenceImages.length < maxVideoReferences && (
                      <CompactFrameSlot
                        image={null}
                        label="+"
                        onSet={(img) => setVideoReferenceImages([...videoReferenceImages, { image: img, type: "ASSET" }])}
                        onClear={() => {}}
                        disabled={isSending}
                        projectId={projectId}

                      />
                    )}
                  </>
                )}
              </div>
            )}

            {/* Prompt input */}
            <div className="flex-1 min-w-0">
              <MessageInput
                ref={messageInputRef}
                onSend={(content, files) => handleSend(content, files)}
                disabled={isSending}
                placeholder={format === "text"
                  ? "Escribe un prompt..."
                  : format === "video"
                    ? isKlingOmni
                      ? "Describe el video... usa @asset para referenciar"
                      : hasRefMentions && videoReferenceImages.length > 0
                        ? "Describe el video... usa @ref1, @ref2… para dirigir una referencia"
                        : "Describe el video..."
                    : "Describe la imagen..."}
                supportsFiles={format === "text" || format === "image" || isKlingAssetMode}
                initialValue={internalPrompt || reusePrompt || undefined}
                onInitialValueUsed={() => { setInternalPrompt(null); if (reusePrompt) onReusePromptUsed(); }}
                assetMode={isKlingAssetMode}
                maxFilesOverride={isKlingAssetMode ? klingMaxAssets : (format === "image" && supportsMultiImage) ? 14 : undefined}
                onAssetsChange={isKlingAssetMode ? setKlingAssetList : undefined}
                onExternalFileAdded={handleExternalFileAdded}
                header={
                  <div role="group" aria-label="Qué generar" className="flex gap-1">
                    {([["image", "Imagen"], ["video", "Video"], ["text", "Texto"]] as const).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={format === id}
                        onClick={() => setFormat(id)}
                        className={cn(
                          "h-10 cursor-pointer rounded-xl px-4 text-sm font-semibold transition-colors",
                          format === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                }
                guide={format === "text" ? undefined : {
                  kind: format,
                  projectId,
                  hasReferences: format === "video" && (!!videoFirstFrame || videoReferenceImages.length > 0),
                }}
                minimal
                extraActions={
                  // En teléfono, su propia fila entre el texto y los botones.
                  <div className="contents max-md:order-first max-md:flex max-md:basis-full max-md:gap-2">
                  <div className="shrink-0 relative">
                    <button
                      onClick={() => setSettingsOpen(!settingsOpen)}
                      className={cn(
                        "flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap h-10",
                        settingsOpen
                          ? "bg-primary/10 text-primary border-primary/30"
                          : "bg-card text-muted-foreground border-border/50 hover:text-foreground hover:border-border"
                      )}
                    >
                      {format === "text" ? <MessageSquare className="h-3.5 w-3.5" /> : format === "image" ? <ImageIcon className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                      {currentModel && <span>{currentModel.display_name}</span>}
                      {format === "text" && supportsTextThinking && textThinkingLevel !== "none" && (
                        <Brain className="h-3 w-3 text-purple-500" />
                      )}
                      {format !== "text" && (
                        <>
                          <span className="text-muted-foreground/70">·</span>
                          {format === "video" && <><span>{videoDuration}s</span><span className="text-muted-foreground/70">·</span></>}
                          {(() => {
                            const ar = format === "image" ? imageAspectRatio : videoAspectRatio;
                            return ar === "16:9" || ar === "4:3" ? <RectangleHorizontal className="h-3 w-3" />
                              : ar === "9:16" || ar === "3:4" ? <RectangleVertical className="h-3 w-3" />
                              : <Square className="h-3 w-3" />;
                          })()}
                          <span className="text-muted-foreground/70">·</span>
                          <span>{format === "image" ? imageSize : videoResolution}</span>
                          {numVariations > 1 && <><span className="text-muted-foreground/70">·</span><span>x{numVariations}</span></>}
                          {((format === "image" && imageNegativePrompt) || (format === "video" && videoNegativePrompt)) && (
                            <span className="text-amber-500" title={format === "image" ? imageNegativePrompt : videoNegativePrompt}>⊘</span>
                          )}
                        </>
                      )}
                      <ChevronUp className={cn("h-3 w-3 transition-transform ml-0.5", settingsOpen ? "" : "rotate-180")} />
                    </button>

                    {/* Dropdown panel - opens upward */}
                    {settingsOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setSettingsOpen(false)} />
                        <div className="absolute bottom-full right-0 max-md:left-0 max-md:right-auto mb-1 z-50 w-[260px] bg-card border border-border/50 rounded-lg shadow-xl p-3 space-y-3">
                        {/* Row 1: Format + Model */}
                        <div className="flex items-center gap-3 flex-wrap">
                          {(format === "text" ? textModels : format === "image" ? imageModels : videoModels).length > 1 && (
                            <select
                              value={(format === "text" ? activeTextModel?.id : format === "image" ? activeImageModel?.id : activeVideoModel?.id) || ""}
                              onChange={(e) => handleSelectModel(Number(e.target.value))}
                              className="w-full text-xs bg-muted border-none rounded-md px-2 py-1.5 text-foreground focus:ring-1 focus:ring-primary"
                            >
                              {(format === "text" ? textModels : format === "image" ? imageModels : videoModels).map(m => (
                                <option key={m.id} value={m.id}>{m.display_name}</option>
                              ))}
                            </select>
                          )}
                        </div>

                        {format === "text" ? (
                          <div className="space-y-2">
                            {supportsTextThinking && (
                              <div className="flex items-center gap-2">
                                <label className="text-xs text-muted-foreground">Razonamiento</label>
                                <ReasoningSelector
                                  value={textThinkingLevel}
                                  onChange={setTextThinkingLevel}
                                  showThoughts={textShowThoughts}
                                  onShowThoughtsChange={setTextShowThoughts}
                                />
                              </div>
                            )}
                            <p className="text-[10px] text-muted-foreground text-center">Generación de texto sin contexto de conversación</p>
                          </div>
                        ) : format === "image" ? (
                          <div className="flex items-center gap-4 flex-wrap">
                            <div className="flex items-center gap-2">
                              <div className="flex gap-0.5">
                                {(["16:9", "9:16", "1:1", "4:3", "3:4"] as ImagenAspectRatio[]).map(ar => (
                                  <button key={ar} onClick={() => onImageSettingsChange({ aspectRatio: ar })} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", imageAspectRatio === ar ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{ar}</button>
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="text-xs text-muted-foreground">Res.</label>
                              <div className="flex gap-0.5">
                                {supportedImageResolutions.map(r => (
                                  <button key={r} onClick={() => {
                                    if (r === "4K" && imageSize !== "4K") {
                                      if (!window.confirm("La generacion en 4K tarda en promedio 4 minutos. Deseas continuar?")) return;
                                    }
                                    onImageSettingsChange({ size: r });
                                  }} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", imageSize === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{r}</button>
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="text-xs text-muted-foreground">Cant.</label>
                              {isAdmin && <span className="text-[10px] text-muted-foreground/40 font-mono">{getDailyPin()}</span>}
                              <div className="flex gap-0.5">
                                {[1, 2, 3, 4].map(n => (
                                  <button key={n} onClick={() => {
                                    if (n >= 3 && format === "image" && !pinUnlocked) {
                                      setPinDialogFor(n); setPinInput(""); setPinError(false);
                                    } else {
                                      setNumVariations(n);
                                    }
                                  }} className={cn("w-6 py-1 rounded text-xs font-medium transition-colors text-center", numVariations === n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{n}</button>
                                ))}
                              </div>
                            </div>
                            {pinDialogFor !== null && format === "image" && (
                              <div className="flex items-center gap-1">
                                <input type="text" inputMode="numeric" maxLength={6} value={pinInput}
                                  onChange={(e) => { setPinInput(e.target.value.replace(/\D/g, "").slice(0, 6)); setPinError(false); }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      if (pinInput === getDailyPin()) { setPinUnlocked(true); sessionStorage.setItem("img_pin_unlocked", getDailyPin()); setNumVariations(pinDialogFor); setPinDialogFor(null); }
                                      else { setPinError(true); }
                                    } else if (e.key === "Escape") { setPinDialogFor(null); }
                                  }}
                                  placeholder="PIN"
                                  className={cn("w-20 px-1.5 py-1 text-xs rounded border bg-background outline-none", pinError ? "border-red-500" : "border-border")}
                                  autoFocus
                                />
                                <button onClick={() => {
                                  if (pinInput === getDailyPin()) { setPinUnlocked(true); sessionStorage.setItem("img_pin_unlocked", getDailyPin()); setNumVariations(pinDialogFor); setPinDialogFor(null); }
                                  else { setPinError(true); }
                                }} className="px-1.5 py-1 text-xs rounded bg-primary text-primary-foreground">OK</button>
                                <button onClick={() => setPinDialogFor(null)} className="text-xs text-muted-foreground hover:text-foreground">&times;</button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-4 flex-wrap">
                              {supportedDurations.length > 0 && (
                              <div className="flex items-center gap-2">

                                {supportedDurations.length > 12 ? (
                                  // Seedance 2.5: 4..30s → select en vez de 27 botones.
                                  <select
                                    value={videoDuration}
                                    onChange={(e) => onVideoSettingsChange({ duration: Number(e.target.value) })}
                                    className="h-7 rounded border border-input bg-background px-1.5 text-xs"
                                  >
                                    {supportedDurations.map(d => (
                                      <option key={d} value={d}>{d}s</option>
                                    ))}
                                  </select>
                                ) : (
                                <div className="flex gap-0.5">
                                  {supportedDurations.map(d => (
                                    <button key={d} onClick={() => onVideoSettingsChange({ duration: d })} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoDuration === d ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{d}s</button>
                                  ))}
                                </div>
                                )}
                              </div>
                              )}
                              <div className="flex items-center gap-2">
                                <div className="flex gap-0.5">
                                  {supportedVideoAR.map(ar => (
                                    <button key={ar} onClick={() => onVideoSettingsChange({ aspectRatio: ar })} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoAspectRatio === ar ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{ar}</button>
                                  ))}
                                </div>
                              </div>
                              {videoBackend === "omni" ? (
                                <span className="px-1.5 py-1 rounded bg-muted text-xs font-medium text-muted-foreground">720p · 24 fps · audio integrado</span>
                              ) : (
                              <div className="flex items-center gap-2">
                                <label className="text-xs text-muted-foreground">Res.</label>
                                <div className="flex gap-0.5">
                                  {supportedVideoResolutions.map(r => (
                                    <button key={r} onClick={() => onVideoSettingsChange({ resolution: r })} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoResolution === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{r}</button>
                                  ))}
                                </div>
                              </div>
                              )}
                            </div>
                            {videoBackend === "omni" && (
                              <p className="text-[10px] text-muted-foreground">
                                Gemini Omni decide la duración según tu prompt: si quieres un largo específico, pídelo ahí (p. ej. &quot;un clip de 10 segundos&quot;). Sin negative prompt ni seed (preview).
                              </p>
                            )}
                            <div className="flex items-center gap-4 flex-wrap">
                              {hasAudioToggle && (
                                <div className="flex items-center gap-2">
                                  <label className="text-xs text-muted-foreground">Audio</label>
                                  <button onClick={() => onVideoSettingsChange({ audioEnabled: !videoAudioEnabled })} className={cn("px-2 py-1 rounded text-xs font-medium transition-colors", videoAudioEnabled ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>
                                    {videoAudioEnabled ? "Si" : "No"}
                                  </button>
                                </div>
                              )}
                              {maxVideoVariations > 1 && (
                                <div className="flex items-center gap-2">
                                  <label className="text-xs text-muted-foreground">Cant.</label>
                                  <div className="flex gap-0.5">
                                    {Array.from({ length: maxVideoVariations }, (_, i) => i + 1).map(n => {
                                      const disabled = isVeoProvider && veoAvailableSlots !== null && n > veoAvailableSlots;
                                      return (
                                        <button key={n} onClick={() => !disabled && setNumVariations(n)} disabled={disabled} className={cn("w-6 py-1 rounded text-xs font-medium transition-colors text-center", disabled ? "bg-muted text-muted-foreground/30 cursor-not-allowed" : numVariations === n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>{n}</button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                            {(hasKeyframes || hasIngredients) && (
                              <div className="flex items-center gap-2">
                                <label className="text-xs text-muted-foreground">Modo</label>
                                <div className="flex gap-0.5">
                                  <button onClick={() => setVideoMode("none")} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoMode === "none" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>Texto</button>
                                  {hasKeyframes && <button onClick={() => setVideoMode("keyframes")} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoMode === "keyframes" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>Frames</button>}
                                  {hasIngredients && <button onClick={() => setVideoMode("ingredients")} className={cn("px-1.5 py-1 rounded text-xs font-medium transition-colors", videoMode === "ingredients" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground")}>Referencias</button>}
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        {/* Negative prompt (image/video only; Gemini Omni no lo soporta) */}
                        {format !== "text" && !(format === "video" && videoBackend === "omni") && (
                        <div>
                          <textarea
                            value={format === "image" ? imageNegativePrompt : videoNegativePrompt}
                            onChange={(e) => format === "image"
                              ? onImageSettingsChange({ negativePrompt: e.target.value })
                              : onVideoSettingsChange({ negativePrompt: e.target.value })
                            }
                            placeholder="Negative prompt (opcional)"
                            rows={2}
                            className="w-full text-xs bg-muted rounded-md px-2 py-1.5 text-foreground placeholder:text-muted-foreground/50 outline-none focus:ring-1 focus:ring-primary resize-none"
                          />
                        </div>
                        )}

                        {/* VEO slots indicator */}
                        {format === "video" && isVeoProvider && veoAvailableSlots !== null && (
                          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                            <div className={cn("w-2 h-2 rounded-full", veoAvailableSlots > 3 ? "bg-green-500" : veoAvailableSlots > 0 ? "bg-amber-500" : "bg-red-500")} />
                            {veoAvailableSlots > 0 ? `${veoAvailableSlots} slots disponibles` : "Sin slots disponibles"}
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  </div>

                  {/* Quick variation cycle button (not for text) */}
                  {format !== "text" && (
                  <button
                    onClick={() => {
                      if (format === "image") {
                        const maxImg = pinUnlocked ? 4 : 2;
                        const next = numVariations >= maxImg ? 1 : numVariations + 1;
                        setNumVariations(next);
                      } else {
                        const maxVar = maxVideoVariations;
                        const next = numVariations >= maxVar ? 1 : numVariations + 1;
                        setNumVariations(next);
                      }
                    }}
                    className={cn(
                      "shrink-0 w-10 h-10 rounded-lg text-xs font-bold border transition-colors",
                      numVariations > 1
                        ? "bg-primary/10 text-primary border-primary/30"
                        : "bg-card text-muted-foreground border-border/50 hover:text-foreground hover:border-border"
                    )}
                    title={`Cantidad: x${numVariations} (click para cambiar)`}
                  >
                    x{numVariations}
                  </button>
                  )}

                  {/* In-progress counter */}
                  {inProgressItems.length > 0 && (
                    <div className="shrink-0 flex items-center gap-1.5 px-2 h-10 rounded-lg bg-primary/10 border border-primary/30 text-primary text-xs font-medium">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {inProgressItems.length}
                    </div>
                  )}
                  </div>
                }
              />
            </div>
          </div>
        </div>
        </div>
        </div>
      </div>

      {/* Text detail modal */}
      {selectedTextItem && (
        <TextDetailModal
          item={selectedTextItem}
          conversationId={conversationId}
          textModels={textModels}
          activeTextModel={activeTextModel}
          thinkingLevel={textThinkingLevel}
          onThinkingLevelChange={setTextThinkingLevel}
          showThoughts={textShowThoughts}
          onShowThoughtsChange={setTextShowThoughts}
          messages={textModalMessages}
          setMessages={setTextModalMessages}
          streaming={textModalStreaming}
          setStreaming={setTextModalStreaming}
          streamContent={textModalStreamContent}
          setStreamContent={setTextModalStreamContent}
          originalUserImages={selectedTextItemImages}
          onClose={() => { setSelectedTextItem(null); setTextModalMessages([]); setTextModalStreamContent(""); setSelectedTextItemImages([]); }}
          onFavorite={handleToggleFavorite}
          onDelete={handleDelete}
          onUseAsPrompt={(text) => { setSelectedTextItem(null); setTextModalMessages([]); setTextModalStreamContent(""); setInternalPrompt(text); requestAnimationFrame(() => messageInputRef.current?.focus()); }}
          fetchGenerations={fetchGenerations}
        />
      )}

      {/* Detail modal */}
      {selectedItem && !showTopaz && !showTopazVideo && (
        <DetailModal
          item={selectedItem}
          index={selectedIndex}
          total={navigableList.length}
          projectTags={projectTags}
          onClose={handleCloseModal}
          onPrev={goToPrev}
          onNext={goToNext}
          onFavorite={handleToggleFavorite}
          onDelete={handleDelete}
          onRestore={handleRestore}
          onDownload={handleDownload}
          onReuse={(gen) => { handleReusePrompt(gen); handleCloseModal(); }}
          onApplyConfig={(gen) => { handleApplyConfig(gen); handleCloseModal(); }}
          onToggleTag={handleToggleTag}
          onCreateTag={handleCreateTag}
          onRegenerate={(prompt, type) => {
            if (type === "text") {
              handleSendText(prompt);
            } else if (type === "image") {
              const imgSettings = {
                aspectRatio: imageAspectRatio,
                size: imageSize,
                negativePrompt: imageNegativePrompt || undefined,
                isImagen4: !!isImagen4,
                numberOfImages: 1,
                supportsMultiImage: !!supportsMultiImage,
              };
              onSendImage(prompt, undefined, undefined, imgSettings, "image", true);
            } else {
              onSendVideo(prompt);
            }
          }}
          onTopaz={() => setShowTopaz(true)}
          onTopazVideo={() => setShowTopazVideo(true)}
        />
      )}

      {/* Topaz Studio modals */}
      {showTopaz && selectedItem?.image_url && (
        <TopazStudio imageUrl={selectedItem.image_url} messageId={selectedItem.id} imageDimensions={{ width: 1024, height: 1024 }} onClose={() => setShowTopaz(false)} />
      )}
      {showTopazVideo && selectedItem?.video_url && (
        <TopazStudioVideo videoUrl={selectedItem.video_url} messageId={selectedItem.id} videoMetadata={{ duration: selectedItem.video_duration || 8 }} onClose={() => setShowTopazVideo(false)} />
      )}
    </div>
  );
}

// ---- Helpers ----

const GRID_SIZES = { S: 180, M: 275, L: 335 } as const;

function getAspectRatio(gen: Generation): number {
  // Text generations are always square
  if (gen.type === "text") return 1;
  const raw = gen.image_aspect_ratio || gen.video_aspect_ratio;
  if (raw) {
    const parts = raw.split(":");
    if (parts.length === 2) {
      const w = parseFloat(parts[0]);
      const h = parseFloat(parts[1]);
      if (w > 0 && h > 0) return w / h;
    }
  }
  // Fallback: try image_size (e.g. "1024x1024")
  if (gen.image_size) {
    const parts = gen.image_size.split("x");
    if (parts.length === 2) {
      const w = parseFloat(parts[0]);
      const h = parseFloat(parts[1]);
      if (w > 0 && h > 0) return w / h;
    }
  }
  return 1; // default square
}

// ---- Grid Item ----

const GridItem = memo(function GridItem({ gen, index, rowHeight, showLabels, hoverAudio, onOpen, onFavorite, onDelete, onRestore, onDownload, onReuse, onDragStarted, onDragEnded }: {
  gen: Generation; index: number;
  rowHeight: number;
  showLabels?: boolean;
  hoverAudio?: boolean;
  onOpen: (i: number, g: Generation) => void;
  onFavorite: (id: number, e?: React.MouseEvent) => void;
  onDelete: (id: number, e?: React.MouseEvent) => void;
  onRestore: (id: number, e?: React.MouseEvent) => void;
  onDownload: (g: Generation) => void;
  onReuse: (g: Generation, e?: React.MouseEvent) => void;
  onDragStarted?: (mediaType: "image" | "video") => void;
  onDragEnded?: () => void;
}) {
  const ratio = getAspectRatio(gen);
  const itemWidth = Math.round(rowHeight * ratio);

  return (
    <div
      onClick={() => onOpen(index, gen)}
      draggable={!!(gen.image_url || gen.video_url || gen.type === "text")}
      onDragStart={(e) => {
        const url = gen.image_url || gen.video_url;
        e.dataTransfer.setData("application/x-nanano-image", JSON.stringify({ type: "chat-image", url: url || "", mediaType: gen.type, id: gen.id }));
        if (url) e.dataTransfer.setData("text/uri-list", url);
        e.dataTransfer.effectAllowed = "copy";
        if (gen.type !== "text") onDragStarted?.(gen.type as "image" | "video");
      }}
      onDragEnd={() => onDragEnded?.()}
      // Nunca más ancha que la galería (teléfono): baja el alto y mantiene la proporción.
      style={{ width: itemWidth, maxWidth: "100%", aspectRatio: `${itemWidth} / ${rowHeight}`, contentVisibility: "auto", containIntrinsicSize: `${itemWidth}px ${rowHeight}px` }}
      className={cn(
        "group relative rounded-lg overflow-hidden cursor-pointer bg-card border transition-all shrink-0",
        gen.deleted_at ? "border-red-500/30 opacity-60" : "border-border/50 hover:border-primary/50",
        (gen.image_url || gen.video_url || gen.type === "text") && "cursor-grab active:cursor-grabbing"
      )}
      onMouseEnter={(e) => { if (gen.type === "video") { const v = e.currentTarget.querySelector("video"); if (v) { if (hoverAudio) v.muted = false; v.play(); } } }}
      onMouseLeave={(e) => { if (gen.type === "video") { const v = e.currentTarget.querySelector("video"); if (v) { v.pause(); v.currentTime = 0; v.muted = true; } } }}
    >
      {gen.status === "generating" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-muted/50 gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {gen.user_image && <img src={gen.user_image} alt="" className="w-4 h-4 rounded-full" />}
            <span>{gen.user_name || "Generando..."}</span>
          </div>
          <span className="text-[10px] text-muted-foreground/70">{gen.type === "video" ? "Video" : gen.type === "text" ? "Texto" : "Imagen"}</span>
        </div>
      ) : gen.type === "text" ? (
        <div className="absolute inset-0 bg-gradient-to-br from-blue-500/10 to-purple-500/10 dark:from-blue-500/5 dark:to-purple-500/5 p-3 flex flex-col overflow-hidden">
          <div className="flex items-center gap-1.5 mb-1.5 shrink-0">
            <MessageSquare className="h-3 w-3 text-blue-600 dark:text-blue-500" />
            <span className="text-[10px] text-blue-600 dark:text-blue-500 font-medium">{gen.model_name || "Texto"}</span>
          </div>
          <p className="text-[11px] text-foreground/70 leading-relaxed line-clamp-[10] flex-1">{gen.content || ""}</p>
        </div>
      ) : gen.type === "image" && gen.image_url ? (
        <img src={gen.image_url} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" draggable={false} />
      ) : gen.type === "video" && gen.video_url ? (
        <>
          <video src={gen.video_url} className="absolute inset-0 w-full h-full object-cover" preload="metadata" muted playsInline />
          <div className="absolute inset-0 flex items-center justify-center group-hover:opacity-0 transition-opacity pointer-events-none">
            <div className="bg-black/50 rounded-full p-2">
              <Play className="h-6 w-6 text-white/90 fill-white/90" />
            </div>
          </div>
          {gen.video_has_audio === false && (
            <div className="absolute top-2 left-2 bg-black/60 rounded px-1.5 py-0.5"><VolumeX className="h-3 w-3 text-white/50" /></div>
          )}
        </>
      ) : null}

      {/* Top-right badges */}
      {gen.deleted_at && (
        <div className="absolute top-2 right-2">
          <div className="bg-red-500/80 rounded px-1.5 py-0.5 text-[10px] text-white">Eliminado</div>
        </div>
      )}

      {/* Tags */}
      {gen.tags.length > 0 && (
        <div className="absolute bottom-7 left-2 flex gap-1 flex-wrap max-w-[90%] z-[1] group/tags">
          {gen.tags.slice(0, 1).map(tag => (
            <span key={tag.id} className="px-1.5 py-0.5 rounded text-[10px] font-medium shadow-sm" style={{ backgroundColor: `${tag.color}cc`, color: "white" }}>{tag.name}</span>
          ))}
          {gen.tags.length > 1 && <span className="px-1.5 py-0.5 rounded text-[10px] bg-black/60 text-white group-hover/tags:hidden">+{gen.tags.length - 1}</span>}
          {gen.tags.slice(1).map(tag => (
            <span key={tag.id} className="hidden group-hover/tags:inline px-1.5 py-0.5 rounded text-[10px] font-medium shadow-sm" style={{ backgroundColor: `${tag.color}cc`, color: "white" }}>{tag.name}</span>
          ))}
        </div>
      )}

      {/* Favorite star (visible when favorited, hidden on hover) */}
      {gen.is_favorite && !gen.deleted_at && (
        <button onClick={(e) => onFavorite(gen.id, e)} className="absolute bottom-2 right-2 z-10 group-hover:opacity-0 transition-opacity">
          <Star className="h-5 w-5 fill-yellow-400 text-yellow-400 drop-shadow-md" />
        </button>
      )}

      {/* Always-visible label strip (when showLabels is on) */}
      {showLabels && gen.content && (
        <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-2 py-1 pointer-events-none z-[1]">
          <p className="text-[10px] text-white/80 truncate">{gen.content}</p>
        </div>
      )}

      {/* Hover overlay. Sin puntero no va: sería invisible y "Eliminar" respondería al toque;
          las mismas acciones están al abrir la pieza. */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 [@media(hover:none)]:hidden transition-opacity pointer-events-none z-[2]">
        {/* Top-right action buttons — compact when narrow */}
        <GridItemActions gen={gen} itemWidth={itemWidth} onFavorite={onFavorite} onDownload={onDownload} onReuse={onReuse} onDelete={onDelete} onRestore={onRestore} />
        {/* Bottom prompt strip */}
        <div className="absolute bottom-0 left-0 right-0 bg-black/80 backdrop-blur-sm px-2 py-1.5 pointer-events-auto">
          <p className="text-[10px] text-white/80 truncate">{gen.content || ""}</p>
        </div>
      </div>
    </div>
  );
});

// ---- Detail Modal ----

interface TopazResult {
  id: number;
  url: string;
  label: string;
  fileSize: number | null;
}

function DetailModal({ item, index, total, projectTags, onClose, onPrev, onNext, onFavorite, onDelete, onRestore, onDownload, onReuse, onApplyConfig, onRegenerate, onToggleTag, onCreateTag, onTopaz, onTopazVideo }: {
  item: Generation; index: number | null; total: number;
  projectTags: Array<{ id: number; name: string; color: string }>;
  onClose: () => void; onPrev: () => void; onNext: () => void;
  onFavorite: (id: number, e?: React.MouseEvent) => void;
  onDelete: (id: number, e?: React.MouseEvent) => void;
  onRestore: (id: number, e?: React.MouseEvent) => void;
  onDownload: (g: Generation) => void;
  onReuse: (g: Generation) => void;
  onApplyConfig: (g: Generation) => void;
  onRegenerate: (prompt: string, type: "image" | "video" | "text") => void;
  onToggleTag: (genId: number, tagId: number) => void;
  onCreateTag: (name: string, color: string) => Promise<{ id: number; name: string; color: string } | null>;
  onTopaz: () => void; onTopazVideo: () => void;
}) {
  const [topazResults, setTopazResults] = useState<TopazResult[]>([]);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [editedPromptText, setEditedPromptText] = useState("");
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("#6366f1");

  useEffect(() => {
    const fetchTopaz = async () => {
      try {
        if (item.type === "image" && item.image_url) {
          const res = await fetch(`/api/images/topaz-studio/history/${item.id}`);
          if (res.ok) {
            const data = await res.json();
            setTopazResults(
              (data.edits || [])
                .filter((e: Record<string, unknown>) => e.result_url)
                .map((e: Record<string, unknown>) => ({
                  id: e.id as number,
                  url: e.result_url as string,
                  label: `${e.output_width}×${e.output_height} (${e.scale_factor}x)`,
                  fileSize: e.output_file_size as number | null,
                }))
            );
          }
        } else if (item.type === "video" && item.video_url) {
          const res = await fetch(`/api/videos/topaz-studio/history/${item.id}`);
          if (res.ok) {
            const data = await res.json();
            setTopazResults(
              (data.edits || [])
                .filter((e: Record<string, unknown>) => e.resultUrl && e.status === "completed")
                .map((e: Record<string, unknown>) => ({
                  id: e.id as number,
                  url: e.resultUrl as string,
                  label: `${e.outputWidth}×${e.outputHeight} ${e.modelName || ""}`.trim(),
                  fileSize: e.outputFileSize as number | null,
                }))
            );
          }
        }
      } catch { /* ignore */ }
    };
    setTopazResults([]);
    fetchTopaz();
  }, [item.id, item.type, item.image_url, item.video_url]);

  const downloadTopazResult = async (result: TopazResult) => {
    try {
      const res = await fetch(result.url);
      const blob = await res.blob();
      const ext = item.type === "video" ? "mp4" : "png";
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `topaz_${item.id}_${result.id}.${ext}`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(result.url, "_blank");
    }
  };

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center" onClick={onClose}>
      {index !== null && index > 0 && (
        <button onClick={(e) => { e.stopPropagation(); onPrev(); }} className="absolute left-4 max-md:left-2 top-1/2 -translate-y-1/2 p-3 max-md:p-2 rounded-full bg-black/50 hover:bg-black/70 z-10">
          <ChevronLeft className="h-8 w-8 text-white" />
        </button>
      )}
      {index !== null && index < total - 1 && (
        <button onClick={(e) => { e.stopPropagation(); onNext(); }} className="absolute right-4 max-md:right-2 top-1/2 -translate-y-1/2 p-3 max-md:p-2 rounded-full bg-black/50 hover:bg-black/70 z-10">
          <ChevronRight className="h-8 w-8 text-white" />
        </button>
      )}

      <div className="relative max-w-5xl w-full max-h-[90vh] flex flex-col bg-sidebar rounded-xl overflow-hidden mx-16 max-md:mx-0 max-md:h-dvh max-md:max-h-none max-md:rounded-none" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 max-md:p-2 border-b border-border/50">
          <div className="flex items-center gap-3 max-md:gap-1.5">
            {item.type === "text" ? <MessageSquare className="h-5 w-5 text-muted-foreground" /> : item.type === "image" ? <ImageIcon className="h-5 w-5 text-muted-foreground" /> : <Video className="h-5 w-5 text-muted-foreground" />}
            <span className="text-sm text-muted-foreground whitespace-nowrap max-md:text-xs">{index !== null && `${index + 1} / ${total}`}</span>
          </div>
          <div className="flex items-center gap-2 max-md:min-w-0 max-md:flex-1 max-md:flex-wrap max-md:justify-end max-md:gap-0">
            {!item.deleted_at && (
              <button onClick={() => onFavorite(item.id)} className={cn("p-2 rounded-lg transition-colors", item.is_favorite ? "bg-yellow-500/20 text-yellow-500" : "hover:bg-accent text-muted-foreground")}>
                <Star className={cn("h-5 w-5", item.is_favorite && "fill-current")} />
              </button>
            )}
            <button onClick={() => onDownload(item)} className="p-2 rounded-lg hover:bg-accent text-muted-foreground" title="Descargar original"><Download className="h-5 w-5" /></button>
            {topazResults.map(tr => (
              <button key={tr.id} onClick={() => downloadTopazResult(tr)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-accent text-muted-foreground text-xs" title={`Descargar Topaz: ${tr.label}`}>
                <Download className="h-4 w-4 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">{tr.label}</span>
              </button>
            ))}
            {!item.deleted_at && item.content && !item.content.startsWith("Archivo subido:") && <button onClick={() => onReuse(item)} className="p-2 rounded-lg hover:bg-accent text-muted-foreground" title="Reutilizar prompt"><Undo2 className="h-5 w-5" /></button>}
            {item.type === "image" && item.image_url && <Button variant="outline" size="sm" onClick={onTopaz}>Topaz<span className="max-md:hidden"> Studio</span></Button>}
            {item.type === "video" && item.video_url && <Button variant="outline" size="sm" onClick={onTopazVideo}>Topaz<span className="max-md:hidden"> Studio</span></Button>}
            {item.deleted_at ? (
              <button onClick={(e) => onRestore(item.id, e)} className="p-2 rounded-lg hover:bg-green-500/20 text-muted-foreground hover:text-green-500" title="Restaurar"><RotateCcw className="h-5 w-5" /></button>
            ) : (
              <button onClick={(e) => onDelete(item.id, e)} className="p-2 rounded-lg hover:bg-red-500/20 text-muted-foreground hover:text-red-500" title="Eliminar"><Trash2 className="h-5 w-5" /></button>
            )}
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-accent text-muted-foreground"><X className="h-5 w-5" /></button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden flex items-center justify-center p-4" style={{ minHeight: 0 }}>
          {item.type === "image" && item.image_url ? (
            <img src={item.image_url} alt="" className="max-w-full object-contain rounded" style={{ maxHeight: "calc(90vh - 200px)" }} />
          ) : item.type === "video" && item.video_url ? (
            <video
              src={item.video_url}
              controls
              autoPlay
              className="rounded-lg object-contain"
              style={{ maxHeight: "calc(90vh - 200px)", maxWidth: "100%", aspectRatio: (item.video_aspect_ratio || "16:9").replace(":", " / ") }}
            />
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border/50 space-y-2">
          {/* Editable prompt */}
          {item.content && (
            editingPrompt ? (
              <div className="flex gap-2">
                <input
                  value={editedPromptText}
                  onChange={(e) => setEditedPromptText(e.target.value)}
                  className="flex-1 text-sm bg-muted rounded-md px-3 py-1.5 outline-none focus:ring-1 focus:ring-primary"
                  autoFocus
                  onKeyDown={(e) => { if (e.key === "Enter" && editedPromptText.trim()) { onRegenerate(editedPromptText.trim(), item.type); setEditingPrompt(false); onClose(); } if (e.key === "Escape") setEditingPrompt(false); }}
                />
                <button
                  onClick={() => { if (editedPromptText.trim()) { onRegenerate(editedPromptText.trim(), item.type); setEditingPrompt(false); onClose(); } }}
                  className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90"
                >
                  Generar
                </button>
                <button onClick={() => setEditingPrompt(false)} className="px-2 py-1.5 rounded-md hover:bg-accent text-muted-foreground text-xs">
                  Cancelar
                </button>
              </div>
            ) : (
              <p className="text-sm text-foreground line-clamp-3 cursor-pointer hover:text-primary transition-colors" onClick={() => { setEditedPromptText(item.content || ""); setEditingPrompt(true); }} title="Click para editar y regenerar">
                {item.content}
              </p>
            )
          )}
          {item.reference_images.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground shrink-0">Referencias:</span>
              <div className="flex gap-1.5">
                {item.reference_images.map((ref, i) => (
                  <img key={i} src={ref.url} alt={`Ref ${i + 1}`} className="h-8 w-8 rounded object-cover border border-border/50" />
                ))}
              </div>
            </div>
          )}
          {/* Tags */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {item.tags.map(tag => (
              <button key={tag.id} onClick={() => onToggleTag(item.id, tag.id)} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-white hover:opacity-80 transition-opacity" style={{ backgroundColor: tag.color }}>
                {tag.name}
                <X className="h-2.5 w-2.5" />
              </button>
            ))}
            <div className="relative">
              <button onClick={() => setShowTagPicker(!showTagPicker)} className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border border-dashed border-border hover:border-primary text-muted-foreground hover:text-foreground transition-colors">
                <Tag className="h-3 w-3" />
                {item.tags.length === 0 ? "Agregar tag" : "+"}
              </button>
              {showTagPicker && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowTagPicker(false)} />
                  <div className="absolute bottom-full left-0 mb-1 z-50 bg-card border border-border/50 rounded-lg shadow-xl p-1.5 min-w-[180px]">
                    {/* Existing tags */}
                    {projectTags.filter(t => !item.tags.some(it => it.id === t.id)).map(tag => (
                      <button key={tag.id} onClick={() => { onToggleTag(item.id, tag.id); setShowTagPicker(false); }} className="flex items-center gap-1.5 w-full px-2 py-1 rounded text-xs hover:bg-accent transition-colors">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: tag.color }} />
                        {tag.name}
                      </button>
                    ))}
                    {/* Divider */}
                    {projectTags.filter(t => !item.tags.some(it => it.id === t.id)).length > 0 && (
                      <div className="border-t border-border/50 my-1" />
                    )}
                    {/* Create new tag */}
                    <div className="px-2 py-1 space-y-1.5">
                      <p className="text-[10px] text-muted-foreground font-medium">Crear tag</p>
                      <div className="flex gap-1">
                        <input
                          value={newTagName}
                          onChange={(e) => setNewTagName(e.target.value.toUpperCase())}
                          placeholder="NOMBRE"
                          className="flex-1 text-[11px] bg-muted rounded px-1.5 py-1 outline-none w-20 placeholder:text-muted-foreground/40"
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && newTagName.trim()) {
                              onCreateTag(newTagName.trim(), newTagColor).then(tag => {
                                if (tag) { onToggleTag(item.id, tag.id); setNewTagName(""); setShowTagPicker(false); }
                              });
                            }
                          }}
                        />
                        <input
                          type="color"
                          value={newTagColor}
                          onChange={(e) => setNewTagColor(e.target.value)}
                          className="w-6 h-6 rounded cursor-pointer border-0 p-0"
                        />
                        <button
                          onClick={() => {
                            if (!newTagName.trim()) return;
                            onCreateTag(newTagName.trim(), newTagColor).then(tag => {
                              if (tag) { onToggleTag(item.id, tag.id); setNewTagName(""); setShowTagPicker(false); }
                            });
                          }}
                          disabled={!newTagName.trim()}
                          className="px-1.5 py-1 rounded bg-primary text-primary-foreground text-[10px] font-medium disabled:opacity-30"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {item.model_name && <span className="bg-muted px-1.5 py-0.5 rounded">{item.model_name}</span>}
            {item.image_aspect_ratio && <span className="bg-muted px-1.5 py-0.5 rounded">{item.image_aspect_ratio}</span>}
            {item.image_size && <span className="bg-muted px-1.5 py-0.5 rounded">{item.image_size}</span>}
            {item.video_aspect_ratio && <span className="bg-muted px-1.5 py-0.5 rounded">{item.video_aspect_ratio}</span>}
            {item.video_duration && <span className="bg-muted px-1.5 py-0.5 rounded">{item.video_duration}s</span>}
            {item.video_has_audio != null && <span className="bg-muted px-1.5 py-0.5 rounded">{item.video_has_audio ? "Con audio" : "Sin audio"}</span>}
            {item.generation_seed != null && item.generation_seed > 0 && <span className="bg-muted px-1.5 py-0.5 rounded">Seed: {item.generation_seed}</span>}
            <span>{formatDateTimeLocal(item.created_at)}</span>
            {!item.deleted_at && (item.model_name || item.image_aspect_ratio || item.video_aspect_ratio) && (
              <button
                onClick={() => { onApplyConfig(item); onClose(); }}
                className="ml-auto px-2 py-1 rounded-md bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-medium transition-colors"
              >
                Usar misma config
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Compact Frame Slot ----

function CompactFrameSlot({ image, label, onSet, onClear, disabled, projectId, acceptVideo }: {
  image: string | null; label: string;
  onSet: (img: string) => void; onClear: () => void;
  disabled: boolean; projectId: number;
  acceptVideo?: boolean;
}) {
  const [showGallery, setShowGallery] = useState(false);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled) return;
    const nanonoData = e.dataTransfer.getData("application/x-nanano-image");
    if (nanonoData) {
      const { url } = JSON.parse(nanonoData);
      const res = await fetch(url);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onloadend = () => onSet(reader.result as string);
      reader.readAsDataURL(blob);
      return;
    }
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onloadend = () => onSet(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleGallerySelect = async (gen: { image_url?: string | null; video_url?: string | null }) => {
    const url = gen.image_url || gen.video_url;
    if (!url) return;
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onloadend = () => { onSet(reader.result as string); setShowGallery(false); };
      reader.readAsDataURL(blob);
    } catch {
      setShowGallery(false);
    }
  };

  if (image) {
    return (
      <div className="relative w-10 h-10 rounded overflow-hidden border border-border/50 group">
        <img src={image} alt="" className="w-full h-full object-cover" />
        <button onClick={onClear} className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-black/30 flex items-center justify-center transition-opacity">
          <X className="h-3 w-3 text-white" />
        </button>
        <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-[8px] text-white text-center leading-3">{label}</span>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={() => setShowGallery(true)}
        onDragOver={(e) => { e.preventDefault(); }}
        onDrop={handleDrop}
        disabled={disabled}
        className="w-10 h-10 rounded border border-dashed border-border/50 hover:border-primary/50 flex flex-col items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
        title={`Agregar ${label}`}
      >
        <Upload className="h-3 w-3" />
        <span className="text-[8px] leading-3 mt-0.5">{label}</span>
      </button>
      {showGallery && (
        <GalleryPickerModal
          projectId={projectId}
          acceptVideo={acceptVideo}
          onSelect={handleGallerySelect}
          onClose={() => setShowGallery(false)}
        />
      )}
    </>
  );
}

// ---- Gallery Picker Modal ----

function GalleryPickerModal({ projectId, acceptVideo, onSelect, onClose }: {
  projectId: number;
  acceptVideo?: boolean;
  onSelect: (gen: { image_url?: string | null; video_url?: string | null; type: string }) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "images" | "videos" | "favorites">("all");
  const [items, setItems] = useState<Array<{ id: number; type: string; image_url: string | null; video_url: string | null; content: string | null; ratio: number; is_favorite: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout>>(null);

  const fetchItems = useCallback(async (query: string, filter: string) => {
    setLoading(true);
    try {
      let typeParam = "";
      let favParam = "";
      if (!acceptVideo || filter === "images") typeParam = "&type=images";
      else if (filter === "videos") typeParam = "&type=videos";
      if (filter === "favorites") favParam = "&favorites=true";
      const searchParam = query ? `&search=${encodeURIComponent(query)}` : "";
      const res = await fetch(`/api/projects/${projectId}/generations?limit=200${typeParam}${favParam}${searchParam}`);
      if (res.ok) {
        const data = await res.json();
        setItems((data.data || data.generations || []).map((g: Record<string, unknown>) => {
          const ar = (g.video_url ? g.video_aspect_ratio : g.image_aspect_ratio) as string | null;
          const parts = ar?.split(":") || [];
          const ratio = parts.length === 2 ? parseFloat(parts[0]) / parseFloat(parts[1]) : 1;
          return {
            id: g.id as number,
            type: g.video_url ? "video" : "image",
            image_url: (g.image_url as string) || null,
            video_url: (g.video_url as string) || null,
            content: (g.content as string) || null,
            ratio: isNaN(ratio) ? 1 : ratio,
            is_favorite: !!(g.is_favorite),
          };
        }));
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [projectId, acceptVideo]);

  useEffect(() => { fetchItems("", typeFilter); }, [fetchItems, typeFilter]);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => fetchItems(value.trim(), typeFilter), 300);
  };

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-8" onClick={onClose}>
      <div className="bg-card rounded-xl border border-border/50 shadow-2xl w-full max-w-3xl max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-medium">Galería del proyecto</h3>
            <div className="flex gap-0.5 p-0.5 bg-muted rounded-md">
              {([
                { key: "all", label: "Todos", icon: <LayoutGrid className="h-3 w-3" /> },
                { key: "images", label: "Imágenes", icon: <ImageIcon className="h-3 w-3" /> },
                ...(acceptVideo ? [{ key: "videos", label: "Videos", icon: <Video className="h-3 w-3" /> }] : []),
                { key: "favorites", label: "Favoritos", icon: <Star className="h-3 w-3" /> },
              ] as const).map(f => (
                <button
                  key={f.key}
                  onClick={() => setTypeFilter(f.key as typeof typeFilter)}
                  className={cn(
                    "flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors",
                    typeFilter === f.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {f.icon}
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 bg-muted rounded-lg px-2.5 py-1">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Buscar..."
                className="bg-transparent text-xs outline-none w-32 placeholder:text-muted-foreground/50"
                autoFocus
              />
              {search && <button onClick={() => { setSearch(""); fetchItems("", typeFilter); }}><X className="h-3 w-3 text-muted-foreground" /></button>}
            </div>
            <button onClick={onClose} className="p-1.5 rounded-md hover:bg-accent text-muted-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
              No hay {acceptVideo ? "imágenes o videos" : "imágenes"} disponibles
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 content-start">
              {items.map(gen => {
                const h = 120;
                const w = Math.round(h * gen.ratio);
                return (
                  <button
                    key={gen.id}
                    onClick={() => onSelect(gen)}
                    style={{ height: h, width: w }}
                    className="relative rounded-lg overflow-hidden border-2 border-border/50 hover:border-primary hover:ring-2 hover:ring-primary/30 transition-all shrink-0"
                  >
                    {gen.type === "image" && gen.image_url ? (
                      <img src={gen.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                    ) : gen.type === "video" && gen.video_url ? (
                      <video src={gen.video_url} className="w-full h-full object-cover" preload="metadata" muted />
                    ) : null}
                    {gen.content && (
                      <div className="absolute bottom-0 left-0 right-0 bg-black/70 px-1.5 py-0.5">
                        <p className="text-[9px] text-white/80 truncate">{gen.content}</p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- Text Detail Modal ----

function TextDetailModal({ item, conversationId, textModels, activeTextModel, thinkingLevel, onThinkingLevelChange, showThoughts, onShowThoughtsChange, originalUserImages, messages, setMessages, streaming, setStreaming, streamContent, setStreamContent, onClose, onFavorite, onDelete, onUseAsPrompt, fetchGenerations }: {
  item: Generation;
  conversationId: number;
  textModels: ConfigModel[];
  activeTextModel: ConfigModel | undefined;
  thinkingLevel: ThinkingLevel;
  onThinkingLevelChange: (level: ThinkingLevel) => void;
  showThoughts: boolean;
  onShowThoughtsChange: (show: boolean) => void;
  messages: Array<{ role: "user" | "model"; content: string; thought?: string; user_name?: string | null; user_image?: string | null; created_at?: string; attachedImages?: string[] }>;
  setMessages: React.Dispatch<React.SetStateAction<Array<{ role: "user" | "model"; content: string; thought?: string; user_name?: string | null; user_image?: string | null; created_at?: string; attachedImages?: string[] }>>>;
  streaming: boolean;
  setStreaming: React.Dispatch<React.SetStateAction<boolean>>;
  streamContent: string;
  setStreamContent: React.Dispatch<React.SetStateAction<string>>;
  originalUserImages: string[];
  onClose: () => void;
  onFavorite: (id: number, e?: React.MouseEvent) => void;
  onDelete: (id: number, e?: React.MouseEvent) => void;
  onUseAsPrompt: (text: string) => void;
  fetchGenerations: () => void;
}) {
  const supportsThinking = modelSupportsThinking(activeTextModel?.model_id);
  const [followUpInput, setFollowUpInput] = useState("");
  const [followUpFiles, setFollowUpFiles] = useState<AttachedFile[]>([]);
  const [expandedThoughts, setExpandedThoughts] = useState<Set<number>>(new Set());
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [selectionPopup, setSelectionPopup] = useState<{ text: string; x: number; y: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamContent]);

  // Text selection popup
  useEffect(() => {
    const contentEl = contentRef.current;
    if (!contentEl) return;

    const handleMouseUp = () => {
      // Small delay to let the selection finalize
      setTimeout(() => {
        const selection = window.getSelection();
        const selectedText = selection?.toString().trim();
        if (!selectedText || selectedText.length < 2) {
          setSelectionPopup(null);
          return;
        }
        // Check that the selection is within our content area
        if (!selection?.rangeCount) return;
        const range = selection.getRangeAt(0);
        if (!contentEl.contains(range.commonAncestorContainer)) {
          setSelectionPopup(null);
          return;
        }
        const rect = range.getBoundingClientRect();
        const containerRect = contentEl.getBoundingClientRect();
        setSelectionPopup({
          text: selectedText,
          x: Math.min(Math.max(rect.left + rect.width / 2 - containerRect.left, 60), containerRect.width - 60),
          y: rect.top - containerRect.top + contentEl.scrollTop - 8,
        });
      }, 10);
    };

    const handleMouseDown = (e: MouseEvent) => {
      // Hide popup when clicking outside it (but not when clicking the popup button itself)
      if (selectionPopup && !(e.target as HTMLElement).closest("[data-selection-popup]")) {
        setSelectionPopup(null);
      }
    };

    contentEl.addEventListener("mouseup", handleMouseUp);
    contentEl.addEventListener("mousedown", handleMouseDown);
    return () => {
      contentEl.removeEventListener("mouseup", handleMouseUp);
      contentEl.removeEventListener("mousedown", handleMouseDown);
    };
  }, [selectionPopup]);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedId(idx);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList) return;
    Array.from(fileList).forEach(file => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onloadend = () => {
        setFollowUpFiles(prev => [...prev, {
          dataUrl: reader.result as string,
          mimeType: file.type,
          name: file.name,
          type: "image" as const,
          size: file.size,
        }]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  const handleSendFollowUp = async () => {
    if ((!followUpInput.trim() && followUpFiles.length === 0) || streaming || !activeTextModel) return;
    const userMsg = followUpInput.trim();
    const filesToSend = [...followUpFiles];
    setFollowUpInput("");
    setFollowUpFiles([]);
    const imageUrls = filesToSend.map(f => f.dataUrl).filter(Boolean) as string[];
    setMessages(prev => [...prev, { role: "user", content: userMsg || "(imagen adjunta)", user_name: item.user_name, user_image: item.user_image, created_at: new Date().toISOString(), ...(imageUrls.length > 0 && { attachedImages: imageUrls }) }]);
    setStreaming(true);
    setStreamContent("");

    try {
      const supportsThinking = modelSupportsThinking(activeTextModel.model_id);
      const res = await fetch(`/api/conversations/${conversationId}/messages/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: userMsg || "Describe la imagen adjunta",
          ...(filesToSend.length > 0 && { files: filesToSend }),
          selected_model_id: activeTextModel.id,
          generation_type_override: "text",
          ...(supportsThinking && thinkingLevel !== "none" && { thinking_level: thinkingLevel }),
          ...(supportsThinking && thinkingLevel !== "none" && { include_thoughts: true }),
        }),
      });

      if (!res.ok || !res.body) throw new Error("Stream failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accText = "";
      let accThought = "";
      let userMessageId: number | null = null;
      let modelMessageId: number | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "chunk") {
              accText += data.text;
              setStreamContent(accText);
            } else if (data.type === "thought") {
              accThought += data.text;
            } else if (data.type === "user_message") {
              userMessageId = data.id;
            } else if (data.type === "complete") {
              modelMessageId = data.id;
            } else if (data.type === "error") {
              accText = data.message || "Error al generar respuesta.";
              modelMessageId = data.id || null;
            }
          } catch { /* ignore */ }
        }
      }

      // Mark follow-up model message as hidden from gallery
      // (don't mark user message — ignore_in_context on user msgs breaks context in stream endpoint)
      if (modelMessageId) {
        fetch(`/api/messages/${modelMessageId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "hide_from_gallery" }),
        }).catch(() => {});
      }

      setMessages(prev => [...prev, { role: "model", content: accText, thought: accThought || undefined }]);
    } catch (err) {
      console.error("Follow-up error:", err);
      setMessages(prev => [...prev, { role: "model", content: "Error al generar respuesta." }]);
    } finally {
      setStreaming(false);
      setStreamContent("");
      fetchGenerations();
    }
  };

  const toggleThought = (idx: number) => {
    setExpandedThoughts(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center" onClick={onClose}>
      <div className="relative max-w-3xl w-full max-h-[90vh] flex flex-col bg-sidebar rounded-xl overflow-hidden mx-8 max-md:mx-0 max-md:h-dvh max-md:max-h-none max-md:rounded-none" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            <MessageSquare className="h-5 w-5 text-blue-500" />
            <span className="text-sm font-medium">Texto generado</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => onFavorite(item.id)} className={cn("p-2 rounded-lg transition-colors", item.is_favorite ? "bg-yellow-500/20 text-yellow-500" : "hover:bg-accent text-muted-foreground")}>
              <Star className={cn("h-5 w-5", item.is_favorite && "fill-current")} />
            </button>
            <button onClick={(e) => { onDelete(item.id, e); onClose(); }} className="p-2 rounded-lg hover:bg-red-500/20 text-muted-foreground hover:text-red-500">
              <Trash2 className="h-5 w-5" />
            </button>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-accent text-muted-foreground">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div ref={(el) => { scrollRef.current = el; contentRef.current = el; }} className="relative flex-1 overflow-y-auto p-6 space-y-5" style={{ minHeight: 0 }}>
          {/* Selection popup */}
          {selectionPopup && (
            <div
              data-selection-popup
              className="absolute z-50 animate-in fade-in zoom-in-95 duration-150"
              style={{ left: selectionPopup.x, top: selectionPopup.y, transform: "translate(-50%, -100%)" }}
            >
              <button
                onClick={() => {
                  onUseAsPrompt(selectionPopup.text);
                  setSelectionPopup(null);
                  window.getSelection()?.removeAllRanges();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium shadow-lg hover:bg-primary/90 transition-colors whitespace-nowrap"
              >
                <Undo2 className="h-3 w-3" />
                Usar como prompt
              </button>
            </div>
          )}
          {/* Original user prompt */}
          {item.content && (
            <div className="rounded-lg bg-muted px-4 py-3 border-l-2 border-primary/30 max-w-[80%]">
              <div className="flex items-center gap-2 mb-1.5">
                {item.user_image ? (
                  <img src={item.user_image} alt="" className="w-5 h-5 rounded-full shrink-0" title={item.user_name || undefined} />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-primary/20 shrink-0" title={item.user_name || undefined} />
                )}
                {item.user_name && <span className="text-[11px] text-muted-foreground font-medium">{item.user_name}</span>}
                <span className="text-[10px] text-muted-foreground/60">{formatDateTimeLocal(item.created_at)}</span>
              </div>
              <p className="text-sm text-foreground/80">{item.content}</p>
              {originalUserImages.length > 0 && (
                <div className="flex gap-2 mt-2 flex-wrap">
                  {originalUserImages.map((src, i) => (
                    <img key={i} src={src} alt="" className="h-20 rounded-md object-cover border border-border/50" />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Original model response */}
          <div className="relative group/text rounded-lg bg-muted/70 dark:bg-card/50 border border-border/40 px-4 py-3">
            <div className="absolute -top-3 right-2 flex items-center gap-0.5 opacity-0 group-hover/text:opacity-100 [@media(hover:none)]:opacity-100 transition-all">
              <button
                onClick={() => onUseAsPrompt(item.text_content || item.content || "")}
                className="p-1.5 rounded-md bg-background border border-border/50 hover:bg-accent text-muted-foreground shadow-sm"
                title="Usar como prompt"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => handleCopy(item.text_content || item.content || "", -1)}
                className="p-1.5 rounded-md bg-background border border-border/50 hover:bg-accent text-muted-foreground shadow-sm"
                title="Copiar"
              >
                {copiedId === -1 ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
            {item.thought && (
              <button
                onClick={() => toggleThought(-1)}
                className="flex items-center gap-1.5 mb-2 text-xs text-purple-500 hover:text-purple-400 transition-colors"
              >
                <Brain className="h-3.5 w-3.5" />
                <span>{expandedThoughts.has(-1) ? "Ocultar razonamiento" : "Ver razonamiento"}</span>
                <ChevronDown className={cn("h-3 w-3 transition-transform", expandedThoughts.has(-1) && "rotate-180")} />
              </button>
            )}
            {expandedThoughts.has(-1) && item.thought && (
              <div className="mb-3 p-3 rounded-lg bg-purple-500/5 border border-purple-500/20 text-xs text-purple-300/80">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.thought}</ReactMarkdown>
              </div>
            )}
            <div className="prose prose-sm dark:prose-invert max-w-none text-[14px] leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {item.text_content || item.content || ""}
              </ReactMarkdown>
            </div>
          </div>

          {/* Follow-up messages */}
          {messages.map((msg, idx) => (
            <div key={idx} className={cn(
              "relative group/msg",
              msg.role === "user"
                ? "rounded-lg bg-muted px-4 py-3 border-l-2 border-primary/30 max-w-[80%]"
                : "rounded-lg bg-muted/70 dark:bg-card/50 border border-border/40 px-4 py-3"
            )}>
              {msg.role === "user" ? (
                <>
                  <div className="flex items-center gap-2 mb-1.5">
                    {msg.user_image ? (
                      <img src={msg.user_image} alt="" className="w-5 h-5 rounded-full shrink-0" title={msg.user_name || undefined} />
                    ) : (
                      <div className="w-5 h-5 rounded-full bg-primary/20 shrink-0" title={msg.user_name || undefined} />
                    )}
                    {msg.user_name && <span className="text-[11px] text-muted-foreground font-medium">{msg.user_name}</span>}
                    {msg.created_at && <span className="text-[10px] text-muted-foreground/60">{formatDateTimeLocal(msg.created_at)}</span>}
                  </div>
                  <p className="text-sm text-foreground/80">{msg.content}</p>
                  {msg.attachedImages && msg.attachedImages.length > 0 && (
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {msg.attachedImages.map((src, i) => (
                        <img key={i} src={src} alt="" className="h-20 rounded-md object-cover border border-border/50" />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="absolute -top-3 right-2 flex items-center gap-0.5 opacity-0 group-hover/msg:opacity-100 [@media(hover:none)]:opacity-100 transition-all">
                    <button
                      onClick={() => onUseAsPrompt(msg.content)}
                      className="p-1.5 rounded-md bg-background border border-border/50 hover:bg-accent text-muted-foreground shadow-sm"
                      title="Usar como prompt"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleCopy(msg.content, idx)}
                      className="p-1.5 rounded-md bg-background border border-border/50 hover:bg-accent text-muted-foreground shadow-sm"
                      title="Copiar"
                    >
                      {copiedId === idx ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {msg.thought && (
                    <button
                      onClick={() => toggleThought(idx)}
                      className="flex items-center gap-1.5 mb-2 text-xs text-purple-500 hover:text-purple-400 transition-colors"
                    >
                      <Brain className="h-3.5 w-3.5" />
                      <span>{expandedThoughts.has(idx) ? "Ocultar razonamiento" : "Ver razonamiento"}</span>
                      <ChevronDown className={cn("h-3 w-3 transition-transform", expandedThoughts.has(idx) && "rotate-180")} />
                    </button>
                  )}
                  {expandedThoughts.has(idx) && msg.thought && (
                    <div className="mb-3 p-3 rounded-lg bg-purple-500/5 border border-purple-500/20 text-xs text-purple-300/80">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.thought}</ReactMarkdown>
                    </div>
                  )}
                  <div className="prose prose-sm dark:prose-invert max-w-none text-[14px] leading-relaxed">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                  </div>
                </>
              )}
            </div>
          ))}

          {/* Streaming content */}
          {streaming && streamContent && (
            <div className="rounded-lg bg-muted/70 dark:bg-card/50 border border-border/40 px-4 py-3">
              <div className="prose prose-sm dark:prose-invert max-w-none text-[14px] leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamContent}</ReactMarkdown>
                <span className="inline-block w-2 h-4 bg-primary/50 animate-pulse ml-0.5" />
              </div>
            </div>
          )}
          {streaming && !streamContent && (
            <div className="rounded-lg bg-muted/70 dark:bg-card/50 border border-border/40 px-4 py-3">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="text-sm">Generando...</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer with metadata + input */}
        <div className="border-t border-border/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {item.model_name && <span className="bg-muted px-1.5 py-0.5 rounded">{item.model_name}</span>}
            <span>{formatDateTimeLocal(item.created_at)}</span>
          </div>
          {/* File previews */}
          {followUpFiles.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {followUpFiles.map((f, i) => (
                <div key={i} className="relative w-12 h-12 rounded-md overflow-hidden border border-border/50 group/thumb">
                  <img src={f.dataUrl} alt="" className="w-full h-full object-cover" />
                  <button onClick={() => setFollowUpFiles(prev => prev.filter((_, j) => j !== i))} className="absolute inset-0 bg-black/60 opacity-0 group-hover/thumb:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-black/30 flex items-center justify-center transition-opacity">
                    <X className="h-3 w-3 text-white" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {/* Follow-up input */}
          <div className="flex items-end gap-2 max-md:flex-wrap">
            <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFileSelect} />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={streaming}
              className="shrink-0 p-2 rounded-lg hover:bg-accent text-muted-foreground disabled:opacity-30 transition-colors"
              title="Adjuntar imagen"
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <textarea
              ref={inputRef}
              value={followUpInput}
              onChange={(e) => setFollowUpInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendFollowUp();
                }
              }}
              placeholder="Continuar la conversación..."
              rows={1}
              disabled={streaming}
              className="flex-1 max-md:order-first max-md:basis-full text-base md:text-sm bg-muted rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-primary resize-none disabled:opacity-50 placeholder:text-muted-foreground/50"
            />
            {supportsThinking && (
              <ReasoningSelector
                value={thinkingLevel}
                onChange={onThinkingLevelChange}
                showThoughts={false}
                onShowThoughtsChange={() => {}}
                disabled={streaming}
                hideEyeToggle
              />
            )}
            <button
              onClick={handleSendFollowUp}
              disabled={!followUpInput.trim() || streaming}
              aria-label="Enviar"
              className="max-md:ml-auto p-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-30 transition-colors"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Filter Button ----

// ---- Grid Item Actions (responsive) ----

function GridItemActions({ gen, itemWidth, onFavorite, onDownload, onReuse, onDelete, onRestore }: {
  gen: Generation; itemWidth: number;
  onFavorite: (id: number, e?: React.MouseEvent) => void;
  onDownload: (g: Generation) => void;
  onReuse: (g: Generation, e?: React.MouseEvent) => void;
  onDelete: (id: number, e?: React.MouseEvent) => void;
  onRestore: (id: number, e?: React.MouseEvent) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // ~30px per button + 4px gap; with padding right-2. Compact if fewer than 4 buttons fit.
  const compact = itemWidth < 150;
  const btnClass = "p-1.5 rounded-md bg-black/70 hover:bg-black transition-colors";

  const canReuse = !gen.deleted_at && gen.content && !gen.content.startsWith("Archivo subido:");

  if (compact) {
    return (
      <div className="absolute top-2 right-2 flex flex-col items-end gap-1 pointer-events-auto">
        {!gen.deleted_at && (
          <button onClick={(e) => onFavorite(gen.id, e)} className={btnClass} title="Favorito">
            <Star className={`h-3.5 w-3.5 ${gen.is_favorite ? "fill-yellow-400 text-yellow-400" : "text-white/80"}`} />
          </button>
        )}
        <button onClick={(e) => { e.stopPropagation(); onDownload(gen); }} className={btnClass} title="Descargar">
          <Download className="h-3.5 w-3.5 text-white/80" />
        </button>
        <div className="relative">
          <button onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }} className={btnClass} title="Más opciones">
            <MoreHorizontal className="h-3.5 w-3.5 text-white/80" />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setMenuOpen(false); }} />
              <div className="absolute right-0 top-full mt-1 z-50 flex flex-col gap-1 items-end">
                {canReuse && <button onClick={(e) => { onReuse(gen, e); setMenuOpen(false); }} className={btnClass} title="Reutilizar"><Undo2 className="h-3.5 w-3.5 text-white/80" /></button>}
                {gen.deleted_at ? (
                  <button onClick={(e) => { onRestore(gen.id, e); setMenuOpen(false); }} className={cn(btnClass, "hover:!bg-green-600/70")} title="Restaurar"><RotateCcw className="h-3.5 w-3.5 text-white/80" /></button>
                ) : (
                  <button onClick={(e) => { onDelete(gen.id, e); setMenuOpen(false); }} className={cn(btnClass, "hover:!bg-red-900/70")} title="Eliminar"><Trash2 className="h-3.5 w-3.5 text-white/80" /></button>
                )}
                <button onClick={(e) => { e.stopPropagation(); setMenuOpen(false); }} className={btnClass} title="Ver detalle"><ZoomIn className="h-3.5 w-3.5 text-white/80" /></button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="absolute top-2 right-2 flex items-center gap-1 pointer-events-auto">
      {canReuse && <button onClick={(e) => onReuse(gen, e)} className={btnClass} title="Reutilizar prompt"><Undo2 className="h-3.5 w-3.5 text-white/80" /></button>}
      <button onClick={(e) => { e.stopPropagation(); onDownload(gen); }} className={btnClass} title="Descargar"><Download className="h-3.5 w-3.5 text-white/80" /></button>
      {!gen.deleted_at && (
        <button onClick={(e) => onFavorite(gen.id, e)} className={btnClass} title="Favorito">
          <Star className={`h-3.5 w-3.5 ${gen.is_favorite ? "fill-yellow-400 text-yellow-400" : "text-white/80"}`} />
        </button>
      )}
      {gen.deleted_at ? (
        <button onClick={(e) => onRestore(gen.id, e)} className={cn(btnClass, "hover:!bg-green-600/70")} title="Restaurar"><RotateCcw className="h-3.5 w-3.5 text-white/80" /></button>
      ) : (
        <button onClick={(e) => onDelete(gen.id, e)} className={cn(btnClass, "hover:!bg-red-900/70")} title="Eliminar"><Trash2 className="h-3.5 w-3.5 text-white/80" /></button>
      )}
      <div className={btnClass} title="Ver detalle"><ZoomIn className="h-3.5 w-3.5 text-white/80" /></div>
    </div>
  );
}

// ---- Collection Grid Item ----

function CollectionGridItem({ collection, rowHeight, isEditing, onOpen, onDelete, onRename, onStartEditing, onStopEditing, dragOverCollectionId, onDragOver, onDragLeave, onDrop }: {
  collection: Collection; rowHeight: number; isEditing: boolean;
  onOpen: () => void; onDelete: () => void;
  onRename: (name: string) => void;
  onStartEditing: () => void; onStopEditing: () => void;
  dragOverCollectionId: number | null;
  onDragOver: () => void; onDragLeave: () => void;
  onDrop: (generationId: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDragOver = dragOverCollectionId === collection.id;

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const nanonoData = e.dataTransfer.getData("application/x-nanano-image");
    if (nanonoData) {
      try {
        const parsed = JSON.parse(nanonoData);
        if (parsed.id) {
          onDrop(parsed.id);
          return;
        }
      } catch { /* ignore */ }
    }
    onDragLeave();
  };

  const thumbImage = collection.thumbnail_image_url;
  const thumbVideo = !thumbImage ? collection.thumbnail_video_url : null;
  const hasThumb = !!(thumbImage || thumbVideo);

  return (
    <div
      onClick={onOpen}
      onDragOver={(e) => { e.preventDefault(); onDragOver(); }}
      onDragLeave={onDragLeave}
      onDrop={handleDrop}
      style={{ height: rowHeight, width: rowHeight, maxWidth: "100%" }}
      className={cn(
        "group relative rounded-lg overflow-hidden cursor-pointer bg-card border-2 transition-all shrink-0",
        isDragOver ? "border-primary bg-primary/10 scale-105" : "border-border/50 hover:border-primary/50"
      )}
    >
      {/* Thumbnail or empty state */}
      {thumbImage ? (
        <img src={thumbImage} alt="" className="absolute inset-0 w-full h-full object-cover opacity-70" loading="lazy" draggable={false} />
      ) : thumbVideo ? (
        <video src={thumbVideo} className="absolute inset-0 w-full h-full object-cover opacity-70" preload="metadata" muted playsInline />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/30">
          <Folder className="h-12 w-12 text-muted-foreground/30" />
        </div>
      )}

      {/* Overlay with folder icon + count */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent flex flex-col justify-end p-3">
        <div className="flex items-center gap-1.5">
          <Folder className="h-4 w-4 text-white/60 shrink-0" />
          <span className="text-[10px] text-white/60"><span className="font-bold">Colección</span> · {collection.item_count} {collection.item_count === 1 ? "item" : "items"}</span>
        </div>
        {isEditing ? (
          <input
            ref={inputRef}
            defaultValue={collection.name}
            className="bg-transparent text-white text-xs font-medium border-b border-white/50 outline-none w-full"
            onBlur={(e) => { onRename(e.target.value); onStopEditing(); }}
            onKeyDown={(e) => { if (e.key === "Enter") { onRename((e.target as HTMLInputElement).value); onStopEditing(); } if (e.key === "Escape") onStopEditing(); }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <p className="text-xs text-white font-medium truncate">{collection.name}</p>
        )}
      </div>

      {/* Hover actions */}
      <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
        <button onClick={(e) => { e.stopPropagation(); onStartEditing(); }} className="p-1.5 rounded-md bg-black/70 hover:bg-black transition-colors" title="Renombrar">
          <Pencil className="h-3.5 w-3.5 text-white/80" />
        </button>
        <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="p-1.5 rounded-md bg-black/70 hover:bg-red-600 transition-colors" title="Eliminar colección">
          <Trash2 className="h-3.5 w-3.5 text-white/80" />
        </button>
      </div>
    </div>
  );
}

// ---- Collection Name Editor (for detail header) ----

function CollectionNameEditor({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  if (editing) {
    return (
      <input
        ref={inputRef}
        defaultValue={name}
        className="text-sm font-medium bg-transparent border-b border-primary outline-none"
        onBlur={(e) => { onRename(e.target.value); setEditing(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") { onRename((e.target as HTMLInputElement).value); setEditing(false); } if (e.key === "Escape") setEditing(false); }}
      />
    );
  }

  return (
    <button onClick={() => setEditing(true)} className="text-sm font-medium hover:text-primary transition-colors flex items-center gap-1.5">
      {name}
      <Pencil className="h-3 w-3 text-muted-foreground" />
    </button>
  );
}

function FilterButton({ active, onClick, icon, title }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string }) {
  return (
    <button onClick={onClick} className={cn("w-8 h-8 flex items-center justify-center rounded-md transition-colors", active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent")} title={title}>
      {icon}
    </button>
  );
}
