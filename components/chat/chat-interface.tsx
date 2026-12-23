"use client";

import {useState, useEffect, useRef, useCallback} from "react";
import { getOpenRouterModelCaps } from "@/lib/openrouter-video-caps";
import {useSession} from "next-auth/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {cn, formatDateTimeLocal, isPhone} from "@/lib/utils";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar";
import {
    Plus,
    MessageSquare,
    ChevronDown,
    ChevronRight,
    Archive,
    Loader2,
    PanelLeftClose,
    PanelRightClose,
    PanelLeft,
    PanelRight,
    Sparkles,
    SlidersHorizontal,
    ImageIcon,
    Lock,
    Video,
    HelpCircle,
    Mic,
    Star,
    Dices,
    X,
    Download,
    EyeOff,
    AudioLines,
    RotateCcw,
    ChevronLeft,
    Globe,
    ExternalLink,
    Music,
    AlertCircle,
    Brain,
    LayoutGrid,
} from "lucide-react";
import {ChangelogModal} from "@/components/chat/changelog-modal";
import {Tooltip, TooltipContent, TooltipTrigger} from "@/components/ui/tooltip";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {ConversationTabs, Tab} from "./conversation-tabs";
import {MessageContent} from "./message-content";
import {MessageInput, AttachedFile, PreselectedImage} from "./message-input";
import {GenerationsGallery} from "./generations-gallery";
import {VideoSettings} from "./video-settings";
import {ImageSettings, ImagenAspectRatio, ImagenResolution} from "./image-settings";
import {VideoInputFrames, ReferenceImage} from "./video-input-frames";
import {VideoDuration, VideoResolution, VideoAspectRatio, VideoGenerationStatus} from "@/types/video";
import {GenerationModeSelector, GenerationMode} from "./generation-mode-selector";
import {GenerationTypeSelector, GenerationType, GenerationTypeBadge} from "./generation-type-selector";
import {ModelSelector, ProjectModel as ConfigModel} from "./quality-selector";
import {ReasoningSelector, ThinkingLevel} from "./reasoning-selector";
import {DeploymentBanner} from "./deployment-banner";
import {CreateProjectDialog} from "./create-project-dialog";
import {CreditBadge} from "./credit-badge";
import ClientProductionProjects from "./client-production-projects";
import ClientProductionSection from "@/components/dashboard/client-production-section";
import { PRODUCTION_ENABLED } from "@/lib/production/feature-flag";
import {ImageModelSelector} from "./image-model-selector";
import {AudioSettings} from "./audio-settings";
import {MusicSettings} from "./music-settings";
import {MusicPlayer} from "./music-player";
import {TTSComposer} from "./tts-composer";
import {TopazStudio} from "./topaz-studio";
import {TopazStudioVideo} from "./topaz-studio-video";
import {AudioGenerationHistory, AudioRestoreData} from "./audio-generation-history";
import {isRemoteGenerating} from "./remote-generating";
import {AudioVoiceId, AudioOutputFormat, AudioSpeakerConfig, AudioGenerationStatus, AudioVoiceConfig} from "@/types/audio";
import {type MusicGenerationSettings, type MusicGenerationStatus, DEFAULT_MUSIC_SETTINGS} from "@/types/music";
import {useNavigation, generateSlug} from "@/contexts/navigation-context";
import {FullModeWorkspace} from "./full-mode-workspace";
import {CanvasWorkspace} from "@/components/canvas/canvas-workspace";
import { supportsTextThinking } from "@/lib/text-thinking";
import { isNanoBananaModelId } from "@/lib/image-model-family";
import {TopNav} from "@/components/studio/top-nav";
import {HomeView} from "@/components/studio/home-view";
import {ClientView} from "@/components/studio/client-view";
import {ProjectView} from "@/components/studio/project-view";
import type {CreateRequest, HomeScreen, RecentWork, StudioProject} from "@/components/studio/types";
import { screenIsBusy, useScreenRequests, useViewPresence } from "@/components/studio/view-presence";
import { ResultViewer, type ResultTarget } from "@/components/studio/result-viewer";
import type { ScreenRequest } from "@/lib/mcp/screen";

// Helper function to get the icon for a conversation based on its generation type
function getConversationIcon(generationType: string | undefined, className: string) {
    switch (generationType) {
        case "image":
            return <ImageIcon className={className} />;
        case "video":
            return <Video className={className} />;
        case "audio_hd":
            return <AudioLines className={className} />;
        case "audio":
            return <Mic className={className} />;
        case "music":
            return <Music className={className} />;
        case "full":
            return <LayoutGrid className={className} />;
        case "text":
        default:
            return <MessageSquare className={className} />;
    }
}

interface ProjectModel {
    id: number;
    model_id: number;
    model_model_id: string;
    model_display_name: string;
    is_default: boolean;
    supports_image_generation: boolean;
    supports_video_generation: boolean;
    supports_audio_generation: boolean;
    supports_reference_images: boolean;
    system_instruction: string | null;
}

interface ClientItem {
    id: number;
    name: string;
    logo: string | null;
    hidden: boolean;
    default_project_id: number | null;
    project_count: number;
}

interface Project {
    id: number;
    title: string;
    client_id: number | null;
    client_name: string | null;
    client_logo: string | null;
    generation_count: number;
    last_message_at: string | null;
    created_at: string;
    is_personal?: boolean;
    owner_user_id?: number | null;
}

interface FavoriteProject {
    id: number;
    title: string;
    client_id: number | null;
    client_name: string | null;
    client_logo: string | null;
    generation_count: number;
    is_personal?: number;
    created_at: string;
}

interface Message {
    id: number;
    role: "user" | "model";
    content: string;
    content_type?: "text" | "image" | "video" | "audio" | "music" | "mixed" | "error";
    image_url?: string | null;
    images?: { url: string; mime_type: string | null }[];
    is_favorite?: boolean;
    ignore_in_context?: boolean;
    generation_seed?: number | null;
    // Video fields
    video_url?: string | null;
    video_duration?: number | null;
    video_has_audio?: boolean;
    video_aspect_ratio?: string | null;
    isVideoGenerating?: boolean;
    videoProgress?: {
        status: VideoGenerationStatus;
        message: string;
        progress?: number;
    };
    // Audio fields
    audio_url?: string | null;
    audio_duration?: number | null;
    audio_mime_type?: string | null;
    audio_voice_config?: AudioVoiceConfig | AudioSpeakerConfig | null;
    isAudioGenerating?: boolean;
    audioProgress?: {
        status: AudioGenerationStatus;
        message: string;
    };
    // Music fields
    music_url?: string | null;
    music_duration?: number | null;
    music_config?: MusicGenerationSettings | null;
    isMusicGenerating?: boolean;
    musicProgress?: {
        status: MusicGenerationStatus;
        message: string;
        percent?: number;
    };
    // Grounding data from Google Search
    grounding_data?: {
        sources: Array<{ title?: string; uri?: string; domain?: string; imageUri?: string }>;
        searchEntryPointHtml?: string;
        webSearchQueries?: string[];
        imageSearchQueries?: string[];
    } | null;
    // User who created this message
    user_id?: number;
    user_name?: string | null;
    user_image?: string | null;
    user_email?: string | null;
    // Generation status (for DB-persisted placeholders)
    status?: "generating" | "completed" | "error";
    created_at: string;
    thought?: string;
    isStreaming?: boolean;
    isRetrying?: boolean;
}

interface Conversation {
    id: number;
    title: string;
    model_id: number;
    model_display_name: string;
    model_supports_image_generation?: boolean;
    model_supports_video_generation?: boolean;
    model_supports_audio_generation?: boolean;
    model_supports_google_search?: boolean;
    generation_type?: GenerationType;
    project_id: number | null;
    project_title: string | null;
    last_message: string | null;
    message_count: number;
    updated_at: string;
    temperature: number;
    top_p: number;
    top_k: number;
    max_output_tokens: number;
    system_instruction: string | null;
    image_aspect_ratio: string;
    image_size: string;
    // Video settings
    video_duration: number;
    video_resolution: string;
    video_aspect_ratio: string;
    video_audio_enabled: boolean;
    video_negative_prompt: string | null;
    // Audio settings
    audio_voice_id?: AudioVoiceId;
    audio_style_prompt?: string | null;
    audio_multi_speaker?: boolean;
    audio_speaker_config?: AudioSpeakerConfig | null;
    audio_output_format?: AudioOutputFormat;
    isArchived?: boolean;
    owner_name?: string | null;
    owner_image?: string | null;
}

// LocalStorage keys
const STORAGE_KEY_TABS = "nanano_open_tabs";
const STORAGE_KEY_ACTIVE_TAB = "nanano_active_tab";
const STORAGE_KEY_CLIENT = "nanano_selected_client";
const STORAGE_KEY_PROJECT = "nanano_selected_project";

// Unique negative IDs for temp messages to avoid collisions with parallel requests
let _tempIdCounter = -1;
function nextTempId(): number { return _tempIdCounter--; }

export function ChatInterface() {
    const {data: session} = useSession();
    const navigation = useNavigation();
    const [mounted, setMounted] = useState(false);
    const [clients, setClients] = useState<ClientItem[]>([]);
    const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
    const [projectModels, setProjectModels] = useState<ProjectModel[]>([]);
    const [projects, setProjects] = useState<Project[]>([]);
    const [, setFavoriteProjects] = useState<FavoriteProject[]>([]);
    const [favoriteProjectIds, setFavoriteProjectIds] = useState<Set<number>>(new Set());
    const [conversations, setConversations] = useState<Conversation[]>([]);
    const [archivedConversations, setArchivedConversations] = useState<Conversation[]>([]);
    // Todos los proyectos visibles (Inicio, Proyectos y selector del menú).
    const [allProjects, setAllProjects] = useState<StudioProject[]>([]);
    const [allProjectsLoading, setAllProjectsLoading] = useState(true);
    // Pantalla cuando no hay cliente ni proyecto abierto.
    const [homeScreen, setHomeScreen] = useState<HomeScreen>("inicio");
    // Pedido del compositor de Inicio en camino a enviarse (ver el efecto "launch").
    const [launch, setLaunch] = useState<(CreateRequest & { tabId?: number }) | null>(null);
    const launchTries = useRef(0);
    // Trabajo por abrir apenas cargue su proyecto.
    const [pendingWork, setPendingWork] = useState<{ projectId: number; conversationId: number } | null>(null);
    // De qué proyecto son `conversations` y `generationConfig` (cargan aparte).
    const [conversationsProjectId, setConversationsProjectId] = useState<number | null>(null);
    const [configProjectId, setConfigProjectId] = useState<number | null>(null);
    const [loadingArchived, setLoadingArchived] = useState(false);

    // Tab system
    const [openTabs, setOpenTabs] = useState<Tab[]>([]);
    const [activeTabId, setActiveTabId] = useState<number | null>(null);
    const [tabMessages, setTabMessages] = useState<Record<number, Message[]>>({});
    const [tabConversations, setTabConversations] = useState<Record<number, Conversation>>({});
    const tabsRestoredRef = useRef(false);

    const [selectedModelId, setSelectedModelId] = useState<number | null>(null);
    const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [loadingModels, setLoadingModels] = useState(false);
    const [sendingTabs, setSendingTabs] = useState<Record<number, boolean>>({});
    // En teléfono los paneles van encima de la conversación: parten cerrados.
    const [leftSidebarOpen, setLeftSidebarOpen] = useState(() => !isPhone());
    const [rightSidebarOpen, setRightSidebarOpen] = useState(() => !isPhone());
    const [showAdvanced, setShowAdvanced] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const prevMessageCountRef = useRef<number>(0);
    const nextTabId = useRef(1);
    const settingsDebounceTimers = useRef<Record<string, NodeJS.Timeout>>({});

    // Settings state
    const [temperature, setTemperature] = useState(1.0);
    const [topP, setTopP] = useState(0.95);
    const [topK, setTopK] = useState(40);
    const [maxOutputTokens, setMaxOutputTokens] = useState(8192);
    const [systemInstruction, setSystemInstruction] = useState("");

    // Image generation settings
    const [imageAspectRatio, setImageAspectRatio] = useState<string>("16:9");
    const [imageSize, setImageSize] = useState<string>("1K");
    const [imageNegativePrompt, setImageNegativePrompt] = useState("");
    const [numberOfImages, setNumberOfImages] = useState(1);

    // Video generation settings
    const [videoDuration, setVideoDuration] = useState<VideoDuration>(8);
    const [videoResolution, setVideoResolution] = useState<VideoResolution>("720p");
    const [videoAspectRatio, setVideoAspectRatio] = useState<VideoAspectRatio>("16:9");
    const [videoAudioEnabled, setVideoAudioEnabled] = useState(true);
    const [videoNegativePrompt, setVideoNegativePrompt] = useState("");

    // Video input frames
    const [videoFirstFrame, setVideoFirstFrame] = useState<string | null>(null);
    const [videoLastFrame, setVideoLastFrame] = useState<string | null>(null);
    const [videoReferenceImages, setVideoReferenceImages] = useState<ReferenceImage[]>([]);

    // Audio generation settings
    const [audioVoiceId, setAudioVoiceId] = useState<AudioVoiceId>("Kore");
    const [audioStylePrompt, setAudioStylePrompt] = useState("");
    const [audioMultiSpeaker, setAudioMultiSpeaker] = useState(false);
    const [audioSpeakerConfig, setAudioSpeakerConfig] = useState<AudioSpeakerConfig | null>(null);
    const [audioOutputFormat, setAudioOutputFormat] = useState<AudioOutputFormat>("mp3");
    const [audioRestoreData, setAudioRestoreData] = useState<AudioRestoreData | null>(null);
    const [audioTTSEngine, setAudioTTSEngine] = useState<"gemini" | "chirp">("gemini");
    const [audioSpeakingRate, setAudioSpeakingRate] = useState(1.0);
    const [audioLocale, setAudioLocale] = useState("es-US");
    const [audioNumVariations, setAudioNumVariations] = useState(1);

    // Video parallel generation
    const [videoNumVariations, setVideoNumVariations] = useState(1);
    const [veoAvailableSlots, setVeoAvailableSlots] = useState<number | null>(null);

    // Music generation settings
    const [musicSettings, setMusicSettings] = useState<MusicGenerationSettings>({...DEFAULT_MUSIC_SETTINGS});

    // Generation mode (for video models that can also generate images)
    const [generationMode, setGenerationMode] = useState<GenerationMode>("video");
    const [imageModelIdForGeneration, setImageModelIdForGeneration] = useState<number | null>(null);

    // Selected images from conversation (for use as attachments)
    const [selectedConversationImages, setSelectedConversationImages] = useState<string[]>([]);
    // Selected assets for Kling (images + videos from conversation)
    const [selectedKlingAssets, setSelectedKlingAssets] = useState<Array<{ url: string; type: "image" | "video" }>>([]);
    // Track Kling full asset list (from MessageInput) for dynamic limits and voice bindings
    const [klingAssetList, setKlingAssetList] = useState<Array<{ assetId: string; type: string; label: string }>>([]);
    // Kling per-asset voice bindings: assetId → voice audio
    const [klingVoiceBindings, setKlingVoiceBindings] = useState<Record<string, { dataUrl: string; name: string; duration: number }>>({});

    // Project system instruction
    const [useProjectSystemInstruction, setUseProjectSystemInstruction] = useState(true);

    // Google Search grounding
    const [googleSearchEnabled, setGoogleSearchEnabled] = useState(false);
    const [googleImageSearchEnabled, setGoogleImageSearchEnabled] = useState(false);

    // Calculator access
    const [hasCalculatorAccess, setHasCalculatorAccess] = useState(false);

    // Changelog
    const [pendingChangelog, setPendingChangelog] = useState<{id: number; version: string; title: string; content: string; image_url: string | null} | null>(null);

    // Usage tracking (new format with quality tiers)
    const [projectUsage, setProjectUsage] = useState<{
        text: { normal: { used: number; limit: number; unlimited: boolean }; hq: { used: number; limit: number; unlimited: boolean } };
        image: { normal: { used: number; limit: number; unlimited: boolean }; hq: { used: number; limit: number; unlimited: boolean } };
        video: { normal: { used: number; limit: number; unlimited: boolean }; hq: { used: number; limit: number; unlimited: boolean } };
        audio: { normal: { used: number; limit: number; unlimited: boolean }; hq: { used: number; limit: number; unlimited: boolean } };
        music: { normal: { used: number; limit: number; unlimited: boolean }; hq: { used: number; limit: number; unlimited: boolean } };
    } | null>(null);

    // Project stats (for gallery count)
    const [projectStats, setProjectStats] = useState<{
        totalImages: number;
        totalVideos: number;
    } | null>(null);

    // Selected seed for next generation (reuse from previous generation)
    const [selectedSeed, setSelectedSeed] = useState<number | null>(null);
    const [seedPrompt, setSeedPrompt] = useState<string | null>(null);
    const [reusePrompt, setReusePrompt] = useState<string | null>(null);
    const [reuseImages, setReuseImages] = useState<string[]>([]);

    // Generation config per type (from project)
    interface GenerationConfigItem {
        generation_type: GenerationType;
        is_enabled: boolean;
        models: ConfigModel[];
    }
    const [generationConfig, setGenerationConfig] = useState<GenerationConfigItem[]>([]);

    // Selected model for generation (from project config) — per-tab
    const [tabSelectedModelId, setTabSelectedModelId] = useState<Record<number, number | null>>({});
    const selectedConfigModelId = activeTabId ? (tabSelectedModelId[activeTabId] ?? null) : null;
    const setSelectedConfigModelId = (id: number | null) => {
        if (activeTabId) {
            setTabSelectedModelId(prev => ({ ...prev, [activeTabId]: id }));
        }
    };

    // Thinking/reasoning level for models that support it
    const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>("none");
    const [showThoughts, setShowThoughts] = useState(false);

    // Generation type for new conversations
    const [newConversationType, setNewConversationType] = useState<GenerationType>("text");
    const [showNewConversationModal, setShowNewConversationModal] = useState(false);
    // Diálogo de crear proyecto: se abre desde la opción "Crear proyecto…" del
    // selector de proyectos del sidebar y desde el botón de la vista de cliente.
    const [createProjectOpen, setCreateProjectOpen] = useState(false);
    const canCreateProjects = session?.user?.role === "admin" || !!session?.user?.canCreateProjects;

    // Solo admin puede crear conversaciones de tipo "texto". Si un no-admin abre
    // el modal con "text" preseleccionado (default o auto-select), lo movemos al
    // primer tipo creable disponible para que el selector y el botón Crear sean
    // coherentes con la opción oculta.
    // Dep por valor (rol), no por identidad de `session`: next-auth entrega un
    // objeto nuevo en cada revalidación (foco de ventana) y eso re-corría el
    // efecto sin motivo.
    const sessionRole = session?.user?.role;
    useEffect(() => {
        if (!showNewConversationModal) return;
        if (sessionRole === "admin" || newConversationType !== "text") return;
        const fallback = generationConfig.find(
            (c) => c.is_enabled && c.models.length > 0 && c.generation_type !== "text"
        );
        if (fallback) setNewConversationType(fallback.generation_type);
    }, [showNewConversationModal, generationConfig, sessionRole, newConversationType]);

    // Image viewer modal
    const [viewingImageMessage, setViewingImageMessage] = useState<Message | null>(null);
    const [viewingImageDimensions, setViewingImageDimensions] = useState<{ width: number; height: number } | null>(null);
    const [showTopazStudio, setShowTopazStudio] = useState(false);

    // Video viewer modal
    const [viewingVideoMessage, setViewingVideoMessage] = useState<Message | null>(null);
    const [showTopazVideoStudio, setShowTopazVideoStudio] = useState(false);

    // Get current tab's conversation and messages
    const activeTab = openTabs.find((t) => t.id === activeTabId);
    const currentConversation = activeTab ? tabConversations[activeTab.id] : null;
    const messages = activeTab ? tabMessages[activeTab.id] || [] : [];
    const isSending = activeTab ? sendingTabs[activeTab.id] || false : false;

    // Get configs for different types
    const videoTypeConfig = generationConfig.find(c => c.generation_type === "video");
    const imageTypeConfig = generationConfig.find(c => c.generation_type === "image");

    // Helper to get the selected model from a config item
    const getSelectedModel = (config: GenerationConfigItem | null | undefined): ConfigModel | null => {
        if (!config || config.models.length === 0) return null;
        return config.models.find(m => m.id === selectedConfigModelId)
            || config.models.find(m => m.is_default)
            || config.models[0];
    };

    // Determine video provider
    const activeVideoModel = getSelectedModel(videoTypeConfig);
    const isXaiVideoProvider = activeVideoModel?.api_backend === "xai";
    const isKlingVideoProvider = activeVideoModel?.api_backend === "kling" || activeVideoModel?.model_id?.includes("kling-v3-omni") || activeVideoModel?.model_id === "kling-v2-6";
    const isKlingV26 = activeVideoModel?.model_id === "kling-v2-6";
    // Gemini Omni: solo por api_backend (model_id con "omni" chocaría con kling-v3-omni)
    const isOmniVideoProvider = activeVideoModel?.api_backend === "omni";
    // OpenRouter Seedance (2.5 / 2.0-fast)
    const isSeedanceVideoProvider = activeVideoModel?.api_backend === "openrouter";
    const seedanceMaxReferences = isSeedanceVideoProvider ? getOpenRouterModelCaps(activeVideoModel?.model_id ?? "").maxReferenceImages : 3;

    // Kling dynamic limits: max 7 images without video input, max 4 with video input, max 1 video
    const klingHasVideoInput = klingAssetList.some(a => a.type === "video") || selectedKlingAssets.some(a => a.type === "video");
    const klingMaxAssets = klingHasVideoInput ? 5 : 7; // 4 images + 1 video = 5 total, or 7 images only
    // Image assets for voice binding UI
    const klingImageAssets = klingAssetList.filter(a => a.type === "image");

    // UI mode helpers based on conversation generation_type
    // Default to text if generation_type is null/undefined (for legacy conversations)
    const isTextConversation = !currentConversation?.generation_type || currentConversation?.generation_type === "text";
    const isImageConversation = currentConversation?.generation_type === "image";
    const isVideoConversation = currentConversation?.generation_type === "video";
    const isAudioConversation = currentConversation?.generation_type === "audio" || currentConversation?.generation_type === "audio_hd";
    const isMusicConversation = currentConversation?.generation_type === "music";
    const isFullConversation = currentConversation?.generation_type === "full";
    const isCanvasConversation = currentConversation?.generation_type === "canvas";

    // Get current model based on conversation type, generation mode, and quality tier
    // For video conversations in image mode, use the image model
    const currentTypeConfig = (() => {
        if (isVideoConversation && generationMode === "image") {
            return imageTypeConfig;
        }
        return currentConversation?.generation_type
            ? generationConfig.find(c => c.generation_type === currentConversation.generation_type)
            : null;
    })();

    const currentSelectedModel = getSelectedModel(currentTypeConfig);
    const currentModelInfo = currentSelectedModel
        ? { id: currentSelectedModel.id, name: currentSelectedModel.display_name }
        : null;

    // Check if image models are available for video conversations
    const hasImageModelsForVideo = imageTypeConfig && imageTypeConfig.models.length > 0;

    // Get the current image model ID string
    const currentImageModelId = getSelectedModel(imageTypeConfig)?.model_id || "";

    // Check if the current image model uses dedicated image generation endpoint (Imagen 4, Grok, or Kling)
    const isImagen4Model = currentImageModelId.includes("imagen-4") || currentImageModelId.includes("grok-imagine-image") || currentImageModelId.includes("kling-omni-image");

    // Gemini native models that support multi-image via parallel requests
    const supportsMultiImage = (() => {
        const imageModel = getSelectedModel(imageTypeConfig);
        if (!imageModel) return false;
        // All Gemini native image generation models support parallel generation
        return isNanoBananaModelId(imageModel.model_id);
    })();

    // Check if the current text model supports thinking/reasoning
    const supportsThinking = (() => {
        const textConfig = generationConfig.find(c => c.generation_type === "text");
        const model = getSelectedModel(textConfig);
        if (!model) return false;
        return supportsTextThinking(model.model_id);
    })();

    // Check if the current model supports Google Search grounding
    const supportsGoogleSearch = (() => {
        const convType = currentConversation?.generation_type || "text";
        const config = generationConfig.find(c => c.generation_type === convType)
            || generationConfig.find(c => c.generation_type === "text");
        const model = getSelectedModel(config);
        if (model) {
            return model.supports_google_search;
        }
        return currentConversation?.model_supports_google_search ?? false;
    })();

    // Mark component as mounted for hydration
    useEffect(() => {
        setMounted(true);
    }, []);

    // Full (estudio) colapsa ambos sidebars; canvas solo el derecho (el menú
    // izquierdo queda como lo dejó el usuario).
    useEffect(() => {
        if (isFullConversation) setLeftSidebarOpen(false);
        if (isFullConversation || isCanvasConversation) setRightSidebarOpen(false);
    }, [isFullConversation, isCanvasConversation]);

    // Fetch pending changelog on mount
    useEffect(() => {
        fetch("/api/changelog/latest")
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data?.changelog) setPendingChangelog(data.changelog);
            })
            .catch(() => {});
    }, []);

    // Load from localStorage on mount (only if URL has a slug to restore)
    useEffect(() => {
        // If URL is root "/", don't auto-load from localStorage - show client selection
        if (typeof window !== 'undefined' && window.location.pathname === '/') return;

        // Si la URL trae cualquier ruta (siempre incluye clientSlug en parts[0]),
        // los effects de URL seleccionan cliente/proyecto. Leemos la URL directo:
        // en el primer mount navigation.initialState aún es null porque los effects
        // del hijo corren ANTES del init effect del NavigationProvider padre, así
        // que confiar en initialState dejaba colar el restore desde localStorage y
        // este peleaba con la URL -> el selector de proyecto oscilaba sin fin en
        // deep-links directos (al re-entrar in-app este effect no re-corre y por eso
        // se veía bien).
        if (window.location.pathname.split('/').filter(Boolean).length > 0) return;

        const savedClient = localStorage.getItem(STORAGE_KEY_CLIENT);
        if (savedClient) {
            setSelectedClientId(Number(savedClient));
        }
        const savedProject = localStorage.getItem(STORAGE_KEY_PROJECT);
        if (savedProject) {
            setSelectedProjectId(Number(savedProject));
        }
    }, [navigation.initialState]);

    // Select client+project from URL slugs for deep linking
    const fromUrlHandled = useRef(false);
    useEffect(() => {
        if (fromUrlHandled.current) return;
        if (!navigation.initialState?.clientSlug || clients.length === 0) return;

        // Find client with matching slug
        const clientSlug = navigation.initialState.clientSlug;
        const matchingClient = clients.find(c => generateSlug(c.name) === clientSlug);

        if (matchingClient) {
            setSelectedClientId(matchingClient.id);

            // If also has project slug, wait for projects to load
            if (navigation.initialState.projectSlug && projects.length > 0) {
                const projectSlug = navigation.initialState.projectSlug;
                const matchingProject = projects.find(p => generateSlug(p.title) === projectSlug);
                if (matchingProject) {
                    fromUrlHandled.current = true;
                    setSelectedProjectId(matchingProject.id);
                }
            } else if (!navigation.initialState.projectSlug) {
                fromUrlHandled.current = true;
            }
        }
    }, [navigation.initialState, clients, projects]);

    // Save client to localStorage
    useEffect(() => {
        if (selectedClientId) {
            localStorage.setItem(STORAGE_KEY_CLIENT, String(selectedClientId));
        } else {
            localStorage.removeItem(STORAGE_KEY_CLIENT);
        }
    }, [selectedClientId]);

    // Save project to localStorage
    useEffect(() => {
        if (selectedProjectId) {
            localStorage.setItem(STORAGE_KEY_PROJECT, String(selectedProjectId));
        } else {
            localStorage.removeItem(STORAGE_KEY_PROJECT);
        }
    }, [selectedProjectId]);

    // Update navigation clientSlug when client changes
    useEffect(() => {
        if (selectedClientId && clients.length > 0) {
            const client = clients.find(c => c.id === selectedClientId);
            if (client) {
                const newSlug = generateSlug(client.name);
                if (navigation.clientSlug !== newSlug) {
                    navigation.setClientSlug(newSlug);
                }
            }
        } else if (
            !selectedClientId &&
            navigation.clientSlug &&
            // En un deep-link (/cliente) el cliente todavía no está seleccionado
            // porque los clientes no cargaron: no borrar la URL hasta que el
            // effect "from URL" la haya procesado. Si no, /puerto → "/".
            (fromUrlHandled.current || !navigation.initialState?.clientSlug)
        ) {
            navigation.setClientSlug(null);
        }
    }, [selectedClientId, clients, navigation.clientSlug, navigation.setClientSlug, navigation.initialState]);

    // Update navigation projectSlug when project changes
    const projectOpened = useRef(false);
    useEffect(() => {
        if (selectedProjectId) projectOpened.current = true;
        if (selectedProjectId && projects.length > 0) {
            const project = projects.find(p => p.id === selectedProjectId);
            if (project) {
                const newSlug = generateSlug(project.title);
                if (navigation.projectSlug !== newSlug) {
                    navigation.setProjectSlug(newSlug);
                }
            }
        } else if (
            !selectedProjectId &&
            navigation.projectSlug &&
            // No borrar la URL de un deep link antes de que se abra su proyecto.
            (projectOpened.current || !navigation.initialState?.projectSlug)
        ) {
            navigation.setProjectSlug(null);
        }
    }, [selectedProjectId, projects, navigation.projectSlug, navigation.setProjectSlug, navigation.initialState]);

    // Handle browser back/forward navigation for client changes
    useEffect(() => {
        const unsubscribe = navigation.onClientChange((newSlug) => {
            if (newSlug === null) {
                setSelectedClientId(null);
                setSelectedProjectId(null);
            } else {
                const matchingClient = clients.find(c => generateSlug(c.name) === newSlug);
                if (matchingClient) {
                    setSelectedClientId(matchingClient.id);
                }
            }
        });
        return unsubscribe;
    }, [clients, navigation.onClientChange]);

    // Handle browser back/forward navigation for project changes
    useEffect(() => {
        const unsubscribe = navigation.onProjectChange((newSlug) => {
            if (newSlug === null) {
                setSelectedProjectId(null);
            } else {
                // Desde Inicio `projects` (los del cliente abierto) está vacío: se
                // busca entre todos, con el cliente que trae la URL.
                const clientSlug = window.location.pathname.split("/")[1];
                const matchingProject = projects.find(p => generateSlug(p.title) === newSlug)
                    ?? allProjects.find(p => generateSlug(p.title) === newSlug && generateSlug(p.client_name ?? "") === clientSlug);
                if (matchingProject) {
                    setSelectedProjectId(matchingProject.id);
                }
            }
        });
        return unsubscribe;
    }, [projects, allProjects, navigation.onProjectChange]);

    // Handle deep linking - open gallery or conversation based on URL
    const deepLinkHandled = useRef(false);
    useEffect(() => {
        // Only handle once per page load
        if (deepLinkHandled.current) return;
        if (!navigation.initialState || !selectedProjectId) {
            console.log("[DeepLink] Waiting...", { hasInitialState: !!navigation.initialState, selectedProjectId, type: navigation.initialState?.type });
            return;
        }

        const { type, id } = navigation.initialState;
        console.log("[DeepLink] Handling:", { type, id, selectedProjectId });
        if (type === 'gallery' || type === 'generation' || type === 'topaz') {
            // Open gallery tab without pushing navigation (we're already at the URL)
            // Generation/topaz modals will be handled by generations-gallery
            deepLinkHandled.current = true;
            handleOpenGallery(true);
        } else if (type === 'conversation' && id && conversations.length > 0) {
            // Find and open conversation
            const conv = conversations.find(c => c.id === id);
            if (conv) {
                deepLinkHandled.current = true;
                openConversationInTab(conv, true);
            }
        }
    }, [navigation.initialState, selectedProjectId, conversations]);

    // Register navigation layer for image viewer modal
    const imageViewerLayerRegistered = useRef(false);
    useEffect(() => {
        if (viewingImageMessage && !imageViewerLayerRegistered.current) {
            // Register layer so Escape closes the image viewer, not the conversation
            navigation.registerLayer(() => {
                setViewingImageMessage(null);
                setViewingImageDimensions(null);
            });
            imageViewerLayerRegistered.current = true;
        } else if (!viewingImageMessage && imageViewerLayerRegistered.current) {
            imageViewerLayerRegistered.current = false;
        }
    }, [viewingImageMessage, navigation]);

    // Register navigation layer for video viewer modal
    const videoViewerLayerRegistered = useRef(false);
    useEffect(() => {
        if (viewingVideoMessage && !videoViewerLayerRegistered.current) {
            navigation.registerLayer(() => {
                setViewingVideoMessage(null);
                setShowTopazVideoStudio(false);
            });
            videoViewerLayerRegistered.current = true;
        } else if (!viewingVideoMessage && videoViewerLayerRegistered.current) {
            videoViewerLayerRegistered.current = false;
        }
    }, [viewingVideoMessage, navigation]);

    // Auto-select first image model when switching to image mode
    useEffect(() => {
        if (generationMode === "image" && !imageModelIdForGeneration) {
            const imageModels = projectModels.filter(m => m.supports_image_generation);
            if (imageModels.length > 0) {
                setImageModelIdForGeneration(imageModels[0].model_id);
            }
        }
    }, [generationMode, projectModels, imageModelIdForGeneration]);

    // Reset audio settings when switching to a TTS model
    useEffect(() => {
        setAudioMultiSpeaker(false);
    }, [selectedModelId]);

    // Poll VEO available slots when in video conversation with VEO provider
    const isVeoProvider = isVideoConversation && generationMode === "video" && !isKlingVideoProvider && !isXaiVideoProvider && !isOmniVideoProvider && !isSeedanceVideoProvider;
    useEffect(() => {
        if (!isVeoProvider) {
            setVeoAvailableSlots(null);
            return;
        }
        const fetchSlots = async () => {
            try {
                const res = await fetch("/api/veo-slots");
                if (res.ok) {
                    const data = await res.json();
                    setVeoAvailableSlots(data.available);
                    // Auto-reduce selection if current exceeds available
                    if (data.available > 0 && videoNumVariations > data.available) {
                        setVideoNumVariations(data.available);
                    }
                }
            } catch { /* ignore */ }
        };
        fetchSlots();
        const interval = setInterval(fetchSlots, 10000); // Poll every 10s
        return () => clearInterval(interval);
    }, [isVeoProvider]);

    // Restore tabs from localStorage after conversations are loaded
    useEffect(() => {
        if (tabsRestoredRef.current) return;
        if (conversations.length > 0 && openTabs.length === 0) {
            tabsRestoredRef.current = true;
            const savedTabs = localStorage.getItem(STORAGE_KEY_TABS);

            if (savedTabs) {
                try {
                    const tabIds: number[] = JSON.parse(savedTabs);
                    const restoredTabs: Tab[] = [];
                    const restoredConversations: Record<number, Conversation> = {};

                    tabIds.forEach((convId) => {
                        const conv = conversations.find((c) => c.id === convId);
                        if (conv) {
                            const tabId = nextTabId.current++;
                            restoredTabs.push({
                                id: tabId,
                                conversationId: convId,
                                title: conv.title,
                                isLoading: false,
                            });
                            restoredConversations[tabId] = conv;
                            // Fetch messages for this tab
                            fetchMessagesForTab(tabId, convId);
                        }
                    });

                    // Se reabren sin activarlas: al entrar a un proyecto se ve su
                    // pantalla. La de la URL la activa el deep link, que puede
                    // haberla abierto en esta misma pasada (por eso se fusiona).
                    setOpenTabs((prev) => {
                        const already = new Set(prev.map((t) => t.conversationId));
                        return [...restoredTabs.filter((t) => !already.has(t.conversationId)), ...prev];
                    });
                    setTabConversations((prev) => ({...restoredConversations, ...prev}));
                } catch (e) {
                    console.error("Error restoring tabs:", e);
                }
            }
        }
    }, [conversations]);

    // Save tabs to localStorage when they change
    useEffect(() => {
        if (openTabs.length > 0) {
            const tabConvIds = openTabs.map((t) => t.conversationId);
            localStorage.setItem(STORAGE_KEY_TABS, JSON.stringify(tabConvIds));

            if (activeTabId) {
                const activeTab = openTabs.find((t) => t.id === activeTabId);
                if (activeTab) {
                    localStorage.setItem(STORAGE_KEY_ACTIVE_TAB, String(activeTab.conversationId));
                }
            }
        } else {
            localStorage.removeItem(STORAGE_KEY_TABS);
            localStorage.removeItem(STORAGE_KEY_ACTIVE_TAB);
        }
    }, [openTabs, activeTabId]);

    const fetchProjectModels = useCallback(async (projectId: number) => {
        setLoadingModels(true);
        try {
            const res = await fetch(`/api/projects/${projectId}/models`);
            if (res.ok) {
                const data: ProjectModel[] = await res.json();
                setProjectModels(data);
                const defaultModel = data.find((m) => m.is_default);
                if (defaultModel) {
                    setSelectedModelId(defaultModel.model_id);
                } else if (data.length > 0) {
                    setSelectedModelId(data[0].model_id);
                } else {
                    setSelectedModelId(null);
                }
            }
        } catch (err) {
            console.error("Error fetching project models:", err);
        } finally {
            setLoadingModels(false);
        }
    }, []);

    const fetchClients = useCallback(async () => {
        try {
            const res = await fetch("/api/clients");
            if (res.ok) {
                const data = await res.json();
                setClients(data.sort((a: ClientItem, b: ClientItem) => a.name.localeCompare(b.name)));
            }
        } catch (err) {
            console.error("Error fetching clients:", err);
        }
    }, []);

    const fetchFavoriteProjects = useCallback(async () => {
        try {
            const res = await fetch("/api/projects/favorites");
            if (res.ok) {
                const data: FavoriteProject[] = await res.json();
                setFavoriteProjects(data);
                setFavoriteProjectIds(new Set(data.map(p => p.id)));
            }
        } catch (err) {
            console.error("Error fetching favorite projects:", err);
        }
    }, []);

    const toggleProjectFavorite = useCallback(async (projectId: number) => {
        try {
            const res = await fetch(`/api/projects/${projectId}/favorite`, { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                setFavoriteProjectIds(prev => {
                    const next = new Set(prev);
                    if (data.is_favorite) {
                        next.add(projectId);
                    } else {
                        next.delete(projectId);
                    }
                    return next;
                });
                // Refresh full favorite projects list
                fetchFavoriteProjects();
            }
        } catch (err) {
            console.error("Error toggling project favorite:", err);
        }
    }, [fetchFavoriteProjects]);

    const fetchProjects = useCallback(async (clientId?: number) => {
        try {
            const cid = clientId || selectedClientId;
            if (!cid) {
                setProjects([]);
                return;
            }
            const res = await fetch(`/api/projects?client_id=${cid}`);
            if (res.ok) {
                const data = await res.json();
                setProjects(data);
            }
        } catch (err) {
            console.error("Error fetching projects:", err);
        }
    }, [selectedClientId]);

    const fetchAllProjects = useCallback(async () => {
        try {
            const res = await fetch("/api/projects");
            if (res.ok) setAllProjects(await res.json());
        } catch (err) {
            console.error("Error fetching all projects:", err);
        } finally {
            setAllProjectsLoading(false);
        }
    }, []);

    const fetchProjectUsage = useCallback(async (projectId: number) => {
        try {
            const res = await fetch(`/api/projects/${projectId}/usage`);
            if (res.ok) {
                const data = await res.json();
                setProjectUsage(data);
            } else {
                setProjectUsage(null);
            }
        } catch (err) {
            console.error("Error fetching project usage:", err);
            setProjectUsage(null);
        }
    }, []);

    const fetchProjectStats = useCallback(async (projectId: number) => {
        try {
            const res = await fetch(`/api/projects/${projectId}/stats`);
            if (res.ok) {
                const data = await res.json();
                setProjectStats({
                    totalImages: data.totalImages || 0,
                    totalVideos: data.totalVideos || 0,
                });
            } else {
                setProjectStats(null);
            }
        } catch (err) {
            console.error("Error fetching project stats:", err);
            setProjectStats(null);
        }
    }, []);

    const fetchGenerationConfig = useCallback(async (projectId: number) => {
        try {
            const res = await fetch(`/api/projects/${projectId}/generation-config`);
            if (res.ok) {
                const data = await res.json();
                // Transform object response to array format
                const types: ("text" | "image" | "video" | "audio" | "music")[] = ["text", "image", "video", "audio", "music"];
                const configArray: GenerationConfigItem[] = types.map((type) => ({
                    generation_type: type as GenerationType,
                    is_enabled: data[type]?.enabled ?? false,
                    models: (data[type]?.models ?? []) as ConfigModel[],
                }));

                // If audio has a chirp-backend model, split it into separate "audio_hd" type
                const audioConfig = data["audio"];
                const chirpModel = audioConfig?.models?.find((m: ConfigModel) => m.api_backend === "chirp");
                if (chirpModel) {
                    // Remove chirp model from regular audio config
                    const audioEntry = configArray.find(c => c.generation_type === "audio");
                    if (audioEntry) {
                        audioEntry.models = audioEntry.models.filter(m => m.api_backend !== "chirp");
                    }
                    // Add "audio_hd" as a virtual generation type with only the chirp model
                    configArray.push({
                        generation_type: "audio_hd",
                        is_enabled: audioConfig.enabled ?? false,
                        models: [chirpModel],
                    });
                }

                // Synthesize "full" (Estudio) type when both image AND video are enabled
                const imgConfig = configArray.find(c => c.generation_type === "image");
                const vidConfig = configArray.find(c => c.generation_type === "video");
                if (imgConfig?.is_enabled && imgConfig.models.length > 0 && vidConfig?.is_enabled && vidConfig.models.length > 0) {
                    configArray.push({
                        generation_type: "full" as GenerationType,
                        is_enabled: true,
                        models: [...imgConfig.models, ...vidConfig.models],
                    });
                }

                // Synthesize "canvas" type when text, image AND video are enabled
                // Canvas only supports Gemini models (exclude xai, kling, grok, etc.)
                const txtConfig = configArray.find(c => c.generation_type === "text");
                const isGeminiModel = (m: ConfigModel) => !m.api_backend || m.api_backend === "gemini" || m.api_backend === "vertex";
                const canvasTxtModels = txtConfig?.is_enabled ? txtConfig.models.filter(isGeminiModel) : [];
                const canvasImgModels = imgConfig?.is_enabled ? imgConfig.models.filter(isGeminiModel) : [];
                const canvasVidModels = vidConfig?.is_enabled ? vidConfig.models.filter(isGeminiModel) : [];
                if (canvasTxtModels.length > 0 && canvasImgModels.length > 0 && canvasVidModels.length > 0) {
                    configArray.push({
                        generation_type: "canvas" as GenerationType,
                        is_enabled: true,
                        models: [...canvasTxtModels, ...canvasImgModels, ...canvasVidModels],
                    });
                }

                setGenerationConfig(configArray);
                setConfigProjectId(projectId);
                // Auto-select default type: prefer "full" (Estudio) if available, otherwise first enabled
                const fullConfig = configArray.find((c) => c.generation_type === "full" && c.is_enabled);
                const firstEnabled = fullConfig || configArray.find((c) => c.is_enabled);
                if (firstEnabled) {
                    setNewConversationType(firstEnabled.generation_type);
                }
            } else {
                setGenerationConfig([]);
            }
        } catch (err) {
            console.error("Error fetching generation config:", err);
            setGenerationConfig([]);
        }
    }, []);

    const fetchConversations = useCallback(async () => {
        // Solo cargar conversaciones si hay un proyecto seleccionado
        if (!selectedProjectId) {
            setConversations([]);
            setLoadingConversations(false);
            return;
        }

        try {
            const res = await fetch(`/api/conversations?project_id=${selectedProjectId}`);
            if (res.ok) {
                const data = await res.json();
                // Map audio conversations with chirp engine to audio_hd type for UI
                const mapped = data.map((conv: Record<string, unknown>) =>
                    conv.generation_type === "audio" && conv.audio_tts_engine === "chirp"
                        ? { ...conv, generation_type: "audio_hd" }
                        : conv
                );
                setConversations(mapped);
                setConversationsProjectId(selectedProjectId);
            }
        } catch (err) {
            console.error("Error fetching conversations:", err);
        } finally {
            setLoadingConversations(false);
        }
    }, [selectedProjectId]);

    const fetchMessagesForTab = async (tabId: number, conversationId: number, isArchived?: boolean) => {
        try {
            const url = isArchived
                ? `/api/conversations/${conversationId}?archived=true`
                : `/api/conversations/${conversationId}`;
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                setTabMessages((prev) => ({...prev, [tabId]: data.messages || []}));
                // Update tab conversation with full details
                setTabConversations((prev) => ({
                    ...prev,
                    [tabId]: {
                        ...prev[tabId],
                        temperature: data.temperature,
                        top_p: data.top_p,
                        top_k: data.top_k,
                        max_output_tokens: data.max_output_tokens,
                        system_instruction: data.system_instruction,
                        model_id: data.model_id,
                        generation_type: data.generation_type === "audio" && data.audio_tts_engine === "chirp" ? "audio_hd" : data.generation_type,
                        image_aspect_ratio: data.image_aspect_ratio || "16:9",
                        image_size: data.image_size || "1K",
                        model_supports_image_generation: data.model_supports_image_generation,
                        model_supports_video_generation: data.model_supports_video_generation,
                        video_duration: data.video_duration || 8,
                        video_resolution: data.video_resolution || "720p",
                        video_aspect_ratio: data.video_aspect_ratio || "16:9",
                        video_audio_enabled: data.video_audio_enabled !== false,
                        video_negative_prompt: data.video_negative_prompt || null,
                        owner_name: data.owner_name || null,
                        owner_image: data.owner_image || null,
                    },
                }));
                // If this is the active tab, update settings
                if (tabId === activeTabId) {
                    setTemperature(data.temperature);
                    setTopP(data.top_p);
                    setTopK(data.top_k);
                    setMaxOutputTokens(data.max_output_tokens);
                    setSystemInstruction(data.system_instruction || "");
                    setSelectedModelId(data.model_id);
                    setImageAspectRatio(data.image_aspect_ratio || "16:9");
                    setImageSize(data.image_size || "1K");
                    // Video settings
                    setVideoDuration(data.video_duration || 8);
                    setVideoResolution(data.video_resolution || "720p");
                    setVideoAspectRatio(data.video_aspect_ratio || "16:9");
                    setVideoAudioEnabled(data.video_audio_enabled !== false);
                    setVideoNegativePrompt(data.video_negative_prompt || "");
                }
            }
        } catch (err) {
            console.error("Error fetching messages:", err);
        }
    };

    // Polling for shared conversations - detect new messages from other users
    const pollConversationIdRef = useRef<number | null>(null);
    useEffect(() => {
        if (activeTabId && tabConversations[activeTabId]?.id) {
            pollConversationIdRef.current = tabConversations[activeTabId].id;
        } else {
            pollConversationIdRef.current = null;
        }
    }, [activeTabId, tabConversations]);

    useEffect(() => {
        // Skip polling for full (estudio) and canvas conversations - they have their own state management
        if (!activeTabId || isFullConversation || isCanvasConversation) return;

        // Skip polling for draft tabs (no real conversation yet)
        const currentConvId = tabConversations[activeTabId]?.id;
        if (!currentConvId) return;

        const pollInterval = setInterval(async () => {
            const conversationId = pollConversationIdRef.current;
            if (!conversationId) {
                return;
            }

            try {
                const res = await fetch(`/api/conversations/${conversationId}`);
                if (!res.ok) return;
                const data = await res.json();
                const serverMessages: Message[] = data.messages || [];

                setTabMessages((prev) => {
                    const currentMessages = prev[activeTabId] || [];
                    // Only update if server has messages not in our local state
                    const localRealIds = new Set(currentMessages.filter(m => m.id > 0).map(m => m.id));
                    const hasNewMessages = serverMessages.some(m => !localRealIds.has(m.id));
                    // Check if any generating messages changed status
                    const hasStatusChanges = serverMessages.some(m => {
                        const local = currentMessages.find(lm => lm.id === m.id);
                        return local && (local.status !== m.status || (local.status === "generating" && m.image_url));
                    });

                    // Un marcador que ya no está: la generación falló o la reemplazó su resultado.
                    const serverIds = new Set(serverMessages.map(m => m.id));
                    const markerGone = currentMessages.some(m => m.id > 0 && m.status === "generating" && !serverIds.has(m.id));

                    if (!hasNewMessages && !hasStatusChanges && !markerGone) return prev;

                    // Merge: keep local temp messages (negative IDs) that are still streaming
                    const streamingTempMessages = currentMessages.filter(m => m.id < 0 && m.isStreaming);
                    const merged = [...serverMessages, ...streamingTempMessages].sort((a, b) => {
                        if (a.id < 0 && b.id < 0) return a.id - b.id;
                        if (a.id < 0) return 1;
                        if (b.id < 0) return -1;
                        // Lo que se está generando va al final, después de su prompt.
                        const pending = Number(a.status === "generating") - Number(b.status === "generating");
                        if (pending !== 0) return pending;
                        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
                    });

                    return { ...prev, [activeTabId]: merged };
                });
            } catch (err) {
                console.error("[Polling] Error:", err);
            }
        }, 5000);

        return () => clearInterval(pollInterval);
    }, [activeTabId]);

    useEffect(() => {
        fetchClients();
        fetchFavoriteProjects();
        fetchAllProjects();
    }, [fetchClients, fetchFavoriteProjects, fetchAllProjects]);

    // Fetch projects when client changes
    useEffect(() => {
        if (selectedClientId) {
            fetchProjects(selectedClientId);
        } else {
            setProjects([]);
        }
    }, [selectedClientId]);

    // Check calculator access
    useEffect(() => {
        const checkCalculatorAccess = async () => {
            try {
                const res = await fetch("/api/me/calculator-access");
                if (res.ok) {
                    const data = await res.json();
                    setHasCalculatorAccess(data.hasAccess);
                }
            } catch (err) {
                console.error("Error checking calculator access:", err);
            }
        };
        checkCalculatorAccess();
    }, []);

    // Select client/project from URL slugs (takes precedence over localStorage)
    useEffect(() => {
        if (clients.length > 0 && navigation.clientSlug) {
            const matchingClient = clients.find(c =>
                generateSlug(c.name) === navigation.clientSlug
            );
            if (matchingClient && matchingClient.id !== selectedClientId) {
                setSelectedClientId(matchingClient.id);
            }
        }
    }, [clients, navigation.clientSlug]);

    useEffect(() => {
        if (projects.length > 0 && navigation.projectSlug) {
            const matchingProject = projects.find(p =>
                generateSlug(p.title) === navigation.projectSlug
            );
            if (matchingProject && matchingProject.id !== selectedProjectId) {
                setSelectedProjectId(matchingProject.id);
            }
        }
    }, [projects, navigation.projectSlug]);

    const prevProjectIdRef = useRef<number | null>(null);
    useEffect(() => {
        if (selectedProjectId) {
            fetchProjectModels(selectedProjectId);
            fetchProjectUsage(selectedProjectId);
            fetchProjectStats(selectedProjectId);
            fetchGenerationConfig(selectedProjectId);
            // Clear tabs when CHANGING project (not on initial load)
            if (prevProjectIdRef.current !== null && prevProjectIdRef.current !== selectedProjectId) {
                setOpenTabs([]);
                setActiveTabId(null);
                setTabMessages({});
                setTabConversations({});
                tabsRestoredRef.current = false;
                // Clear archived conversations
                setArchivedConversations([]);
            }
            prevProjectIdRef.current = selectedProjectId;
            // Reset selected models for all tabs
            setTabSelectedModelId({});
        } else {
            setProjectModels([]);
            setSelectedModelId(null);
            setArchivedConversations([]);
            setProjectUsage(null);
            setProjectStats(null);
            setGenerationConfig([]);
        }
    }, [selectedProjectId, fetchProjectModels, fetchProjectUsage, fetchProjectStats, fetchGenerationConfig]);

    useEffect(() => {
        fetchConversations();
    }, [fetchConversations]);

    // Only scroll to bottom when new messages are added, not when existing messages are updated
    useEffect(() => {
        const currentCount = messages.length;
        if (currentCount > prevMessageCountRef.current) {
            messagesEndRef.current?.scrollIntoView({behavior: "smooth"});
        }
        prevMessageCountRef.current = currentCount;
    }, [messages]);

    // Update settings when switching tabs (only triggered by tab change, not by settings updates)
    const prevActiveTabRef = useRef<number | null>(null);
    useEffect(() => {
        if (activeTabId && tabConversations[activeTabId]) {
            const conv = tabConversations[activeTabId];
            const isTabSwitch = prevActiveTabRef.current !== activeTabId;
            prevActiveTabRef.current = activeTabId;

            if (isTabSwitch) {
                setTemperature(Number(conv.temperature));
                setTopP(Number(conv.top_p));
                setTopK(conv.top_k);
                setMaxOutputTokens(conv.max_output_tokens);
                setSystemInstruction(conv.system_instruction || "");
                setSelectedModelId(conv.model_id);
                setImageAspectRatio(conv.image_aspect_ratio || "16:9");
                setImageSize(conv.image_size || "1K");
                // Video settings
                setVideoDuration((conv.video_duration || 8) as VideoDuration);
                setVideoResolution((conv.video_resolution || "720p") as VideoResolution);
                setVideoAspectRatio((conv.video_aspect_ratio || "16:9") as VideoAspectRatio);
                setVideoAudioEnabled(conv.video_audio_enabled !== false);
                setVideoNegativePrompt(conv.video_negative_prompt || "");
                // Clear video frames when switching tabs
                setVideoFirstFrame(null);
                setVideoLastFrame(null);
                setVideoReferenceImages([]);
                // Reset generation mode and selected images when switching tabs
                setGenerationMode("video");
                setSelectedConversationImages([]);
                // Set engine based on conversation type
                if (conv.generation_type === "audio_hd") {
                    setAudioTTSEngine("chirp");
                    setAudioMultiSpeaker(false);
                } else if (conv.generation_type === "audio") {
                    setAudioTTSEngine("gemini");
                }
                // Google Search - reset to off for each conversation (per-message now)
                setGoogleSearchEnabled(false);
                setGoogleImageSearchEnabled(false);
                // Auto-select model only if this tab doesn't already have one selected
                const typeConf = generationConfig.find(c => c.generation_type === conv.generation_type);
                if (typeConf && typeConf.models.length > 0) {
                    const existingSelection = tabSelectedModelId[activeTabId!];
                    const hasValidSelection = existingSelection && typeConf.models.some(m => m.id === existingSelection);
                    if (!hasValidSelection) {
                        const defaultModel = typeConf.models.find(m => m.is_default) || typeConf.models[0];
                        setSelectedConfigModelId(defaultModel.id);
                    }
                }
            }
        }
    }, [activeTabId, tabConversations, generationConfig]);

    // Auto-set duration to 8 seconds when reference images are added (API requirement)
    useEffect(() => {
        if (videoReferenceImages.length > 0 && videoDuration !== 8) {
            setVideoDuration(8);
        }
    }, [videoReferenceImages.length, videoDuration]);

    // Actualizar settings de una conversación existente
    const updateConversationSettings = async (
        conversationId: number,
        settings: {
            system_instruction?: string;
            temperature?: number;
            top_p?: number;
            top_k?: number;
            max_output_tokens?: number;
            model_id?: number;
            image_aspect_ratio?: string;
            image_size?: string;
            video_duration?: number;
            video_resolution?: string;
            video_aspect_ratio?: string;
            video_audio_enabled?: boolean;
            video_negative_prompt?: string;
            audio_voice_id?: string;
            audio_style_prompt?: string;
            audio_multi_speaker?: boolean;
            audio_speaker_config?: unknown;
            audio_output_format?: string;
            audio_tts_engine?: string;
            audio_speaking_rate?: number;
            audio_locale?: string;
        }
    ) => {
        try {
            const res = await fetch(`/api/conversations/${conversationId}`, {
                method: "PUT",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(settings),
            });

            if (res.ok) {
                // Actualizar el estado local
                setTabConversations((prev) => {
                    const tabId = Object.keys(prev).find(
                        (key) => prev[Number(key)]?.id === conversationId
                    );
                    if (tabId) {
                        return {
                            ...prev,
                            [tabId]: {...prev[Number(tabId)], ...settings},
                        };
                    }
                    return prev;
                });
                return true;
            }
        } catch (err) {
            console.error("Error updating conversation:", err);
        }
        return false;
    };

    // Manejar cambio de modelo (requiere confirmación si hay mensajes)
    const handleModelChange = async (newModelId: number) => {
        const newModel = projectModels.find(m => m.model_id === newModelId);

        if (!currentConversation) {
            setSelectedModelId(newModelId);
            return;
        }

        const hasMessages = messages.length > 0;

        if (hasMessages) {
            const confirmed = window.confirm(
                "Cambiar el modelo iniciará una nueva conversación. ¿Deseas continuar?"
            );
            if (confirmed) {
                // Crear nueva conversación con el nuevo modelo (pasar directamente)
                handleNewTab(newModelId);
            }
            // Si no confirma, no hacer nada (mantener modelo actual)
        } else {
            // Sin mensajes, permitir cambio directo
            setSelectedModelId(newModelId);

            // Si es una conversación draft (no guardada en BD), solo actualizar el estado local
            if (activeTab?.isDraft || currentConversation.id === 0) {
                setTabConversations(prev => ({
                    ...prev,
                    [activeTabId!]: {
                        ...prev[activeTabId!],
                        model_id: newModelId,
                        model_display_name: newModel?.model_display_name || "",
                        model_supports_image_generation: newModel?.supports_image_generation,
                        model_supports_video_generation: newModel?.supports_video_generation,
                    }
                }));
            } else {
                // Conversación existente en BD, actualizar
                await updateConversationSettings(currentConversation.id, {model_id: newModelId});
            }
        }
    };

    // Manejar cambios de settings (excepto modelo)
    const handleSettingChange = async (
        setting: "system_instruction" | "temperature" | "top_p" | "top_k" | "max_output_tokens" | "image_aspect_ratio" | "image_size" | "video_duration" | "video_resolution" | "video_aspect_ratio" | "video_audio_enabled" | "video_negative_prompt" | "audio_voice_id" | "audio_style_prompt" | "audio_multi_speaker" | "audio_speaker_config" | "audio_output_format" | "audio_tts_engine" | "audio_speaking_rate" | "audio_locale",
        value: string | number | boolean | AudioSpeakerConfig | null
    ) => {
        // Actualizar estado local inmediatamente
        switch (setting) {
            case "system_instruction":
                setSystemInstruction(value as string);
                break;
            case "temperature":
                setTemperature(value as number);
                break;
            case "top_p":
                setTopP(value as number);
                break;
            case "top_k":
                setTopK(value as number);
                break;
            case "max_output_tokens":
                setMaxOutputTokens(value as number);
                break;
            case "image_aspect_ratio":
                setImageAspectRatio(value as string);
                break;
            case "image_size":
                setImageSize(value as string);
                break;
            case "video_duration":
                setVideoDuration(value as VideoDuration);
                break;
            case "video_resolution":
                setVideoResolution(value as VideoResolution);
                break;
            case "video_aspect_ratio":
                setVideoAspectRatio(value as VideoAspectRatio);
                break;
            case "video_audio_enabled":
                setVideoAudioEnabled(value as boolean);
                break;
            case "video_negative_prompt":
                setVideoNegativePrompt(value as string);
                break;
            case "audio_voice_id":
                setAudioVoiceId(value as AudioVoiceId);
                break;
            case "audio_style_prompt":
                setAudioStylePrompt(value as string);
                break;
            case "audio_multi_speaker":
                setAudioMultiSpeaker(value as boolean);
                break;
            case "audio_speaker_config":
                setAudioSpeakerConfig(value as AudioSpeakerConfig | null);
                break;
            case "audio_output_format":
                setAudioOutputFormat(value as AudioOutputFormat);
                break;
            case "audio_tts_engine":
                setAudioTTSEngine(value as "gemini" | "chirp");
                break;
            case "audio_speaking_rate":
                setAudioSpeakingRate(value as number);
                break;
            case "audio_locale":
                setAudioLocale(value as string);
                break;
        }

        // Si hay conversación activa, guardar en DB (con debounce para evitar PUTs excesivos)
        if (currentConversation) {
            if (settingsDebounceTimers.current[setting]) {
                clearTimeout(settingsDebounceTimers.current[setting]);
            }
            // Texto libre: debounce largo (500ms). Toggles/selects: debounce corto (100ms)
            const textSettings = ["system_instruction", "audio_style_prompt", "video_negative_prompt"];
            const delay = textSettings.includes(setting) ? 500 : 100;
            settingsDebounceTimers.current[setting] = setTimeout(() => {
                updateConversationSettings(currentConversation.id, {[setting]: value});
            }, delay);
        }
    };

    const createNewConversation = async (overrideModelId?: number, generationType?: GenerationType): Promise<Conversation | null> => {
        const modelIdToUse = overrideModelId || selectedModelId;
        if (!selectedProjectId) return null;
        // For the new system, generation_type determines the model, so modelId might be optional
        const typeToUse = generationType || newConversationType;
        // audio_hd is a virtual type — map to "audio" + chirp engine for the API
        const apiGenerationType = typeToUse === "audio_hd" ? "audio" : typeToUse;
        const isCreatingAudioHD = typeToUse === "audio_hd";

        const modelForConversation = modelIdToUse
            ? projectModels.find((m) => m.model_id === modelIdToUse)
            : null;

        try {
            const res = await fetch("/api/conversations", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    model_id: modelIdToUse, // Can be null, API will use generation_config
                    project_id: selectedProjectId,
                    generation_type: apiGenerationType,
                    selected_model_id: selectedConfigModelId,
                    temperature,
                    top_p: topP,
                    top_k: topK,
                    max_output_tokens: maxOutputTokens,
                    system_instruction: systemInstruction || null,
                    image_aspect_ratio: imageAspectRatio,
                    image_size: imageSize,
                    video_duration: videoDuration,
                    video_resolution: videoResolution,
                    video_aspect_ratio: videoAspectRatio,
                    video_audio_enabled: videoAudioEnabled,
                    video_negative_prompt: videoNegativePrompt || null,
                    audio_voice_id: audioVoiceId,
                    audio_style_prompt: audioStylePrompt || null,
                    audio_multi_speaker: isCreatingAudioHD ? false : audioMultiSpeaker,
                    audio_speaker_config: isCreatingAudioHD ? null : audioSpeakerConfig,
                    audio_output_format: audioOutputFormat,
                    ...(isCreatingAudioHD && {
                        audio_tts_engine: "chirp",
                        audio_speaking_rate: audioSpeakingRate,
                        audio_locale: audioLocale,
                    }),
                    // Music settings
                    music_prompts: musicSettings.prompts,
                    music_bpm: musicSettings.bpm,
                    music_density: musicSettings.density,
                    music_brightness: musicSettings.brightness,
                    music_scale: musicSettings.scale,
                    music_guidance: musicSettings.guidance,
                    music_generation_mode: musicSettings.generationMode,
                    music_duration: musicSettings.duration,
                    music_mute_bass: musicSettings.muteBass,
                    music_mute_drums: musicSettings.muteDrums,
                    music_only_bass_and_drums: musicSettings.onlyBassAndDrums,
                }),
            });

            if (res.ok) {
                const data = await res.json();
                fetchConversations();
                // Use model info from API response (which resolves from generation_config)
                const resolvedModelId = data.model_id || modelIdToUse;
                const resolvedModel = projectModels.find((m) => m.model_id === resolvedModelId);
                const newConversation: Conversation = {
                    id: data.id,
                    title: data.title,
                    model_id: resolvedModelId,
                    model_display_name: data.model_display_name || resolvedModel?.model_display_name || "",
                    model_supports_image_generation: resolvedModel?.supports_image_generation,
                    model_supports_video_generation: resolvedModel?.supports_video_generation,
                    model_supports_audio_generation: resolvedModel?.supports_audio_generation,
                    generation_type: isCreatingAudioHD ? "audio_hd" : (data.generation_type || typeToUse),
                    project_id: selectedProjectId,
                    project_title: null,
                    last_message: null,
                    message_count: 0,
                    updated_at: new Date().toISOString(),
                    temperature,
                    top_p: topP,
                    top_k: topK,
                    max_output_tokens: maxOutputTokens,
                    system_instruction: systemInstruction,
                    image_aspect_ratio: imageAspectRatio,
                    image_size: imageSize,
                    video_duration: videoDuration,
                    video_resolution: videoResolution,
                    video_aspect_ratio: videoAspectRatio,
                    video_audio_enabled: videoAudioEnabled,
                    video_negative_prompt: videoNegativePrompt,
                    audio_voice_id: audioVoiceId,
                    audio_style_prompt: audioStylePrompt,
                    audio_multi_speaker: audioMultiSpeaker,
                    audio_speaker_config: audioSpeakerConfig,
                    audio_output_format: audioOutputFormat,
                };
                return newConversation;
            }
        } catch (err) {
            console.error("Error creating conversation:", err);
        }
        return null;
    };

    // Canvas: abrir otro canvas desde un vinculado ("Abrir original", "Vinculado
    // en…") y centrar ese nodo al cargar.
    const [canvasFocus, setCanvasFocus] = useState<{ conversationId: number; nodeId: string } | null>(null);
    const openCanvasById = async (conversationId: number, focusNodeId?: string) => {
        let conv: Conversation | undefined =
            conversations.find((c) => c.id === conversationId) ??
            archivedConversations.find((c) => c.id === conversationId);
        if (!conv) {
            const res = await fetch(`/api/conversations/${conversationId}`).catch(() => null);
            if (!res?.ok) return;
            const json = await res.json();
            delete json.messages;
            conv = json as Conversation;
            if (json.generation_type === "audio" && json.audio_tts_engine === "chirp") conv.generation_type = "audio_hd";
        }
        setCanvasFocus(focusNodeId ? { conversationId, nodeId: focusNodeId } : null);
        openConversationInTab(conv);
    };

    const openConversationInTab = (conversation: Conversation, skipNavigation = false) => {
        // Check if already open
        const existingTab = openTabs.find((t) => t.conversationId === conversation.id);
        if (existingTab) {
            setActiveTabId(existingTab.id);
            if (skipNavigation) {
                navigation.registerLayer(() => handleTabClose(existingTab.id, true));
            } else {
                navigation.openConversation(conversation.id, () => handleTabClose(existingTab.id, true));
            }
            return;
        }

        // Create new tab
        const tabId = nextTabId.current++;
        const newTab: Tab = {
            id: tabId,
            conversationId: conversation.id,
            title: conversation.title,
            isLoading: true,
            isArchived: conversation.isArchived,
        };

        setOpenTabs((prev) => [...prev, newTab]);
        setTabConversations((prev) => ({...prev, [tabId]: conversation}));
        setActiveTabId(tabId);

        // Push navigation
        if (skipNavigation) {
            navigation.registerLayer(() => handleTabClose(tabId, true));
        } else {
            navigation.openConversation(conversation.id, () => handleTabClose(tabId, true));
        }

        // Fetch messages
        fetchMessagesForTab(tabId, conversation.id, conversation.isArchived).then(() => {
            setOpenTabs((prev) =>
                prev.map((t) => (t.id === tabId ? {...t, isLoading: false} : t))
            );
        });
    };

    const handleNewTab = async (overrideModelId?: number, overrideType?: GenerationType): Promise<number | undefined> => {
        if (!selectedProjectId) return;

        const effectiveType = overrideType || newConversationType;

        // Get model from generation config for the selected type
        const typeConfig = generationConfig.find(c => c.generation_type === effectiveType && c.is_enabled);
        if (!typeConfig && !overrideModelId) {
            console.error("No hay configuración habilitada para el tipo:", effectiveType);
            return;
        }

        // Use override, or normal model, or HQ model as fallback
        const defaultModel = typeConfig?.models?.find(m => m.is_default) || typeConfig?.models?.[0];
        const modelIdToUse = overrideModelId || defaultModel?.id;
        if (!modelIdToUse) {
            console.error("No hay modelo configurado para el tipo:", effectiveType);
            return;
        }

        const defaultModelForName = typeConfig?.models?.find(m => m.is_default) || typeConfig?.models?.[0];
        const modelName = defaultModelForName?.display_name || "";

        const tabId = nextTabId.current++;
        const draftTab: Tab = {
            id: tabId,
            conversationId: 0, // Sin conversación real aún
            title: "Nueva conversación",
            isLoading: false,
            isDraft: true,
        };

        // Reset or force engine based on conversation type
        const isAudioHD = effectiveType === "audio_hd";
        if (isAudioHD) {
            setAudioTTSEngine("chirp");
            setAudioMultiSpeaker(false);
        } else {
            setAudioTTSEngine("gemini");
        }

        // Crear conversación draft en memoria (sin guardar en BD)
        const draftConversation: Conversation = {
            id: 0, // ID temporal
            title: "Nueva conversación",
            model_id: modelIdToUse,
            model_display_name: modelName,
            model_supports_image_generation: effectiveType === "image",
            model_supports_video_generation: effectiveType === "video",
            generation_type: effectiveType,
            project_id: selectedProjectId,
            project_title: null,
            last_message: null,
            message_count: 0,
            updated_at: new Date().toISOString(),
            temperature,
            top_p: topP,
            top_k: topK,
            max_output_tokens: maxOutputTokens,
            system_instruction: systemInstruction,
            image_aspect_ratio: imageAspectRatio,
            image_size: imageSize,
            video_duration: videoDuration,
            video_resolution: videoResolution,
            video_aspect_ratio: videoAspectRatio,
            video_audio_enabled: videoAudioEnabled,
            video_negative_prompt: videoNegativePrompt,
        };

        setOpenTabs((prev) => [...prev, draftTab]);
        setTabConversations((prev) => ({...prev, [tabId]: draftConversation}));
        setTabMessages((prev) => ({...prev, [tabId]: []}));
        setActiveTabId(tabId);

        // Actualizar el modelo seleccionado si se usó un override
        if (overrideModelId) {
            setSelectedModelId(overrideModelId);
        }
        return tabId;
    };

    const handleOpenGallery = (skipNavigation = false) => {
        console.log("[Gallery] handleOpenGallery called, skipNavigation:", skipNavigation, "openTabs:", openTabs.length);
        // Check if gallery tab already exists
        const existingGalleryTab = openTabs.find((t) => t.isGallery);
        if (existingGalleryTab) {
            setActiveTabId(existingGalleryTab.id);
            if (skipNavigation) {
                // Deep linking: register layer without pushing (URL already correct)
                navigation.registerLayer(() => handleTabClose(existingGalleryTab.id, true));
            } else {
                // Normal open: push navigation state
                navigation.openGallery(() => handleTabClose(existingGalleryTab.id, true));
            }
            return;
        }

        // Create gallery tab
        const tabId = nextTabId.current++;
        const newTab: Tab = {
            id: tabId,
            conversationId: 0, // No conversation
            title: "Generaciones",
            isLoading: false,
            isGallery: true,
        };

        setOpenTabs((prev) => [...prev, newTab]);
        setActiveTabId(tabId);

        if (skipNavigation) {
            // Deep linking: register layer without pushing (URL already correct)
            navigation.registerLayer(() => handleTabClose(tabId, true));
        } else {
            // Normal open: push navigation state
            navigation.openGallery(() => handleTabClose(tabId, true));
        }
    };

    const handleOpenConversationFromGallery = (conversationId: number) => {
        // Find the conversation in the list
        const conv = conversations.find((c) => c.id === conversationId);
        if (conv) {
            openConversationInTab(conv);
        } else {
            // If not in current list (might be archived), fetch and open
            fetch(`/api/conversations/${conversationId}?archived=true`)
                .then((res) => res.json())
                .then((data) => {
                    if (data.id) {
                        const conversation: Conversation = {
                            id: data.id,
                            title: data.title,
                            model_id: data.model_id,
                            model_display_name: data.model_display_name || "",
                            generation_type: data.generation_type === "audio" && data.audio_tts_engine === "chirp" ? "audio_hd" : data.generation_type,
                            project_id: data.project_id,
                            project_title: data.project_title,
                            last_message: null,
                            message_count: 0,
                            updated_at: data.updated_at,
                            temperature: data.temperature,
                            top_p: data.top_p,
                            top_k: data.top_k,
                            max_output_tokens: data.max_output_tokens,
                            system_instruction: data.system_instruction,
                            model_supports_image_generation: data.model_supports_image_generation,
                            model_supports_video_generation: data.model_supports_video_generation,
                            image_aspect_ratio: data.image_aspect_ratio || "16:9",
                            image_size: data.image_size || "1K",
                            video_duration: data.video_duration || 8,
                            video_resolution: data.video_resolution || "720p",
                            video_aspect_ratio: data.video_aspect_ratio || "16:9",
                            video_audio_enabled: data.video_audio_enabled !== false,
                            video_negative_prompt: data.video_negative_prompt || null,
                            isArchived: data.deleted_at !== null,
                            owner_name: data.owner_name || null,
                            owner_image: data.owner_image || null,
                        };
                        openConversationInTab(conversation);
                    }
                })
                .catch((err) => console.error("Error opening conversation:", err));
        }
    };

    const handleTabClose = (tabId: number, fromNavigation = false) => {
        const tabIndex = openTabs.findIndex((t) => t.id === tabId);
        const closingTab = openTabs.find((t) => t.id === tabId);
        setOpenTabs((prev) => prev.filter((t) => t.id !== tabId));

        // Clean up state
        setTabMessages((prev) => {
            const newState = {...prev};
            delete newState[tabId];
            return newState;
        });
        setTabConversations((prev) => {
            const newState = {...prev};
            delete newState[tabId];
            return newState;
        });
        setSendingTabs((prev) => {
            const newState = {...prev};
            delete newState[tabId];
            return newState;
        });

        // Switch to adjacent tab if closing active
        if (activeTabId === tabId) {
            const remainingTabs = openTabs.filter((t) => t.id !== tabId);
            if (remainingTabs.length > 0) {
                const newActiveIndex = Math.min(tabIndex, remainingTabs.length - 1);
                const newActiveTab = remainingTabs[newActiveIndex];
                setActiveTabId(newActiveTab.id);

                // Update URL to reflect new active tab (only if not from navigation back)
                if (!fromNavigation && navigation.projectSlug) {
                    if (newActiveTab.isGallery) {
                        navigation.replace(`/${navigation.clientSlug}/${navigation.projectSlug}/gallery`);
                    } else if (newActiveTab.conversationId) {
                        navigation.replace(`/${navigation.clientSlug}/${navigation.projectSlug}/conversation/${newActiveTab.conversationId}`);
                    } else {
                        navigation.replace(`/${navigation.clientSlug}/${navigation.projectSlug}`);
                    }
                }
            } else {
                setActiveTabId(null);
                // No tabs left, go back to project base URL
                if (!fromNavigation && navigation.projectSlug) {
                    navigation.replace(`/${navigation.clientSlug}/${navigation.projectSlug}`);
                }
            }
        }
    };

    const archiveConversation = async (id: number, e: React.MouseEvent) => {
        e.stopPropagation();
        try {
            const res = await fetch(`/api/conversations/${id}`, {method: "DELETE"});
            if (res.ok) {
                // Close tab if open
                const tabToClose = openTabs.find((t) => t.conversationId === id);
                if (tabToClose) {
                    handleTabClose(tabToClose.id);
                }
                fetchConversations();
                // Refrescar archivadas si están visibles
                if (archivedConversations.length > 0) {
                    fetchArchivedConversations();
                }
            }
        } catch (err) {
            console.error("Error archiving conversation:", err);
        }
    };

    const fetchArchivedConversations = async () => {
        if (!selectedProjectId) return;
        setLoadingArchived(true);
        try {
            const res = await fetch(`/api/conversations?project_id=${selectedProjectId}&archived=true`);
            if (res.ok) {
                const data = await res.json();
                setArchivedConversations(data);
            }
        } catch (err) {
            console.error("Error fetching archived conversations:", err);
        } finally {
            setLoadingArchived(false);
        }
    };

    // Asegura que el tab activo tenga conversación real en BD (los tabs draft
    // no la tienen hasta el primer envío). Mismo flujo que usan sendMessage/
    // sendVideoMessage; lo necesita el modo full para subir archivos al grid
    // antes de mandar el primer mensaje (si no, el upload iba a /api/
    // conversations/0/uploads → "Conversación no encontrada").
    const ensureActiveConversation = async (): Promise<number | null> => {
        if (!activeTabId) return null;
        const currentTab = openTabs.find(t => t.id === activeTabId);
        const existingId = tabConversations[activeTabId]?.id;
        if (existingId && !currentTab?.isDraft) return existingId;

        const draftConv = tabConversations[activeTabId];
        const newConv = await createNewConversation(draftConv?.model_id);
        if (!newConv) return null;
        setTabConversations((prev) => ({...prev, [activeTabId]: newConv}));
        setOpenTabs((prev) =>
            prev.map((t) =>
                t.id === activeTabId ? {...t, conversationId: newConv.id, title: newConv.title, isDraft: false} : t
            )
        );
        return newConv.id;
    };

    const sendMessage = async (
        content: string,
        files?: AttachedFile[],
        modelIdOverride?: number | null,
        imageSettings?: { aspectRatio: string; size: string; negativePrompt?: string; isImagen4?: boolean; seed?: number; numberOfImages?: number; supportsMultiImage?: boolean },
        generationTypeOverride?: "text" | "image" | "video" | "audio",
        noContext?: boolean
    ) => {
        if (!activeTabId || (!content.trim() && (!files || files.length === 0))) return;

        let tabId = activeTabId;
        const currentTab = openTabs.find(t => t.id === tabId);
        let conversationId = tabConversations[tabId]?.id;

        // Si es un tab draft, crear la conversación real en BD
        if (currentTab?.isDraft || !conversationId) {
            const draftConv = tabConversations[tabId];
            // Usar configuración del draft si existe
            const newConv = await createNewConversation(draftConv?.model_id);
            if (!newConv) return;
            conversationId = newConv.id;
            setTabConversations((prev) => ({...prev, [tabId]: newConv}));
            setOpenTabs((prev) =>
                prev.map((t) =>
                    t.id === tabId ? {...t, conversationId: newConv.id, title: newConv.title, isDraft: false} : t
                )
            );
        }

        // Determinar tipo de contenido
        const hasFiles = files && files.length > 0;
        const firstImage = files?.find(f => f.type === "image");

        // Add optimistic user message
        const imageFiles = files?.filter(f => f.type === "image") || [];
        const tempUserMessage: Message = {
            id: nextTempId(),
            role: "user",
            content,
            content_type: hasFiles ? "mixed" : "text",
            image_url: firstImage?.dataUrl, // Mostrar primera imagen como preview
            images: imageFiles.length > 0 ? imageFiles.map(f => ({ url: f.dataUrl, mime_type: f.mimeType })) : undefined,
            created_at: new Date().toISOString(),
        };

        setTabMessages((prev) => ({
            ...prev,
            [tabId]: [...(prev[tabId] || []), tempUserMessage],
        }));

        // Add streaming placeholder for model response + extra placeholders for multi-image
        const streamingMessageId = nextTempId();
        const streamingMessage: Message = {
            id: streamingMessageId,
            role: "model",
            content: "",
            content_type: "text",
            created_at: new Date().toISOString(),
            isStreaming: true,
        };

        // Pre-create all extra placeholders upfront so they appear immediately
        const useImagenEndpointCheck = imageSettings?.isImagen4 === true;
        const earlyExtraCount = (!useImagenEndpointCheck && imageSettings?.numberOfImages && imageSettings.numberOfImages > 1)
            ? imageSettings.numberOfImages - 1 : 0;
        const imagen4EarlyCount = (useImagenEndpointCheck && imageSettings?.numberOfImages && imageSettings.numberOfImages > 1)
            ? imageSettings.numberOfImages - 1 : 0;
        const earlyExtraPlaceholderIds: number[] = Array.from({ length: earlyExtraCount }, () => nextTempId());
        const earlyImagen4PlaceholderIds: number[] = Array.from({ length: imagen4EarlyCount }, () => nextTempId());

        setTabMessages((prev) => ({
            ...prev,
            [tabId]: [
                ...(prev[tabId] || []),
                streamingMessage,
                ...earlyExtraPlaceholderIds.map((pid) => ({
                    id: pid,
                    role: "model" as const,
                    content: "",
                    content_type: "image" as const,
                    created_at: new Date().toISOString(),
                    isStreaming: true,
                })),
                ...earlyImagen4PlaceholderIds.map((pid) => ({
                    id: pid,
                    role: "model" as const,
                    content: "",
                    content_type: "image" as const,
                    created_at: new Date().toISOString(),
                    isStreaming: true,
                })),
            ],
        }));

        try {
            // Preparar archivos para enviar
            const filesToSend = files?.map(f => ({
                dataUrl: f.dataUrl,
                mimeType: f.mimeType,
                name: f.name,
                type: f.type,
            }));

            // Determine which endpoint to use based on model type
            const useImagenEndpoint = imageSettings?.isImagen4 === true;
            const endpoint = useImagenEndpoint
                ? `/api/conversations/${conversationId}/messages/imagen`
                : `/api/conversations/${conversationId}/messages/stream`;

            // Build request body based on endpoint
            const requestBody = useImagenEndpoint
                ? {
                    content,
                    selected_model_id: selectedConfigModelId,
                    imageSettings: {
                        aspectRatio: imageSettings?.aspectRatio,
                        resolution: imageSettings?.size,
                        negativePrompt: imageSettings?.negativePrompt,
                        seed: imageSettings?.seed,
                        numberOfImages: imageSettings?.numberOfImages,
                    },
                    ...(filesToSend && filesToSend.length > 0 && { files: filesToSend }),
                    ...(generationTypeOverride && { generation_type_override: generationTypeOverride }),
                }
                : {
                    content,
                    files: filesToSend,
                    useProjectSystemInstruction,
                    selected_model_id: selectedConfigModelId,
                    google_search_enabled: googleSearchEnabled,
                    google_image_search_enabled: googleImageSearchEnabled,
                    ...(modelIdOverride && { modelIdOverride }),
                    ...(imageSettings && { imageSettings: { aspectRatio: imageSettings.aspectRatio, size: imageSettings.size, numberOfImages: imageSettings.numberOfImages } }),
                    ...(generationTypeOverride && { generation_type_override: generationTypeOverride }),
                    ...(noContext && { no_context: noContext }),
                    ...(thinkingLevel !== "none" && { thinking_level: thinkingLevel }),
                    ...(thinkingLevel !== "none" && showThoughts && { include_thoughts: true }),
                };

            // Fire N-1 additional parallel requests BEFORE the main fetch so they run truly in parallel
            if (earlyExtraPlaceholderIds.length > 0) {
                const extraRequestBody = {
                    ...requestBody,
                    skip_user_message: true,
                };
                for (let i = 0; i < earlyExtraPlaceholderIds.length; i++) {
                    const placeholderId = earlyExtraPlaceholderIds[i];
                    // Fire-and-forget: each extra request processes its own SSE and updates its placeholder
                    (async () => {
                        try {
                            const extraResponse = await fetch(endpoint, {
                                method: "POST",
                                headers: {"Content-Type": "application/json"},
                                body: JSON.stringify(extraRequestBody),
                            });
                            if (!extraResponse.ok) return;

                            const extraReader = extraResponse.body?.getReader();
                            if (!extraReader) return;
                            const extraDecoder = new TextDecoder();
                            let extraSseBuffer = "";

                            while (true) {
                                const {done, value} = await extraReader.read();
                                if (done) break;
                                extraSseBuffer += extraDecoder.decode(value, { stream: true });
                                const lines = extraSseBuffer.split("\n");
                                extraSseBuffer = lines.pop() || "";

                                for (const line of lines) {
                                    if (!line.startsWith("data: ")) continue;
                                    try {
                                        const data = JSON.parse(line.slice(6));
                                        if (data.type === "placeholders") {
                                            // Server created DB placeholder messages for other users to see via polling
                                            continue;
                                        } else if (data.type === "image") {
                                            setTabMessages((prev) => ({
                                                ...prev,
                                                [tabId]: prev[tabId].map((m) =>
                                                    m.id === placeholderId
                                                        ? { ...m, image_url: data.imageUrl }
                                                        : m
                                                ),
                                            }));
                                        } else if (data.type === "complete") {
                                            const serverImgs: Array<{ id: number; imageUrl: string }> = data.imageMessages || [];
                                            if (serverImgs.length > 0) {
                                                setTabMessages((prev) => {
                                                    let msgs = prev[tabId];
                                                    const serverImg = serverImgs[0];
                                                    if (serverImg) {
                                                        msgs = msgs.map(m => m.id === placeholderId
                                                            ? { ...m, id: serverImg.id, image_url: serverImg.imageUrl, isStreaming: false }
                                                            : m
                                                        );
                                                    }
                                                    for (let j = 1; j < serverImgs.length; j++) {
                                                        msgs = [...msgs, {
                                                            id: serverImgs[j].id,
                                                            role: "model" as const,
                                                            content: "",
                                                            content_type: "image" as const,
                                                            image_url: serverImgs[j].imageUrl,
                                                            created_at: new Date().toISOString(),
                                                            isStreaming: false,
                                                        }];
                                                    }
                                                    return { ...prev, [tabId]: msgs };
                                                });
                                            }
                                        }
                                    } catch { /* ignore parse errors */ }
                                }
                            }
                        } catch (err) {
                            console.error("[Extra image request] Error:", err);
                            // Connection lost — worker may still be running.
                            // Poll DB every 30s for up to 10 min to pick up completed results.
                            if (conversationId) {
                                let pollCount = 0;
                                const maxPolls = 20; // 20 * 30s = 10 min
                                const pollInterval = setInterval(() => {
                                    pollCount++;
                                    fetchMessagesForTab(tabId, conversationId);
                                    if (pollCount >= maxPolls) clearInterval(pollInterval);
                                }, 30000);
                            }
                        }
                    })();
                }
            }

            // Main request (runs in parallel with extras above)
            const response = await fetch(endpoint, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify(requestBody),
            });

            if (!response.ok) {
                let errorMessage = "";
                let errorCode = "";
                try {
                    const errorData = await response.json();
                    errorMessage = errorData.error || "";
                    errorCode = errorData.code || "";
                } catch { /* non-JSON response */ }
                if (!errorMessage) {
                    if (response.status === 413) {
                        errorMessage = "El contenido enviado es demasiado grande. Intenta con imágenes más pequeñas.";
                    } else if (response.status === 429) {
                        errorMessage = "Demasiadas solicitudes. Espera un momento e intenta de nuevo.";
                    } else {
                        errorMessage = `Error del servidor (${response.status})`;
                    }
                }
                const isQuota = errorCode === "CLIENT_QUOTA_EXCEEDED";
                setTabMessages((prev) => ({
                    ...prev,
                    [tabId]: prev[tabId].map((m) =>
                        m.id === streamingMessageId
                            ? { ...m, content: isQuota ? errorMessage : `Error: ${errorMessage}`, content_type: "error" as const, isStreaming: false }
                            : m
                    ),
                }));
                setSendingTabs((prev) => ({...prev, [tabId]: false}));
                return;
            }

            const reader = response.body?.getReader();
            const decoder = new TextDecoder();
            let fullContent = "";
            let realUserMessageId: number | null = null;
            let realModelMessageId: number | null = null;
            const tempImageMessageIds: number[] = [];

            // For Imagen4: use pre-created placeholders for SSE image events
            if (earlyImagen4PlaceholderIds.length > 0) {
                tempImageMessageIds.push(...earlyImagen4PlaceholderIds);
            }

            if (reader) {
                let sseBuffer = "";
                while (true) {
                    const {done, value} = await reader.read();
                    if (done) break;

                    sseBuffer += decoder.decode(value, { stream: true });
                    const lines = sseBuffer.split("\n");
                    // Mantener la última línea incompleta en el buffer
                    sseBuffer = lines.pop() || "";

                    for (const line of lines) {
                        if (line.startsWith("data: ")) {
                            try {
                                const data = JSON.parse(line.slice(6));

                                    if (data.type === "placeholders") {
                                        // Server created DB placeholder messages for other users to see via polling
                                        continue;
                                    } else if (data.type === "user_message") {
                                        realUserMessageId = data.id;
                                        // Update user message with real ID
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === tempUserMessage.id ? {...m, id: realUserMessageId!} : m
                                            ),
                                        }));
                                    } else if (data.type === "retry") {
                                        // Mostrar mensaje de reintento al usuario
                                        const retryMessage = `⏳ Reintentando (${data.attempt}/${data.maxAttempts})... Esperando ${data.delaySeconds}s`;
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === streamingMessageId
                                                    ? {...m, content: retryMessage, isRetrying: true}
                                                    : m
                                            ),
                                        }));
                                    } else if (data.type === "thought") {
                                        // Accumulate thought content
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === streamingMessageId
                                                    ? {...m, thought: (m.thought || "") + data.text}
                                                    : m
                                            ),
                                        }));
                                    } else if (data.type === "chunk") {
                                        fullContent += data.text;
                                        // Update streaming message (limpiar estado de retry)
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === streamingMessageId
                                                    ? {...m, content: fullContent, isRetrying: false}
                                                    : m
                                            ),
                                        }));
                                    } else if (data.type === "image") {
                                        // Check if there's an existing placeholder to update
                                        const imageIndex = data.imageIndex ?? tempImageMessageIds.length;
                                        const existingPlaceholderId = tempImageMessageIds[imageIndex];
                                        if (existingPlaceholderId) {
                                            // Update existing placeholder with the image
                                            setTabMessages((prev) => ({
                                                ...prev,
                                                [tabId]: prev[tabId].map((m) =>
                                                    m.id === existingPlaceholderId
                                                        ? { ...m, image_url: data.imageUrl, content_type: "image" as const, isStreaming: true }
                                                        : m
                                                ),
                                            }));
                                        } else {
                                            // No placeholder — add as new message
                                            const tempImgId = nextTempId();
                                            tempImageMessageIds.push(tempImgId);
                                            const imgMessage: Message = {
                                                id: tempImgId,
                                                role: "model",
                                                content: "",
                                                content_type: "image",
                                                image_url: data.imageUrl,
                                                created_at: new Date().toISOString(),
                                                isStreaming: true,
                                            };
                                            setTabMessages((prev) => ({
                                                ...prev,
                                                [tabId]: [...prev[tabId], imgMessage],
                                            }));
                                        }
                                    } else if (data.type === "grounding") {
                                        // Attach grounding data to the streaming message
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === streamingMessageId
                                                    ? {
                                                        ...m,
                                                        grounding_data: {
                                                            sources: data.sources || [],
                                                            searchEntryPointHtml: data.searchEntryPointHtml,
                                                            webSearchQueries: data.webSearchQueries,
                                                            imageSearchQueries: data.imageSearchQueries,
                                                        },
                                                    }
                                                    : m
                                            ),
                                        }));
                                    } else if (data.type === "complete") {
                                        realModelMessageId = data.id;
                                        const imageMessagesFromServer: Array<{ id: number; imageUrl: string }> = data.imageMessages || [];

                                        setTabMessages((prev) => {
                                            let msgs = prev[tabId];

                                            // Si hay imágenes con IDs reales del server, actualizar los temporales
                                            if (imageMessagesFromServer.length > 0) {
                                                for (let i = 0; i < imageMessagesFromServer.length; i++) {
                                                    const serverImg = imageMessagesFromServer[i];
                                                    const tempId = tempImageMessageIds[i];
                                                    if (tempId) {
                                                        msgs = msgs.map((m) =>
                                                            m.id === tempId
                                                                ? { ...m, id: serverImg.id, image_url: serverImg.imageUrl, isStreaming: false }
                                                                : m
                                                        );
                                                    } else {
                                                        // Imagen que no llegó por SSE (fallback onComplete), agregar
                                                        msgs = [...msgs, {
                                                            id: serverImg.id,
                                                            role: "model" as const,
                                                            content: "",
                                                            content_type: "image" as const,
                                                            image_url: serverImg.imageUrl,
                                                            created_at: new Date().toISOString(),
                                                            isStreaming: false,
                                                        }];
                                                    }
                                                }
                                            }

                                            // Finalizar el mensaje de texto (streaming placeholder)
                                            if (fullContent) {
                                                // Hay texto: actualizar el streaming message con contenido y ID real
                                                msgs = msgs.map((m) =>
                                                    m.id === streamingMessageId
                                                        ? {
                                                            ...m,
                                                            id: realModelMessageId!,
                                                            content: fullContent,
                                                            isStreaming: false,
                                                        }
                                                        : m
                                                );
                                            } else if (imageMessagesFromServer.length > 0) {
                                                // Solo imágenes, sin texto: eliminar el placeholder de streaming
                                                msgs = msgs.filter((m) => m.id !== streamingMessageId);
                                            } else {
                                                // Sin texto ni imágenes (edge case): finalizar con contenido vacío
                                                const finalImageUrl = data.imageUrl || null;
                                                msgs = msgs.map((m) =>
                                                    m.id === streamingMessageId
                                                        ? {
                                                            ...m,
                                                            id: realModelMessageId!,
                                                            content: fullContent,
                                                            image_url: finalImageUrl,
                                                            isStreaming: false,
                                                        }
                                                        : m
                                                );
                                            }

                                            return { ...prev, [tabId]: msgs };
                                        });
                                    } else if (data.type === "title") {
                                        // Actualizar título de la conversación
                                        const newTitle = data.title;
                                        setOpenTabs((prev) =>
                                            prev.map((t) =>
                                                t.id === tabId ? {...t, title: newTitle} : t
                                            )
                                        );
                                        setTabConversations((prev) => ({
                                            ...prev,
                                            [tabId]: {...prev[tabId], title: newTitle},
                                        }));
                                        // También actualizar la lista de conversaciones del sidebar
                                        setConversations((prev) =>
                                            prev.map((c) =>
                                                c.id === conversationId ? {...c, title: newTitle} : c
                                            )
                                        );
                                    } else if (data.type === "error") {
                                        realModelMessageId = data.id;
                                        setTabMessages((prev) => ({
                                            ...prev,
                                            [tabId]: prev[tabId].map((m) =>
                                                m.id === streamingMessageId
                                                    ? {
                                                        ...m,
                                                        id: realModelMessageId!,
                                                        content: `Error: ${data.message}`,
                                                        isStreaming: false,
                                                    }
                                                    : m
                                            ),
                                        }));
                                    }
                                } catch (e) {
                                    // Ignore parse errors for incomplete chunks
                                }
                            }
                        }
                    }
                }

            // Si el stream terminó sin evento complete ni error, finalizar el mensaje
            if (!realModelMessageId) {
                setTabMessages((prev) => ({
                    ...prev,
                    [tabId]: prev[tabId].map((m) =>
                        m.id === streamingMessageId
                            ? {
                                ...m,
                                content: fullContent || "Error: La respuesta se interrumpió inesperadamente",
                                content_type: fullContent ? m.content_type : "error" as const,
                                isStreaming: false,
                            }
                            : m
                    ),
                }));
                // Worker may still be running — poll DB every 30s for up to 10 min
                if (conversationId) {
                    let pollCount = 0;
                    const maxPolls = 20;
                    const pollInterval = setInterval(() => {
                        pollCount++;
                        fetchMessagesForTab(tabId, conversationId);
                        if (pollCount >= maxPolls) clearInterval(pollInterval);
                    }, 30000);
                }
            }

            fetchConversations();
            // Actualizar contador de uso y stats
            if (selectedProjectId) {
                fetchProjectUsage(selectedProjectId);
                fetchProjectStats(selectedProjectId);
            }
        } catch (err) {
            console.error("Error sending message:", err);
            const isNetworkError = err instanceof TypeError || (err instanceof Error && /network|fetch|abort/i.test(err.message));
            const errorMsg = isNetworkError
                ? "Error de conexión. La generación puede haber tardado demasiado. Por favor intenta de nuevo."
                : `Error: ${err instanceof Error ? err.message : "Error inesperado al enviar mensaje"}`;
            setTabMessages((prev) => ({
                ...prev,
                [tabId]: prev[tabId].map((m) =>
                    m.id === streamingMessageId
                        ? {
                            ...m,
                            content: errorMsg,
                            content_type: "error" as const,
                            isStreaming: false,
                        }
                        : m
                ),
            }));
        } finally {
            // No-op: input is never blocked
        }
    };

    // Handle image selection from conversation
    const handleConversationImageSelect = (imageUrl: string) => {
        // In Kling video mode, use asset selection instead
        if (isVideoConversation && generationMode === "video" && isKlingVideoProvider) {
            setSelectedKlingAssets((prev) => {
                const isSelected = prev.some(a => a.url === imageUrl);
                if (isSelected) {
                    return prev.filter(a => a.url !== imageUrl);
                }
                return [...prev, { url: imageUrl, type: "image" as const }];
            });
            return;
        }
        setSelectedConversationImages((prev) => {
            const isSelected = prev.includes(imageUrl);
            if (isSelected) {
                // Deselect
                return prev.filter((url) => url !== imageUrl);
            } else {
                // Select - and auto-switch to image mode if on video conversation
                if (isVideoConversation && generationMode === "video") {
                    setGenerationMode("image");
                }
                return [...prev, imageUrl];
            }
        });
    };

    // Handle video selection for Kling asset mode
    const handleConversationVideoSelect = (videoUrl: string) => {
        setSelectedKlingAssets((prev) => {
            const isSelected = prev.some(a => a.url === videoUrl);
            if (isSelected) {
                return prev.filter(a => a.url !== videoUrl);
            }
            return [...prev, { url: videoUrl, type: "video" as const }];
        });
    };

    // Toggle favorite status for a message
    const handleToggleFavorite = async (messageId: number) => {
        if (!activeTabId) return;
        try {
            const res = await fetch(`/api/messages/${messageId}/favorite`, { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                setTabMessages((prev) => ({
                    ...prev,
                    [activeTabId]: prev[activeTabId].map((msg) =>
                        msg.id === messageId ? { ...msg, is_favorite: data.is_favorite } : msg
                    ),
                }));
            }
        } catch (err) {
            console.error("Error toggling favorite:", err);
        }
    };

    // Archive (soft delete) a message
    const handleArchiveMessage = async (messageId: number) => {
        if (!activeTabId) return;
        try {
            const res = await fetch(`/api/messages/${messageId}`, { method: "DELETE" });
            if (res.ok) {
                setTabMessages((prev) => ({
                    ...prev,
                    [activeTabId]: prev[activeTabId].filter((msg) => msg.id !== messageId),
                }));
            }
        } catch (err) {
            console.error("Error archiving message:", err);
        }
    };

    // Toggle ignore_in_context status for a message
    const handleToggleIgnoreContext = async (messageId: number) => {
        if (!activeTabId) return;
        try {
            const res = await fetch(`/api/messages/${messageId}/ignore-context`, { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                setTabMessages((prev) => ({
                    ...prev,
                    [activeTabId]: prev[activeTabId].map((msg) =>
                        msg.id === messageId ? { ...msg, ignore_in_context: data.ignore_in_context } : msg
                    ),
                }));
            }
        } catch (err) {
            console.error("Error toggling ignore_in_context:", err);
        }
    };

    // Transform @assetN references in prompt to Kling <<<>>> format
    const transformKlingPrompt = (content: string, files: AttachedFile[]): string => {
        let transformed = content;
        for (const file of files) {
            if (!file.assetId) continue;
            const klingType = file.type === "video" ? "video" : "image";
            // Extract the number from assetN
            const num = file.assetId.replace("asset", "");
            const klingRef = `<<<${klingType}_${num}>>>`;
            // Replace @assetN with <<<image_N>>> or <<<video_N>>>
            transformed = transformed.replace(new RegExp(`@${file.assetId}\\b`, "g"), klingRef);
        }
        return transformed;
    };

    // Process a single video SSE stream, mapping events to a specific placeholder message
    const processVideoSSEStream = async (
        response: Response,
        tabId: number,
        placeholderId: number,
        tempUserMessageId: number | null,
        conversationId: number,
    ) => {
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (reader) {
            let sseBuffer = "";
            while (true) {
                const {done, value} = await reader.read();
                if (done) break;

                sseBuffer += decoder.decode(value, { stream: true });
                const lines = sseBuffer.split("\n");
                sseBuffer = lines.pop() || "";

                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.slice(6));

                            if (data.type === "placeholders") {
                                // Server created DB placeholder messages for other users to see via polling
                                continue;
                            } else if (data.type === "user_message" && tempUserMessageId) {
                                const realId = data.id;
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === tempUserMessageId ? {...m, id: realId} : m
                                    ),
                                }));
                            } else if (data.type === "progress") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? {
                                                ...m,
                                                videoProgress: {
                                                    status: data.status,
                                                    message: data.message,
                                                    progress: data.progress,
                                                },
                                            }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "video") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? {
                                                ...m,
                                                video_url: data.videoUrl,
                                                video_duration: data.duration,
                                                video_has_audio: data.hasAudio,
                                                video_aspect_ratio: data.aspectRatio,
                                                generation_seed: data.seed,
                                                isVideoGenerating: false,
                                                videoProgress: undefined,
                                            }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "complete") {
                                const realId = data.id;
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? {
                                                ...m,
                                                id: realId,
                                                video_url: data.videoUrl,
                                                video_duration: data.duration,
                                                video_has_audio: data.hasAudio,
                                                video_aspect_ratio: data.aspectRatio,
                                                generation_seed: data.seed,
                                                isVideoGenerating: false,
                                                videoProgress: undefined,
                                            }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "title") {
                                const newTitle = data.title;
                                setOpenTabs((prev) =>
                                    prev.map((t) => t.id === tabId ? {...t, title: newTitle} : t)
                                );
                                setTabConversations((prev) => ({
                                    ...prev,
                                    [tabId]: {...prev[tabId], title: newTitle},
                                }));
                                setConversations((prev) =>
                                    prev.map((c) => c.id === conversationId ? {...c, title: newTitle} : c)
                                );
                            } else if (data.type === "error") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? {
                                                ...m,
                                                id: data.id || m.id,
                                                content: `Error: ${data.message}`,
                                                isVideoGenerating: false,
                                                videoProgress: undefined,
                                            }
                                            : m
                                    ),
                                }));
                            }
                        } catch {
                            // Ignore parse errors for incomplete chunks
                        }
                    }
                }
            }
        }
    };

    // Send video generation message
    const sendVideoMessage = async (content: string, seed?: number, assetFiles?: AttachedFile[], numVariations: number = 1, videoInputsOverride?: { firstFrame?: string | null; lastFrame?: string | null; referenceImages?: import("./video-input-frames").ReferenceImage[] }) => {
        if (!activeTabId || !content.trim()) return;

        let tabId = activeTabId;
        const currentTab = openTabs.find(t => t.id === tabId);
        let conversationId = tabConversations[tabId]?.id;

        // Si es un tab draft, crear la conversación real en BD
        if (currentTab?.isDraft || !conversationId) {
            const draftConv = tabConversations[tabId];
            const newConv = await createNewConversation(draftConv?.model_id);
            if (!newConv) return;
            conversationId = newConv.id;
            setTabConversations((prev) => ({...prev, [tabId]: newConv}));
            setOpenTabs((prev) =>
                prev.map((t) =>
                    t.id === tabId ? {...t, conversationId: newConv.id, title: newConv.title, isDraft: false} : t
                )
            );
        }

        // Debug: log video settings being sent
        console.log("[Video Debug] Sending with settings:", {
            audioEnabled: videoAudioEnabled,
            duration: videoDuration,
            resolution: videoResolution,
            aspectRatio: videoAspectRatio,
            numVariations,
        });

        // Add optimistic user message
        const assetImageFiles = assetFiles?.filter(f => f.type === "image") || [];
        const tempUserMessage: Message = {
            id: nextTempId(),
            role: "user",
            content,
            content_type: assetImageFiles.length > 0 ? "mixed" : "text",
            images: assetImageFiles.length > 0 ? assetImageFiles.map(f => ({ url: f.dataUrl, mime_type: f.mimeType })) : undefined,
            created_at: new Date().toISOString(),
        };

        // Create placeholder messages for all variations
        const placeholderIds = Array.from({ length: numVariations }, () => nextTempId());
        const placeholderMessages: Message[] = placeholderIds.map((phId) => ({
            id: phId,
            role: "model" as const,
            content: "",
            content_type: "video" as const,
            created_at: new Date().toISOString(),
            isVideoGenerating: true,
            videoProgress: {
                status: "pending",
                message: numVariations > 1 ? "Esperando inicio..." : "Iniciando generación de video...",
            },
        }));

        setTabMessages((prev) => ({
            ...prev,
            [tabId]: [...(prev[tabId] || []), tempUserMessage, ...placeholderMessages],
        }));

        // Transform prompt for Kling inline assets
        const finalContent = (assetFiles && assetFiles.length > 0)
            ? transformKlingPrompt(content, assetFiles)
            : content;

        // Build inline assets array for API
        const inlineAssets = assetFiles?.filter(f => f.assetId).map(f => ({
            assetId: f.assetId!,
            dataUrl: f.dataUrl,
            mimeType: f.mimeType,
            type: f.type as "image" | "video",
        }));

        const basePayload = {
            content: finalContent,
            selected_model_id: selectedConfigModelId,
            videoSettings: {
                duration: videoDuration,
                resolution: videoResolution,
                aspectRatio: videoAspectRatio,
                audioEnabled: (isKlingVideoProvider && assetFiles?.some(f => f.type === "video")) ? false : videoAudioEnabled,
                negativePrompt: videoNegativePrompt || undefined,
                seed: seed,
            },
            videoInputs: {
                firstFrame: videoInputsOverride?.firstFrame ?? videoFirstFrame,
                lastFrame: videoInputsOverride?.lastFrame ?? videoLastFrame,
                referenceImages: videoInputsOverride?.referenceImages ?? (videoReferenceImages.length > 0 ? videoReferenceImages : undefined),
            },
            referenceImages: videoInputsOverride?.referenceImages ?? (videoReferenceImages.length > 0 ? videoReferenceImages : undefined),
            ...(inlineAssets && inlineAssets.length > 0 && { inlineAssets }),
            ...(Object.keys(klingVoiceBindings).length > 0 && {
                voiceBindings: Object.fromEntries(
                    Object.entries(klingVoiceBindings).map(([assetId, v]) => [assetId, v.dataUrl])
                ),
            }),
        };

        // Track how many requests have completed
        let completedCount = 0;
        const onRequestDone = () => {
            completedCount++;
            if (completedCount >= numVariations) {
                // Clear video frames after all generations complete
                setVideoFirstFrame(null);
                setVideoLastFrame(null);
                setVideoReferenceImages([]);
                fetchConversations();
                if (selectedProjectId) {
                    fetchProjectUsage(selectedProjectId);
                    fetchProjectStats(selectedProjectId);
                }
            }
        };

        // Helper to fire a single video request and process its SSE stream
        const fireVideoRequest = async (placeholderId: number, skipUserMessage: boolean) => {
            try {
                const response = await fetch(`/api/conversations/${conversationId}/messages/video`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        ...basePayload,
                        skip_user_message: skipUserMessage,
                    }),
                });

                if (!response.ok) {
                    let errorMessage = "";
                    let errorCode = "";
                    try {
                        const errorData = await response.json();
                        errorMessage = errorData.error || "";
                        errorCode = errorData.code || "";
                    } catch { /* Respuesta no-JSON */ }
                    if (!errorMessage) {
                        if (response.status === 413) {
                            errorMessage = "El contenido enviado es demasiado grande. Intenta con archivos más pequeños.";
                        } else if (response.status === 429) {
                            errorMessage = "Demasiadas solicitudes. Espera un momento e intenta de nuevo.";
                        } else {
                            errorMessage = `Error del servidor (${response.status})`;
                        }
                    }
                    const isQuota = errorCode === "CLIENT_QUOTA_EXCEEDED";
                    setTabMessages((prev) => ({
                        ...prev,
                        [tabId]: prev[tabId].map((m) =>
                            m.id === placeholderId
                                ? { ...m, content: isQuota ? errorMessage : `Error: ${errorMessage}`, isVideoGenerating: false, videoProgress: undefined }
                                : m
                        ),
                    }));
                    return;
                }

                await processVideoSSEStream(
                    response,
                    tabId,
                    placeholderId,
                    skipUserMessage ? null : tempUserMessage.id,
                    conversationId!,
                );
            } catch (err) {
                console.error("Error generating video:", err);
                const isNetworkError = err instanceof TypeError || (err instanceof Error && /network|fetch|abort/i.test(err.message));
                const errorMsg = isNetworkError
                    ? "Error de conexión. La generación puede haber tardado demasiado. Intenta de nuevo."
                    : `Error: ${err instanceof Error ? err.message : "Error inesperado al generar video"}`;
                setTabMessages((prev) => ({
                    ...prev,
                    [tabId]: prev[tabId].map((m) =>
                        m.id === placeholderId
                            ? { ...m, content: errorMsg, content_type: "error" as const, isVideoGenerating: false, videoProgress: undefined }
                            : m
                    ),
                }));
            } finally {
                onRequestDone();
            }
        };

        // Fire all requests in parallel: first one creates user message, rest skip it
        const requests = placeholderIds.map((phId, i) =>
            fireVideoRequest(phId, i > 0)
        );
        // Don't await — they run in parallel and each calls onRequestDone when finished
        Promise.all(requests).catch(() => {});
    };

    // Send audio generation message
    // Process a single audio SSE stream, mapping events to a specific placeholder message
    const processAudioSSEStream = async (
        response: Response,
        tabId: number,
        placeholderId: number,
        tempUserMessageId: number | null,
        conversationId: number,
    ) => {
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();

        if (reader) {
            let sseBuffer = "";
            while (true) {
                const {done, value} = await reader.read();
                if (done) break;

                sseBuffer += decoder.decode(value, { stream: true });
                const lines = sseBuffer.split("\n");
                sseBuffer = lines.pop() || "";

                for (const line of lines) {
                    if (line.startsWith("data: ")) {
                        try {
                            const data = JSON.parse(line.slice(6));

                            if (data.type === "placeholders") {
                                // Server created DB placeholder messages for other users to see via polling
                                continue;
                            } else if (data.type === "user_message" && tempUserMessageId) {
                                const realId = data.id;
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === tempUserMessageId ? {...m, id: realId} : m
                                    ),
                                }));
                            } else if (data.type === "progress") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? { ...m, audioProgress: { status: data.status, message: data.message } }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "audio") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? {
                                                ...m,
                                                content: data.content || m.content,
                                                audio_url: data.audioUrl,
                                                audio_duration: data.duration,
                                                audio_mime_type: data.mimeType,
                                                audio_voice_config: data.voiceConfig,
                                                isAudioGenerating: false,
                                                audioProgress: undefined,
                                            }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "complete") {
                                const realId = data.messageId;
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? { ...m, id: realId, isAudioGenerating: false, audioProgress: undefined }
                                            : m
                                    ),
                                }));
                            } else if (data.type === "title") {
                                const newTitle = data.title;
                                setOpenTabs((prev) =>
                                    prev.map((t) => t.id === tabId ? {...t, title: newTitle} : t)
                                );
                                setTabConversations((prev) => ({
                                    ...prev,
                                    [tabId]: {...prev[tabId], title: newTitle},
                                }));
                                setConversations((prev) =>
                                    prev.map((c) => c.id === conversationId ? {...c, title: newTitle} : c)
                                );
                            } else if (data.type === "error") {
                                setTabMessages((prev) => ({
                                    ...prev,
                                    [tabId]: prev[tabId].map((m) =>
                                        m.id === placeholderId
                                            ? { ...m, id: data.id || m.id, content: `Error: ${data.message}`, isAudioGenerating: false, audioProgress: undefined }
                                            : m
                                    ),
                                }));
                            }
                        } catch {
                            // Ignore parse errors for incomplete chunks
                        }
                    }
                }
            }
        }
    };

    const sendAudioMessage = async (content: string, overrideSpeakerConfig?: AudioSpeakerConfig, modelId?: number | null, numVariations: number = 1) => {
        if (!activeTabId || !content.trim()) return;

        let tabId = activeTabId;
        const currentTab = openTabs.find(t => t.id === tabId);
        let conversationId = tabConversations[tabId]?.id;

        // Si es un tab draft, crear la conversación real en BD
        if (currentTab?.isDraft || !conversationId) {
            const draftConv = tabConversations[tabId];
            const newConv = await createNewConversation(draftConv?.model_id);
            if (!newConv) return;
            conversationId = newConv.id;
            setTabConversations((prev) => ({...prev, [tabId]: newConv}));
            setOpenTabs((prev) =>
                prev.map((t) =>
                    t.id === tabId ? {...t, conversationId: newConv.id, title: newConv.title, isDraft: false} : t
                )
            );
        }

        console.log("[Audio Debug] Sending with settings:", {
            voiceId: audioVoiceId,
            stylePrompt: audioStylePrompt,
            multiSpeaker: audioMultiSpeaker,
            outputFormat: audioOutputFormat,
            numVariations,
        });

        const audioSettingsPayload = {
            voiceId: audioVoiceId,
            stylePrompt: audioStylePrompt || undefined,
            multiSpeaker: audioTTSEngine === "chirp" ? false : audioMultiSpeaker,
            speakerConfig: audioMultiSpeaker && audioTTSEngine !== "chirp" ? (overrideSpeakerConfig || audioSpeakerConfig) : undefined,
            outputFormat: audioOutputFormat,
            ttsEngine: audioTTSEngine,
            speakingRate: audioTTSEngine === "chirp" ? audioSpeakingRate : undefined,
            locale: audioTTSEngine === "chirp" ? audioLocale : undefined,
        };

        // Add optimistic user message
        const tempUserMessage: Message = {
            id: nextTempId(),
            role: "user",
            content,
            content_type: "text",
            created_at: new Date().toISOString(),
        };

        // Create placeholder messages for all variations
        const placeholderIds = Array.from({ length: numVariations }, () => nextTempId());
        const placeholderMessages: Message[] = placeholderIds.map((phId) => ({
            id: phId,
            role: "model" as const,
            content: "",
            content_type: "audio" as const,
            created_at: new Date().toISOString(),
            isAudioGenerating: true,
            audioProgress: {
                status: "pending",
                message: numVariations > 1 ? "Esperando inicio..." : "Iniciando generación de audio...",
            },
        }));

        setTabMessages((prev) => ({
            ...prev,
            [tabId]: [...(prev[tabId] || []), tempUserMessage, ...placeholderMessages],
        }));

        // Track how many requests have completed
        let completedCount = 0;
        const onRequestDone = () => {
            completedCount++;
            if (completedCount >= numVariations) {
                fetchConversations();
                if (selectedProjectId) {
                    fetchProjectUsage(selectedProjectId);
                    fetchProjectStats(selectedProjectId);
                }
            }
        };

        // Helper to fire a single audio request and process its SSE stream
        const fireAudioRequest = async (placeholderId: number, skipUserMessage: boolean) => {
            try {
                const response = await fetch(`/api/conversations/${conversationId}/messages/audio`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        content,
                        selected_model_id: modelId ?? selectedConfigModelId,
                        audioSettings: audioSettingsPayload,
                        skip_user_message: skipUserMessage,
                    }),
                });

                if (!response.ok) {
                    let errorMessage = "";
                    try {
                        const errorData = await response.json();
                        errorMessage = errorData.error || "";
                    } catch { /* Respuesta no-JSON */ }
                    if (!errorMessage) {
                        if (response.status === 413) errorMessage = "El contenido enviado es demasiado grande.";
                        else if (response.status === 429) errorMessage = "Demasiadas solicitudes. Espera un momento.";
                        else errorMessage = `Error del servidor (${response.status})`;
                    }
                    setTabMessages((prev) => ({
                        ...prev,
                        [tabId]: prev[tabId].map((m) =>
                            m.id === placeholderId
                                ? { ...m, content: `Error: ${errorMessage}`, isAudioGenerating: false, audioProgress: undefined }
                                : m
                        ),
                    }));
                    return;
                }

                await processAudioSSEStream(
                    response,
                    tabId,
                    placeholderId,
                    skipUserMessage ? null : tempUserMessage.id,
                    conversationId!,
                );
            } catch (err) {
                console.error("Error generating audio:", err);
                const isNetworkError = err instanceof TypeError || (err instanceof Error && /network|fetch|abort/i.test(err.message));
                const errorMsg = isNetworkError
                    ? "Error de conexión. Intenta de nuevo."
                    : `Error: ${err instanceof Error ? err.message : "Error inesperado"}`;
                setTabMessages((prev) => ({
                    ...prev,
                    [tabId]: prev[tabId].map((m) =>
                        m.id === placeholderId
                            ? { ...m, content: errorMsg, content_type: "error" as const, isAudioGenerating: false, audioProgress: undefined }
                            : m
                    ),
                }));
            } finally {
                onRequestDone();
            }
        };

        // Fire all requests in parallel: first one creates user message, rest skip it
        const requests = placeholderIds.map((phId, i) =>
            fireAudioRequest(phId, i > 0)
        );
        // Don't await — they run in parallel and each calls onRequestDone when finished
        Promise.all(requests).catch(() => {});
    };

    // ==========================================
    // MUSIC GENERATION
    // ==========================================

    const sendMusicMessage = async () => {
        if (!activeTabId) return;

        let tabId = activeTabId;
        const currentTab = openTabs.find(t => t.id === tabId);
        let conversationId = tabConversations[tabId]?.id;

        // Si es un tab draft, crear la conversación real en BD
        if (currentTab?.isDraft || !conversationId) {
            const draftConv = tabConversations[tabId];
            const newConv = await createNewConversation(draftConv?.model_id);
            if (!newConv) return;
            conversationId = newConv.id;
            setTabConversations((prev) => ({...prev, [tabId]: newConv}));
            setOpenTabs((prev) =>
                prev.map((t) =>
                    t.id === tabId ? {...t, conversationId: newConv.id, title: newConv.title, isDraft: false} : t
                )
            );
        }

        // Create a temporary generating message
        const tempMusicMessageId = nextTempId();
        const musicMessageId = tempMusicMessageId + 1;

        // Add optimistic user message + generating model message
        setTabMessages((prev) => ({
            ...prev,
            [tabId]: [
                ...(prev[tabId] || []),
                {
                    id: tempMusicMessageId,
                    role: "user" as const,
                    content: musicSettings.prompts.map(p => p.text).filter(t => t.trim()).join(" + ") || "Generar musica",
                    content_type: "text" as const,
                    created_at: new Date().toISOString(),
                },
                {
                    id: musicMessageId,
                    role: "model" as const,
                    content: "",
                    content_type: "music" as const,
                    isMusicGenerating: true,
                    musicProgress: { status: "connecting" as MusicGenerationStatus, message: "Conectando..." },
                    created_at: new Date().toISOString(),
                },
            ],
        }));

        try {
            const response = await fetch(`/api/conversations/${conversationId}/messages/music`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({ musicSettings }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || "Error generando musica");
            }

            const reader = response.body?.getReader();
            if (!reader) throw new Error("No response body");
            const decoder = new TextDecoder();
            let buffer = "";

            while (true) {
                const {value, done} = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, {stream: true});
                const lines = buffer.split("\n\n");
                buffer = lines.pop() || "";

                for (const line of lines) {
                    if (!line.startsWith("data: ")) continue;
                    try {
                        const data = JSON.parse(line.slice(6));

                        if (data.type === "placeholders") {
                            // Server created DB placeholder messages for other users to see via polling
                            continue;
                        } else if (data.type === "user_message") {
                            setTabMessages((prev) => ({
                                ...prev,
                                [tabId]: prev[tabId].map((m) =>
                                    m.id === tempMusicMessageId ? {...m, id: data.id} : m
                                ),
                            }));
                        } else if (data.type === "progress") {
                            setTabMessages((prev) => ({
                                ...prev,
                                [tabId]: prev[tabId].map((m) =>
                                    m.id === musicMessageId
                                        ? {
                                            ...m,
                                            musicProgress: {
                                                status: data.status,
                                                message: data.message,
                                                percent: data.percent,
                                            },
                                        }
                                        : m
                                ),
                            }));
                        } else if (data.type === "saved") {
                            // Music was auto-saved to DB, update message with final data
                            setTabMessages((prev) => ({
                                ...prev,
                                [tabId]: prev[tabId].map((m) =>
                                    m.id === musicMessageId
                                        ? {
                                            ...m,
                                            id: data.messageId,
                                            music_url: data.musicUrl,
                                            music_duration: data.duration,
                                            music_config: data.config || musicSettings,
                                            isMusicGenerating: false,
                                            musicProgress: undefined,
                                        }
                                        : m
                                ),
                            }));
                        } else if (data.type === "error") {
                            setTabMessages((prev) => ({
                                ...prev,
                                [tabId]: prev[tabId].map((m) =>
                                    m.id === musicMessageId
                                        ? {
                                            ...m,
                                            content: `Error: ${data.message}`,
                                            content_type: "error" as const,
                                            isMusicGenerating: false,
                                            musicProgress: undefined,
                                        }
                                        : m
                                ),
                            }));
                        }
                    } catch (e) {
                        // Ignore parse errors
                    }
                }
            }

            fetchConversations();
        } catch (err) {
            console.error("Error generating music:", err);
            setTabMessages((prev) => ({
                ...prev,
                [tabId]: prev[tabId].map((m) =>
                    m.id === musicMessageId
                        ? {
                            ...m,
                            content: `Error: ${err instanceof Error ? err.message : "Error inesperado"}`,
                            content_type: "error" as const,
                            isMusicGenerating: false,
                            musicProgress: undefined,
                        }
                        : m
                ),
            }));
        } finally {
            // No-op: input is never blocked
        }
    };


    const getInitials = (name: string | null | undefined) => {
        if (!name) return "U";
        return name
            .split(" ")
            .map((n) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2);
    };

    const selectedProjectModel = projectModels.find((m) => m.model_id === selectedModelId);

    // ---- Navegación del menú superior ----
    // Claude (MCP) puede preguntar qué tiene abierto el usuario.
    useViewPresence(selectedProjectId, activeTabId ? tabConversations[activeTabId]?.id ?? null : null);

    const goHome = (screen: HomeScreen) => {
        const atRoot = window.location.pathname === "/";
        fromUrlHandled.current = true; // el usuario ya navegó: manda él, no la URL inicial
        setPendingWork(null);
        setActiveTabId(null);
        setSelectedProjectId(null);
        setSelectedClientId(null);
        // Entre pantallas de "/" la URL no cambia: la pantalla va en el historial
        // para que Atrás vuelva a la anterior.
        if (atRoot && screen !== homeScreen) window.history.pushState({...window.history.state, homeScreen: screen}, "");
        setHomeScreen(screen);
        fetchAllProjects();
    };
    const goClient = (clientId: number) => {
        fromUrlHandled.current = projectOpened.current = true;
        setActiveTabId(null);
        setSelectedProjectId(null);
        setSelectedClientId(clientId);
    };
    const openProject = (project: StudioProject) => {
        if (project.id === selectedProjectId) {
            showProjectPage();
            return;
        }
        fromUrlHandled.current = projectOpened.current = true;
        setActiveTabId(null);
        setSelectedClientId(project.client_id);
        setSelectedProjectId(project.id);
    };
    // Pantalla del proyecto, con las pestañas abiertas; Atrás vuelve a la que estaba.
    const showProjectPage = () => {
        if (activeTabId === null) return;
        const previous = activeTabId;
        setActiveTabId(null);
        if (navigation.clientSlug && navigation.projectSlug) {
            navigation.push(`/${navigation.clientSlug}/${navigation.projectSlug}`, () => {
                if (openTabsRef.current.some((t) => t.id === previous)) setActiveTabId(previous);
            });
        }
    };
    const openWork = (work: RecentWork) => {
        const project = allProjects.find((p) => p.id === work.project_id);
        if (!project) return;
        openProject(project);
        setPendingWork({projectId: work.project_id, conversationId: work.id});
    };
    // Claude pide abrir algo en esta ventana (abrir_en_pantalla). Si la persona
    // está en medio de algo, no se le cambia la pantalla: ve un aviso con "Abrir".
    const [viewer, setViewer] = useState<(ResultTarget & {projectId: number}) | null>(null);
    const closeViewer = useCallback(() => setViewer(null), []);
    const [screenRequest, setScreenRequest] = useState<ScreenRequest | null>(null);
    const openRequested = (request: ScreenRequest) => {
        const {project_id: projectId, conversation_id: conversationId, message_id: messageId} = request;
        setScreenRequest(null);
        setViewer(conversationId && messageId ? {conversationId, messageId, projectId} : null);
        if (conversationId && conversationId === (activeTabId ? tabConversations[activeTabId]?.id : null)) return;
        if (projectId === selectedProjectId) {
            if (conversationId) {
                void openCanvasById(conversationId);
                fetchConversations();
            } else showProjectPage();
            return;
        }
        const project = allProjects.find((p) => p.id === projectId);
        if (!project) {
            // Proyecto recién creado: todavía no está en la lista de esta ventana.
            void fetch(`/api/projects/${projectId}`).then((r) => (r.ok ? r.json() : null)).then((p) => {
                if (!p) return;
                fetchAllProjects();
                openProject(p);
                if (conversationId) setPendingWork({projectId, conversationId});
            }).catch(() => {});
            return;
        }
        openProject(project);
        if (conversationId) setPendingWork({projectId, conversationId});
    };
    useScreenRequests((request) => {
        const already = request.conversation_id !== null && request.conversation_id === (activeTabId ? tabConversations[activeTabId]?.id : null);
        if (!already && (screenIsBusy() || Object.values(sendingTabs).some(Boolean))) {
            setScreenRequest(request);
            return "asked";
        }
        openRequested(request);
        window.focus();
        return "opened";
    });
    // Enlace a un resultado: …/conversation/12?ver=345. La navegación limpia la
    // dirección al montar, después de este efecto.
    const linkedResult = useRef<ResultTarget | null>(null);
    useEffect(() => {
        const messageId = Number(new URLSearchParams(window.location.search).get("ver"));
        const conversationId = Number(/\/conversation\/(\d+)/.exec(window.location.pathname)?.[1]);
        if (messageId > 0 && conversationId > 0) linkedResult.current = {conversationId, messageId};
    }, []);
    useEffect(() => {
        const linked = linkedResult.current;
        if (!linked || !activeTabId || tabConversations[activeTabId]?.id !== linked.conversationId || !selectedProjectId) return;
        setViewer({...linked, projectId: selectedProjectId});
        linkedResult.current = null;
    }, [activeTabId, tabConversations, selectedProjectId]);

    const startCreate = (request: CreateRequest) => {
        launchTries.current = 0;
        openProject(request.project);
        setLaunch(request);
    };

    const openTabsRef = useRef(openTabs);
    useEffect(() => {
        openTabsRef.current = openTabs;
    }, [openTabs]);

    // La pantalla de "/" se guarda en su entrada del historial (Atrás / Adelante).
    useEffect(() => {
        if (window.location.pathname === "/" && !selectedClientId && !selectedProjectId && window.history.state?.homeScreen !== homeScreen) {
            window.history.replaceState({...window.history.state, homeScreen}, "");
        }
    }, [homeScreen, selectedClientId, selectedProjectId, navigation.clientSlug]);
    useEffect(() => {
        const onPopState = () => {
            if (window.location.pathname === "/") setHomeScreen(window.history.state?.homeScreen ?? "inicio");
        };
        window.addEventListener("popstate", onPopState);
        return () => window.removeEventListener("popstate", onPopState);
    }, []);

    // Abre el trabajo elegido en Inicio cuando su proyecto terminó de cargar.
    useEffect(() => {
        if (!pendingWork || selectedProjectId !== pendingWork.projectId || conversationsProjectId !== pendingWork.projectId) return;
        // Sin el slug del proyecto en la URL no se podría escribir la del trabajo.
        if (selectedClientId && !navigation.projectSlug) return;
        const conv = conversations.find((c) => c.id === pendingWork.conversationId);
        setPendingWork(null);
        if (conv) openConversationInTab(conv);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pendingWork, selectedProjectId, selectedClientId, conversationsProjectId, conversations, navigation.projectSlug]);

    // "Generar" desde Inicio: abre el proyecto, crea la pestaña del tipo pedido,
    // deja las opciones elegidas en el estado y recién ahí envía con las mismas
    // funciones que usa la conversación. Corre en cada render mientras hay un
    // pedido porque avanza de a un paso: cada cambio de estado gatilla el siguiente.
    useEffect(() => {
        if (!launch || selectedProjectId !== launch.project.id || configProjectId !== launch.project.id || conversationsProjectId !== launch.project.id) return;

        if (launch.tabId === undefined) {
            const {type, modelId} = launch;
            const pending = launch;
            setLaunch({...pending, tabId: -1});
            void handleNewTab(modelId, type).then((tabId) => {
                if (tabId === undefined) {
                    alert("El proyecto ya no tiene habilitado ese tipo de generación.");
                    setLaunch(null);
                } else setLaunch({...pending, tabId});
            });
            return;
        }
        if (launch.tabId === -1 || activeTabId !== launch.tabId) return;

        const engine = launch.type === "audio_hd" ? "chirp" : "gemini";
        const steps: [boolean, () => void][] = [
            [newConversationType === launch.type, () => setNewConversationType(launch.type)],
            [selectedConfigModelId === launch.modelId, () => setSelectedConfigModelId(launch.modelId)],
            [systemInstruction === "", () => setSystemInstruction("")],
        ];
        if (launch.type === "image") {
            steps.push(
                [imageAspectRatio === launch.aspectRatio, () => setImageAspectRatio(launch.aspectRatio!)],
                [imageSize === launch.size, () => setImageSize(launch.size!)],
                [numberOfImages === launch.count, () => setNumberOfImages(launch.count!)],
            );
        } else if (launch.type === "video") {
            steps.push(
                [videoAspectRatio === launch.aspectRatio, () => setVideoAspectRatio(launch.aspectRatio as VideoAspectRatio)],
                [videoDuration === launch.duration, () => setVideoDuration(launch.duration as VideoDuration)],
                [videoResolution === launch.resolution, () => setVideoResolution(launch.resolution as VideoResolution)],
                [videoNegativePrompt === "", () => setVideoNegativePrompt("")],
            );
        } else if (launch.type === "music") {
            const wanted = {...DEFAULT_MUSIC_SETTINGS, prompts: [{text: launch.prompt, weight: 1}], duration: launch.duration!};
            steps.push([musicSettings.prompts[0]?.text === launch.prompt && musicSettings.duration === launch.duration, () => setMusicSettings(wanted)]);
        } else if (launch.type === "audio" || launch.type === "audio_hd") {
            steps.push(
                [audioTTSEngine === engine, () => setAudioTTSEngine(engine)],
                [!audioMultiSpeaker, () => setAudioMultiSpeaker(false)],
                [audioVoiceId === launch.voiceId, () => setAudioVoiceId(launch.voiceId as AudioVoiceId)],
                [audioStylePrompt === "", () => setAudioStylePrompt("")],
            );
        }
        const missing = steps.filter(([done]) => !done);
        if (missing.length > 0) {
            // Algún efecto insiste en otro valor: no se envía algo distinto a lo
            // pedido; el texto queda en la conversación para revisarlo.
            if (++launchTries.current > 5) {
                setReusePrompt(launch.prompt);
                setLaunch(null);
                return;
            }
            missing.forEach(([, apply]) => apply());
            return;
        }

        const {type, prompt, files, modelId} = launch;
        setLaunch(null);
        if (type === "image") {
            const modelKey = imageTypeConfig?.models.find((m) => m.id === modelId)?.model_id ?? "";
            void sendMessage(prompt, files, undefined, {
                aspectRatio: launch.aspectRatio!,
                size: launch.size!,
                isImagen4: ["imagen-4", "grok-imagine-image", "kling-omni-image"].some((k) => modelKey.includes(k)),
                numberOfImages: launch.count,
                supportsMultiImage: isNanoBananaModelId(modelKey),
            });
        } else if (type === "video") {
            void sendVideoMessage(prompt, undefined, undefined, 1, {firstFrame: files[0]?.dataUrl ?? null, lastFrame: null});
        } else if (type === "music") {
            void sendMusicMessage();
        } else if (type === "text") {
            void sendMessage(prompt, files);
        } else {
            void sendAudioMessage(prompt, undefined, modelId, 1);
        }
    });

    // Se usa en la pestaña "Generaciones" y en Resultados del proyecto.
    const reuseFromGallery = async (prompt: string, type: GenerationType, modelMessageId?: number) => {
        setReusePrompt(prompt);
        setNewConversationType(type);
        // Imágenes de referencia con que se generó
        if (modelMessageId) {
            try {
                const res = await fetch(`/api/messages/${modelMessageId}/reference-images`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.images && data.images.length > 0) {
                        setReuseImages(data.images.map((img: { url: string }) => img.url));
                    }
                }
            } catch (err) {
                console.error("Error fetching reference images:", err);
            }
        }
        handleNewTab(undefined, type);
    };

    const isAdminUser = session?.user?.role === "admin";
    const selectedClient = clients.find((c) => c.id === selectedClientId) ?? null;
    const currentProject = allProjects.find((p) => p.id === selectedProjectId) ?? null;
    const canvasEnabled = configProjectId === selectedProjectId && generationConfig.some((c) => c.generation_type === "canvas" && c.is_enabled);

    // Prevent hydration mismatch by not rendering until mounted
    if (!mounted) {
        return (
            <div className="flex h-screen bg-background items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary"/>
            </div>
        );
    }

    return (
        <div className="flex h-dvh flex-col bg-background">
            <DeploymentBanner />
            <TopNav
                screen={selectedClientId || selectedProjectId ? null : homeScreen}
                onScreen={goHome}
                onCreate={() => (selectedProjectId ? setShowNewConversationModal(true) : goHome("inicio"))}
                projects={allProjects}
                project={currentProject}
                onSelectProject={openProject}
                onCreateProject={canCreateProjects ? () => setCreateProjectOpen(true) : undefined}
                hasCalculator={hasCalculatorAccess}
            />
            <div className="relative flex min-h-0 flex-1">
            {/* Trabajos del proyecto, al lado de la conversación abierta */}
            {selectedProjectId && activeTabId !== null && leftSidebarOpen && (
                <>
                <button type="button" aria-label="Cerrar panel" onClick={() => setLeftSidebarOpen(false)} className="absolute inset-0 z-30 bg-black/50 md:hidden" />
                <div className="flex w-60 shrink-0 flex-col border-r bg-sidebar max-md:absolute max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-72 max-md:shadow-2xl">
                    <div className="flex items-center gap-1 px-2 py-2">
                        <button
                            type="button"
                            onClick={showProjectPage}
                            title="Ver el proyecto"
                            className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-xl px-2 text-sm font-semibold hover:bg-accent"
                        >
                            <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
                            <span className="truncate">{currentProject?.title ?? "Proyecto"}</span>
                        </button>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setShowNewConversationModal(true)}
                            disabled={!generationConfig.some(c => c.is_enabled)}
                            title="Crear"
                            aria-label="Crear"
                        >
                            <Plus className="h-4 w-4"/>
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setLeftSidebarOpen(false)} title="Cerrar panel" aria-label="Cerrar panel">
                            <PanelLeftClose className="h-4 w-4"/>
                        </Button>
                    </div>
                    <div className="px-4 pb-2">
                        <CreditBadge clientId={selectedClientId} />
                    </div>

                    {/* Producción projects (admin-only in MVP) */}
                    {PRODUCTION_ENABLED && selectedClientId && session?.user?.role === "admin" && (
                        <ClientProductionProjects clientId={selectedClientId} />
                    )}

                    {/* Conversations List - Only when project is selected */}
                    {selectedProjectId && (
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {loadingConversations ? (
                            <div className="flex justify-center py-4">
                                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground"/>
                            </div>
                        ) : conversations.length === 0 ? (
                            <div className="text-center text-muted-foreground text-sm py-4">
                                Sin conversaciones
                            </div>
                        ) : (
                            conversations.map((conv) => {
                                const isOpenInTab = openTabs.some((t) => t.conversationId === conv.id);
                                return (
                                    <div
                                        key={conv.id}
                                        onClick={() => {
                                            openConversationInTab(conv);
                                            if (isPhone()) setLeftSidebarOpen(false);
                                        }}
                                        className={`group flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                                            isOpenInTab
                                                ? "bg-accent text-foreground"
                                                : "hover:bg-accent text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        {getConversationIcon(conv.generation_type, "h-4 w-4 shrink-0")}
                                        <div className="flex-1 min-w-0">
                                            <div
                                                className="text-sm truncate"
                                                title={conv.title?.trim() ? conv.title : undefined}
                                            >
                                                {conv.title}
                                            </div>
                                        </div>
                                        <button
                                            onClick={(e) => archiveConversation(conv.id, e)}
                                            className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 p-1 hover:bg-background rounded transition-opacity"
                                            title="Archivar conversación"
                                        >
                                            <Archive className="h-3.5 w-3.5"/>
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>
                    )}

                </div>
                </>
            )}

            {/* Main Chat Area */}
            {selectedProjectId ? (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                    {/* Tabs Bar */}
                    {openTabs.length > 0 && (
                        <ConversationTabs
                            tabs={openTabs}
                            activeTabId={activeTabId}
                            onTabClick={setActiveTabId}
                            onTabClose={handleTabClose}
                            onTabRename={async (tabId, conversationId, newTitle) => {
                              try {
                                const res = await fetch(`/api/conversations/${conversationId}`, {
                                  method: "PUT",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ title: newTitle }),
                                });
                                if (res.ok) {
                                  setOpenTabs((prev) =>
                                    prev.map((t) => t.id === tabId ? { ...t, title: newTitle } : t)
                                  );
                                  setConversations((prev) =>
                                    prev.map((c) => c.id === conversationId ? { ...c, title: newTitle } : c)
                                  );
                                }
                              } catch (err) {
                                console.error("Error renaming conversation:", err);
                              }
                            }}
                            onNewTab={() => setShowNewConversationModal(true)}
                            disabled={isSending}
                        />
                    )}

                    {/* Content Area - with floating sidebar toggles */}
                    <div className="relative flex-1 flex flex-col overflow-hidden">
                        {/* Floating toggle for left sidebar */}
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setLeftSidebarOpen(!leftSidebarOpen)}
                            className={cn(
                                "absolute top-2 left-2 z-20 h-8 w-8 max-md:top-[15px] max-md:h-10 max-md:w-10 max-md:rounded-xl bg-background/80 backdrop-blur-sm border border-border/50 shadow-sm",
                                (leftSidebarOpen || isFullConversation || activeTabId === null) && "hidden"
                            )}
                            title="Abrir panel izquierdo"
                        >
                            <PanelLeft className="h-4 w-4"/>
                        </Button>

                        {/* Floating toggle for right sidebar */}
                        {activeTabId !== null && !activeTab?.isGallery && !isAudioConversation && !isMusicConversation && !isFullConversation && !isCanvasConversation && (
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setRightSidebarOpen(!rightSidebarOpen)}
                                className={cn(
                                    "absolute top-2 right-2 z-20 h-8 w-8 max-md:top-[15px] max-md:h-10 max-md:w-10 max-md:rounded-xl bg-background/80 backdrop-blur-sm border border-border/50 shadow-sm",
                                    rightSidebarOpen && "hidden"
                                )}
                                title="Abrir panel derecho"
                            >
                                <PanelRight className="h-4 w-4"/>
                            </Button>
                        )}

                    {/* Content Area */}
                    {activeTabId === null ? (
                        currentProject && (
                            <ProjectView
                                key={currentProject.id}
                                project={currentProject}
                                works={conversations}
                                loading={loadingConversations || conversationsProjectId !== selectedProjectId}
                                archived={archivedConversations}
                                loadingArchived={loadingArchived}
                                onLoadArchived={fetchArchivedConversations}
                                onOpenWork={(conv) => openConversationInTab(conv)}
                                onOpenArchived={(conv) => openConversationInTab({...conv, isArchived: true})}
                                onArchive={archiveConversation}
                                onOpenClient={() => (currentProject.client_id ? goClient(currentProject.client_id) : goHome("proyectos"))}
                                favorite={favoriteProjectIds.has(currentProject.id)}
                                onToggleFavorite={() => toggleProjectFavorite(currentProject.id)}
                                onCreate={() => setShowNewConversationModal(true)}
                                canCreate={generationConfig.some((c) => c.is_enabled)}
                                onNewCanvas={canvasEnabled ? () => {
                                    setNewConversationType("canvas");
                                    handleNewTab(undefined, "canvas");
                                } : undefined}
                                credits={<CreditBadge clientId={selectedClientId} />}
                                results={
                                    <GenerationsGallery
                                        projectId={currentProject.id}
                                        currentUserId={Number(session?.user?.id) || 0}
                                        onOpenConversation={handleOpenConversationFromGallery}
                                        onReusePrompt={reuseFromGallery}
                                    />
                                }
                            />
                        )
                    ) : activeTab?.isGallery ? (
                        /* Gallery View */
                        <div className="flex-1 overflow-hidden">
                            <GenerationsGallery
                                projectId={selectedProjectId!}
                                currentUserId={Number(session?.user?.id) || 0}
                                onOpenConversation={handleOpenConversationFromGallery}
                                onReusePrompt={reuseFromGallery}
                            />
                        </div>
                    ) : isFullConversation && activeTabId !== null ? (
                        /* Full Mode (Estudio) Workspace */
                        <FullModeWorkspace
                            conversationId={tabConversations[activeTabId]?.id || 0}
                            onEnsureConversation={ensureActiveConversation}
                            projectId={selectedProjectId!}
                            messages={messages}
                            isSending={false}
                            generationConfig={generationConfig}
                            selectedConfigModelId={selectedConfigModelId}
                            onSelectConfigModel={setSelectedConfigModelId}
                            onSendImage={sendMessage}
                            onSendVideo={sendVideoMessage}
                            onToggleFavorite={handleToggleFavorite}
                            onArchiveMessage={handleArchiveMessage}
                            videoDuration={videoDuration}
                            videoAspectRatio={videoAspectRatio}
                            videoResolution={videoResolution}
                            videoAudioEnabled={videoAudioEnabled}
                            videoNegativePrompt={videoNegativePrompt}
                            onVideoSettingsChange={(s) => {
                                if (s.duration !== undefined) setVideoDuration(s.duration);
                                if (s.aspectRatio !== undefined) setVideoAspectRatio(s.aspectRatio as VideoAspectRatio);
                                if (s.resolution !== undefined) setVideoResolution(s.resolution as VideoResolution);
                                if (s.audioEnabled !== undefined) setVideoAudioEnabled(s.audioEnabled);
                                if (s.negativePrompt !== undefined) setVideoNegativePrompt(s.negativePrompt);
                            }}
                            imageAspectRatio={imageAspectRatio}
                            imageSize={imageSize}
                            imageNegativePrompt={imageNegativePrompt}
                            numberOfImages={numberOfImages}
                            onImageSettingsChange={(s) => {
                                if (s.aspectRatio !== undefined) setImageAspectRatio(s.aspectRatio as ImagenAspectRatio);
                                if (s.size !== undefined) setImageSize(s.size as ImagenResolution);
                                if (s.negativePrompt !== undefined) setImageNegativePrompt(s.negativePrompt);
                                if (s.numberOfImages !== undefined) setNumberOfImages(s.numberOfImages);
                            }}
                            reusePrompt={reusePrompt}
                            onReusePromptUsed={() => setReusePrompt(null)}
                            isAdmin={session?.user?.role === "admin"}
                            leftSidebarOpen={leftSidebarOpen}
                            onToggleLeftSidebar={() => setLeftSidebarOpen(!leftSidebarOpen)}
                            currentUserId={Number(session?.user?.id) || 0}
                        />
                    ) : isCanvasConversation && activeTabId !== null ? (
                        /* Canvas Node Workspace */
                        <CanvasWorkspace
                            key={activeTabId}
                            conversationId={tabConversations[activeTabId]?.id || 0}
                            projectId={selectedProjectId!}
                            generationConfig={generationConfig}
                            onOpenCanvas={openCanvasById}
                            focusNodeId={canvasFocus && canvasFocus.conversationId === tabConversations[activeTabId]?.id ? canvasFocus.nodeId : undefined}
                            onFocusHandled={() => setCanvasFocus(null)}
                            onConversationCreated={(newId: number) => {
                                if (!activeTabId) return;
                                setTabConversations((prev) => ({
                                    ...prev,
                                    [activeTabId]: { ...prev[activeTabId], id: newId },
                                }));
                                setOpenTabs((prev) =>
                                    prev.map((t) =>
                                        t.id === activeTabId
                                            ? { ...t, conversationId: newId, isDraft: false }
                                            : t
                                    )
                                );
                                // Update URL to reflect the new conversation
                                if (navigation.projectSlug) {
                                    navigation.replace(`/${navigation.clientSlug}/${navigation.projectSlug}/conversation/${newId}`);
                                }
                            }}
                        />
                    ) : isAudioConversation && activeTabId !== null ? (
                        /* TTS Composer View - Split layout with history column (expanded since no right sidebar) */
                        <div className="flex-1 flex overflow-hidden">
                            {/* Left: TTSComposer */}
                            <div className="flex-1 overflow-y-auto max-w-2xl mx-auto">
                                <TTSComposer
                                    voiceId={audioVoiceId}
                                    multiSpeaker={audioMultiSpeaker}
                                    speakerConfig={audioSpeakerConfig}
                                    stylePrompt={audioStylePrompt}
                                    outputFormat={audioOutputFormat}
                                    ttsEngine={audioTTSEngine}
                                    lockedEngine={currentConversation?.generation_type === "audio_hd"}
                                    chirpAvailable={false}
                                    models={currentTypeConfig?.models ?? []}
                                    selectedModelId={selectedConfigModelId}
                                    onSelectModel={setSelectedConfigModelId}
                                    speakingRate={audioSpeakingRate}
                                    locale={audioLocale}
                                    disabled={isSending}
                                    isGenerating={(() => {
                                        const msgs = tabMessages[activeTabId] || [];
                                        return msgs.some(m => m.isAudioGenerating);
                                    })()}
                                    generationProgress={(() => {
                                        const msgs = tabMessages[activeTabId] || [];
                                        const generatingMsg = msgs.find(m => m.isAudioGenerating);
                                        return generatingMsg?.audioProgress;
                                    })()}
                                    restoreData={audioRestoreData}
                                    numVariations={audioNumVariations}
                                    onGenerate={(text, speakers, numVariations) => {
                                        if (speakers) {
                                            // Multi-speaker mode
                                            setAudioSpeakerConfig(speakers);
                                            setAudioMultiSpeaker(true);
                                        }
                                        sendAudioMessage(text, speakers || undefined, selectedConfigModelId, numVariations);
                                    }}
                                    onSettingsChange={(settings) => {
                                        if (settings.voiceId !== undefined) {
                                            setAudioVoiceId(settings.voiceId);
                                            handleSettingChange("audio_voice_id", settings.voiceId);
                                        }
                                        if (settings.stylePrompt !== undefined) {
                                            setAudioStylePrompt(settings.stylePrompt);
                                            handleSettingChange("audio_style_prompt", settings.stylePrompt);
                                        }
                                        if (settings.multiSpeaker !== undefined) {
                                            setAudioMultiSpeaker(settings.multiSpeaker);
                                            handleSettingChange("audio_multi_speaker", settings.multiSpeaker);
                                        }
                                        if (settings.speakerConfig !== undefined) {
                                            setAudioSpeakerConfig(settings.speakerConfig);
                                            handleSettingChange("audio_speaker_config", settings.speakerConfig);
                                        }
                                        if (settings.outputFormat !== undefined) {
                                            setAudioOutputFormat(settings.outputFormat);
                                            handleSettingChange("audio_output_format", settings.outputFormat);
                                        }
                                        if (settings.ttsEngine !== undefined) {
                                            setAudioTTSEngine(settings.ttsEngine);
                                            handleSettingChange("audio_tts_engine", settings.ttsEngine);
                                        }
                                        if (settings.speakingRate !== undefined) {
                                            setAudioSpeakingRate(settings.speakingRate);
                                            handleSettingChange("audio_speaking_rate", settings.speakingRate);
                                        }
                                        if (settings.locale !== undefined) {
                                            setAudioLocale(settings.locale);
                                            handleSettingChange("audio_locale", settings.locale);
                                        }
                                        if (settings.numVariations !== undefined) {
                                            setAudioNumVariations(settings.numVariations);
                                        }
                                    }}
                                    onRestoreHandled={() => setAudioRestoreData(null)}
                                />
                            </div>
                            {/* Right: Audio Generation History Column - wider now */}
                            <div className="w-96 border-l border-border/50 bg-card/50 overflow-y-auto p-4">
                                <AudioGenerationHistory
                                    messages={tabMessages[activeTabId] || []}
                                    onRestore={(data) => setAudioRestoreData(data)}
                                    onToggleFavorite={handleToggleFavorite}
                                    onArchive={handleArchiveMessage}
                                />
                            </div>
                        </div>
                    ) : isMusicConversation && activeTabId !== null ? (
                        /* Music Composer View - Settings (left, flex-1) + History (right, w-96) */
                        <div className="flex-1 flex overflow-hidden">
                            {/* Left: Music Settings (expanded) */}
                            <div className="flex-1 border-r border-border/50 bg-card/50 overflow-y-auto">
                                <MusicSettings
                                    settings={musicSettings}
                                    disabled={isSending}
                                    isGenerating={(() => {
                                        const msgs = tabMessages[activeTabId] || [];
                                        return msgs.some(m => m.isMusicGenerating);
                                    })()}
                                    generationProgress={(() => {
                                        const msgs = tabMessages[activeTabId] || [];
                                        const generatingMsg = msgs.find(m => m.isMusicGenerating);
                                        return generatingMsg?.musicProgress;
                                    })()}
                                    onChange={(partial) => {
                                        setMusicSettings(prev => ({...prev, ...partial}));
                                    }}
                                    onGenerate={sendMusicMessage}
                                />
                            </div>
                            {/* Right: History panel */}
                            <div className="w-96 overflow-y-auto p-4">
                                {(() => {
                                    const msgs = tabMessages[activeTabId] || [];
                                    const modelMsgs = msgs.filter(m => m.role === "model");
                                    const musicFiles = modelMsgs.filter(m => m.music_url || m.isMusicGenerating || isRemoteGenerating(m));
                                    const errorMsgs = modelMsgs.filter(m => m.content_type === "error");
                                    const fileCount = musicFiles.filter(m => m.music_url && !m.isMusicGenerating).length;
                                    const hasHistory = musicFiles.length > 0 || errorMsgs.length > 0;

                                    if (!hasHistory) {
                                        return (
                                            <div className="flex items-center justify-center h-full text-muted-foreground">
                                                <div className="text-center">
                                                    <Music className="h-12 w-12 mx-auto mb-3 opacity-30" />
                                                    <p className="text-sm">Los archivos generados aparecerán aquí</p>
                                                </div>
                                            </div>
                                        );
                                    }

                                    // Combine music files and errors, sorted by id desc
                                    const historyItems = [...musicFiles, ...errorMsgs].sort((a, b) => b.id - a.id);

                                    return (
                                        <div className="space-y-3">
                                            <div className="flex items-center gap-2 mb-2">
                                                <h3 className="text-sm font-semibold text-foreground">Historial</h3>
                                                {fileCount > 0 && (
                                                    <span className="text-xs bg-teal-500/20 text-teal-600 dark:text-teal-400 rounded-full px-2 py-0.5">
                                                        {fileCount}
                                                    </span>
                                                )}
                                            </div>
                                            {historyItems.map((msg) => {
                                                // Error messages
                                                if (msg.content_type === "error") {
                                                    return (
                                                        <div key={msg.id} className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-200/30 dark:border-red-800/30">
                                                            <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                                                            <p className="text-xs text-red-600 dark:text-red-400 line-clamp-3">{msg.content}</p>
                                                        </div>
                                                    );
                                                }
                                                // Generating in progress — shown only in MusicSettings
                                                if (msg.isMusicGenerating) return null;
                                                // Empezada fuera de esta pestaña (Claude, otra persona)
                                                if (isRemoteGenerating(msg)) {
                                                    return (
                                                        <div key={msg.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-card p-4 text-sm font-medium">
                                                            <Loader2 className="h-5 w-5 animate-spin text-primary" /> Generando música...
                                                        </div>
                                                    );
                                                }
                                                if (!msg.music_url) return null;
                                                return (
                                                    <MusicPlayer
                                                        key={msg.id}
                                                        musicUrl={msg.music_url}
                                                        duration={msg.music_duration ?? undefined}
                                                        config={msg.music_config}
                                                        onReuse={msg.music_config ? () => {
                                                            setMusicSettings({...msg.music_config!});
                                                        } : undefined}
                                                    />
                                                );
                                            })}
                                            <div ref={messagesEndRef} />
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>
                    ) : (
                        /* Mensajes. En teléfono, espacio arriba para los botones de los paneles. */
                        <div className="flex-1 overflow-y-auto p-4 max-md:px-3 max-md:pt-16">
                            {messages.length === 0 ? (
                                <div className="flex flex-col items-center justify-center h-full text-center">
                                    <div className="flex items-center gap-3 mb-3">
                                        <div className="w-16 h-16 rounded-lg bg-gradient-to-br from-yellow-400 to-yellow-500 flex items-center justify-center text-black font-bold text-2xl">
                                            PS
                                        </div>
                                    </div>
                                    <p className="text-muted-foreground max-w-md">
                                        Comienza una conversación con los modelos de IA disponibles. Escribe tu
                                        mensaje abajo para empezar.
                                    </p>
                                </div>
                            ) : (
                                <div className="max-w-4xl mx-auto space-y-4">
                                    {messages.map((msg, msgIndex) => {
                                        // Check if this message should be shown as ignored
                                        // User messages: check their own ignore_in_context flag
                                        // Model messages: check if the previous user message is ignored
                                        const isIgnored = msg.role === "user"
                                            ? msg.ignore_in_context
                                            : (msgIndex > 0 && messages[msgIndex - 1]?.role === "user" && messages[msgIndex - 1]?.ignore_in_context);

                                        return (
                                        <div
                                            key={msg.id}
                                            className={`group flex gap-3 ${msg.role === "user" ? "justify-end" : ""}`}
                                        >
                                            {msg.role === "model" && (
                                                <div
                                                    title={msg.created_at ? formatDateTimeLocal(msg.created_at) : undefined}
                                                    className={`w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0 ${isIgnored ? "opacity-40" : ""} ${msg.isStreaming ? "" : "max-md:hidden"}`}
                                                >
                                                    {msg.isStreaming ? (
                                                        <Loader2 className="h-4 w-4 text-primary animate-spin"/>
                                                    ) : (
                                                        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-yellow-400 to-yellow-500 flex items-center justify-center text-black font-bold text-sm">
                                                            PS
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                            <div
                                                className={`relative max-w-[80%] max-md:min-w-0 max-md:max-w-full rounded-2xl px-4 py-3 max-md:px-3 ${
                                                    msg.role === "user"
                                                        ? "bg-accent text-foreground"
                                                        : "bg-card border border-border/50"
                                                } ${isIgnored ? "opacity-60" : ""}`}
                                            >
                                                {/* Ignored badge overlay */}
                                                {isIgnored && (
                                                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                                                        <div className="bg-orange-500/90 text-white text-xs font-medium px-2 py-0.5 rounded-full shadow-sm flex items-center gap-1">
                                                            <EyeOff className="h-3 w-3" />
                                                            <span>Ignorado</span>
                                                        </div>
                                                    </div>
                                                )}
                                                {/* Favorite star for model messages with assets */}
                                                {msg.role === "model" && (msg.image_url || msg.video_url || msg.audio_url) && (
                                                    <button
                                                        onClick={() => handleToggleFavorite(msg.id)}
                                                        className={`absolute -top-2 -right-2 p-1 rounded-full transition-all z-10 ${
                                                            msg.is_favorite
                                                                ? "bg-yellow-500/20 text-yellow-400"
                                                                : "bg-card border border-border/50 text-muted-foreground opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:text-yellow-400"
                                                        }`}
                                                        title={msg.is_favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
                                                    >
                                                        <Star className={`h-4 w-4 ${msg.is_favorite ? "fill-yellow-400" : ""}`} />
                                                    </button>
                                                )}
                                                {/* Seed button for model messages with generation_seed (image or video) */}
                                                {msg.role === "model" && msg.generation_seed != null && msg.generation_seed !== 0 && (msg.image_url || msg.video_url) && (
                                                    <button
                                                        onClick={() => {
                                                            if (selectedSeed === msg.generation_seed) {
                                                                // Deselect
                                                                setSelectedSeed(null);
                                                                setSeedPrompt(null);
                                                            } else {
                                                                // Select seed and find the original prompt
                                                                setSelectedSeed(msg.generation_seed!);
                                                                // Find the user message that preceded this model message
                                                                const currentMessages = tabMessages[activeTabId!] || [];
                                                                const msgIndex = currentMessages.findIndex(m => m.id === msg.id);
                                                                if (msgIndex > 0) {
                                                                    // Look backwards for the user message
                                                                    for (let i = msgIndex - 1; i >= 0; i--) {
                                                                        if (currentMessages[i].role === "user" && currentMessages[i].content) {
                                                                            setSeedPrompt(currentMessages[i].content);
                                                                            break;
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                        }}
                                                        className={`absolute top-5 -right-2 p-1 rounded-full transition-all z-10 ${
                                                            selectedSeed === msg.generation_seed
                                                                ? "bg-purple-500/20 text-purple-400"
                                                                : "bg-card border border-border/50 text-muted-foreground opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:text-purple-400"
                                                        }`}
                                                        title={selectedSeed === msg.generation_seed ? "Deseleccionar seed" : `Usar seed ${msg.generation_seed} en proxima generacion`}
                                                    >
                                                        <Dices className={`h-4 w-4 ${selectedSeed === msg.generation_seed ? "fill-purple-400" : ""}`} />
                                                    </button>
                                                )}
                                                {/* Reuse prompt button for model messages with image/video */}
                                                {msg.role === "model" && (msg.image_url || msg.video_url) && !msg.audio_url && (
                                                    <button
                                                        onClick={() => {
                                                            const currentMessages = tabMessages[activeTabId!] || [];
                                                            const msgIndex = currentMessages.findIndex(m => m.id === msg.id);
                                                            if (msgIndex > 0) {
                                                                for (let i = msgIndex - 1; i >= 0; i--) {
                                                                    if (currentMessages[i].role === "user" && currentMessages[i].content) {
                                                                        setReusePrompt(currentMessages[i].content);
                                                                        // Restaurar imágenes de referencia del mensaje usuario
                                                                        const userMsg = currentMessages[i];
                                                                        if (userMsg.images && userMsg.images.length > 0) {
                                                                            setReuseImages(userMsg.images.map((img: { url: string }) => img.url));
                                                                        } else if (userMsg.image_url) {
                                                                            setReuseImages([userMsg.image_url]);
                                                                        } else {
                                                                            setReuseImages([]);
                                                                        }
                                                                        break;
                                                                    }
                                                                }
                                                            }
                                                        }}
                                                        className={`absolute ${msg.generation_seed != null && msg.generation_seed !== 0 ? "top-12" : "top-5"} -right-2 p-1 rounded-full transition-all z-10 bg-card border border-border/50 text-muted-foreground opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:text-blue-400`}
                                                        title="Reusar prompt"
                                                    >
                                                        <RotateCcw className="h-4 w-4" />
                                                    </button>
                                                )}
                                                {/* Ignore in context button - only for user messages */}
                                                {!activeTab?.isArchived && msg.role === "user" && (
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleToggleIgnoreContext(msg.id);
                                                        }}
                                                        className={`absolute -top-2 -left-2 p-1.5 rounded-full transition-all z-20 ${
                                                            msg.ignore_in_context
                                                                ? "bg-orange-500/20 text-orange-400 border border-orange-500/30"
                                                                : "bg-card border border-border/50 text-muted-foreground opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:text-orange-400 hover:border-orange-500/30"
                                                        }`}
                                                        title={msg.ignore_in_context ? "Incluir en contexto" : "Ignorar en contexto (este mensaje y su respuesta)"}
                                                    >
                                                        <EyeOff className="h-3.5 w-3.5" />
                                                    </button>
                                                )}
                                                {/* Thinking/reasoning content */}
                                                {msg.thought && msg.role === "model" && (
                                                    <details className="mb-2 rounded-lg border border-purple-500/20 bg-purple-500/5 overflow-hidden">
                                                        <summary className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-purple-600 dark:text-purple-400 cursor-pointer hover:bg-purple-500/10 transition-colors select-none">
                                                            <Brain className="w-3.5 h-3.5" />
                                                            Razonamiento {msg.isStreaming && <span className="animate-pulse">...</span>}
                                                        </summary>
                                                        <div className="px-3 py-2 text-sm text-muted-foreground border-t border-purple-500/20 prose prose-sm dark:prose-invert prose-p:text-muted-foreground prose-headings:text-muted-foreground prose-strong:text-muted-foreground prose-code:text-muted-foreground max-w-none">
                                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                                {msg.thought}
                                                            </ReactMarkdown>
                                                        </div>
                                                    </details>
                                                )}
                                                <MessageContent
                                                    content={msg.content}
                                                    contentType={msg.content_type}
                                                    imageUrl={msg.image_url}
                                                    videoUrl={msg.video_url}
                                                    videoDuration={msg.video_duration}
                                                    videoHasAudio={msg.video_has_audio}
                                                    videoAspectRatio={msg.video_aspect_ratio || videoAspectRatio}
                                                    isVideoGenerating={msg.isVideoGenerating}
                                                    videoProgress={msg.videoProgress}
                                                    audioUrl={msg.audio_url}
                                                    audioDuration={msg.audio_duration}
                                                    audioMimeType={msg.audio_mime_type}
                                                    audioVoiceConfig={msg.audio_voice_config}
                                                    isAudioGenerating={msg.isAudioGenerating}
                                                    audioProgress={msg.audioProgress}
                                                    musicUrl={msg.music_url}
                                                    musicDuration={msg.music_duration}
                                                    musicConfig={msg.music_config}
                                                    isMusicGenerating={msg.isMusicGenerating}
                                                    musicProgress={msg.musicProgress}
                                                    isUser={msg.role === "user"}
                                                    isStreaming={msg.isStreaming}
                                                    allowImageSelection={!activeTab?.isArchived && !!msg.image_url}
                                                    isImageSelected={msg.image_url ? (
                                                        isKlingVideoProvider && isVideoConversation && generationMode === "video"
                                                            ? selectedKlingAssets.some(a => a.url === msg.image_url)
                                                            : selectedConversationImages.includes(msg.image_url)
                                                    ) : false}
                                                    imageAssetLabel={
                                                        isKlingVideoProvider && isVideoConversation && generationMode === "video" && msg.image_url
                                                            ? (() => {
                                                                const idx = selectedKlingAssets.findIndex(a => a.url === msg.image_url);
                                                                return idx >= 0 ? `asset${idx + 1}` : undefined;
                                                            })()
                                                            : undefined
                                                    }
                                                    onImageSelect={handleConversationImageSelect}
                                                    allowVideoSelection={!activeTab?.isArchived && !!msg.video_url && isKlingVideoProvider && !isKlingV26 && isVideoConversation && generationMode === "video"}
                                                    isVideoSelected={msg.video_url ? selectedKlingAssets.some(a => a.url === msg.video_url) : false}
                                                    videoAssetLabel={
                                                        msg.video_url
                                                            ? (() => {
                                                                const idx = selectedKlingAssets.findIndex(a => a.url === msg.video_url);
                                                                return idx >= 0 ? `asset${idx + 1}` : undefined;
                                                            })()
                                                            : undefined
                                                    }
                                                    onVideoSelect={handleConversationVideoSelect}
                                                    onViewImage={msg.role === "model" && msg.image_url ? () => setViewingImageMessage(msg) : undefined}
                                                    onViewVideo={msg.role === "model" && msg.video_url ? () => setViewingVideoMessage(msg) : undefined}
                                                    userName={msg.user_name}
                                                    userImage={msg.user_image}
                                                    status={msg.status}
                                                />
                                                {/* Grounding Sources */}
                                                {msg.role === "model" && msg.grounding_data && msg.grounding_data.sources?.length > 0 && !msg.isStreaming && (
                                                    <div className="mt-3 pt-3 border-t border-border/30">
                                                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
                                                            <Globe className="h-3 w-3" />
                                                            <span>Fuentes</span>
                                                        </div>
                                                        <div className="flex flex-wrap gap-2">
                                                            {msg.grounding_data.sources
                                                                .filter((s, i, arr) => arr.findIndex(x => x.uri === s.uri) === i)
                                                                .map((source, idx) => (
                                                                <a
                                                                    key={idx}
                                                                    href={source.uri}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-muted/50 border border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                                                    title={source.uri}
                                                                >
                                                                    <span className="truncate max-w-[200px]">{source.title || source.domain || 'Fuente'}</span>
                                                                    <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
                                                                </a>
                                                            ))}
                                                        </div>
                                                        {msg.grounding_data.searchEntryPointHtml && (
                                                            <div
                                                                className="mt-2"
                                                                dangerouslySetInnerHTML={{ __html: msg.grounding_data.searchEntryPointHtml }}
                                                            />
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            {msg.role === "user" && (() => {
                                                const ownerName = currentConversation?.owner_name || session?.user?.name;
                                                const ownerImage = currentConversation?.owner_image || session?.user?.image;
                                                const tooltipParts = [ownerName, msg.created_at ? formatDateTimeLocal(msg.created_at) : null].filter(Boolean);
                                                return (
                                                    <Avatar
                                                        title={tooltipParts.join('\n') || undefined}
                                                        className="h-8 w-8 shrink-0 max-md:hidden"
                                                    >
                                                        <AvatarImage src={ownerImage || undefined}/>
                                                        <AvatarFallback className="bg-accent text-xs">
                                                            {getInitials(ownerName)}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                );
                                            })()}
                                        </div>
                                        );
                                    })}
                                    <div ref={messagesEndRef}/>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Input Area - Hidden for gallery, archived, audio, and full conversations */}
                    {activeTabId !== null && !activeTab?.isGallery && !isAudioConversation && !isMusicConversation && !isFullConversation && !isCanvasConversation && (
                        activeTab?.isArchived ? (
                            <div className="p-4 border-t border-border/50 bg-orange-500/5">
                                <div className="flex items-center justify-center gap-2 text-orange-400 text-sm">
                                    <Archive className="h-4 w-4"/>
                                    <span>Esta conversación está archivada (solo lectura)</span>
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col">
                                {/* Generation Mode Selector - Only for video conversations */}
                                {isVideoConversation && (
                                    <div className="flex justify-center py-2 border-t border-border/50">
                                        <GenerationModeSelector
                                            mode={generationMode}
                                            onChange={(mode) => {
                                                setGenerationMode(mode);
                                                // Clear selected images when switching to video mode
                                                if (mode === "video") {
                                                    setSelectedConversationImages([]);
                                                }
                                            }}
                                            disabled={isSending}
                                            imageDisabled={!hasImageModelsForVideo}
                                        />
                                    </div>
                                )}
                                {/* Model Selector */}
                                {currentTypeConfig && currentTypeConfig.models.length > 0 && currentConversation?.generation_type && (
                                    <div className="flex items-center justify-center gap-2 py-2 border-t border-border/50">
                                        <ModelSelector
                                            models={currentTypeConfig.models}
                                            selectedModelId={selectedConfigModelId}
                                            onSelect={setSelectedConfigModelId}
                                            disabled={isSending}
                                        />
                                        {isTextConversation && supportsThinking && (
                                            <ReasoningSelector
                                                value={thinkingLevel}
                                                onChange={setThinkingLevel}
                                                showThoughts={showThoughts}
                                                onShowThoughtsChange={setShowThoughts}
                                                disabled={isSending}
                                            />
                                        )}
                                    </div>
                                )}
                                {/* Google Search Grounding - For text or gemini-3.1-flash-image-preview image conversations */}
                                {(isTextConversation || (isImageConversation && supportsMultiImage)) && supportsGoogleSearch && (
                                    <div className="flex justify-center gap-2 py-2 border-t border-border/50">
                                        <button
                                            onClick={() => setGoogleSearchEnabled(!googleSearchEnabled)}
                                            disabled={isSending}
                                            className={cn(
                                                "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm transition-all",
                                                googleSearchEnabled
                                                    ? "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                                                    : "bg-muted/50 text-muted-foreground border border-border/50 hover:bg-muted hover:text-foreground",
                                                isSending && "opacity-50 cursor-not-allowed"
                                            )}
                                            title={googleSearchEnabled ? "Desactivar búsqueda web" : "Buscar información web actual (clima, eventos, datos) para la generación"}
                                        >
                                            <Globe className="h-4 w-4" />
                                            <span>Web Search</span>
                                        </button>
                                        {isImageConversation && supportsMultiImage && (
                                            <button
                                                onClick={() => setGoogleImageSearchEnabled(!googleImageSearchEnabled)}
                                                disabled={isSending}
                                                className={cn(
                                                    "flex items-center gap-2 px-3 py-1.5 rounded-full text-sm transition-all",
                                                    googleImageSearchEnabled
                                                        ? "bg-purple-500/15 text-purple-400 border border-purple-500/30"
                                                        : "bg-muted/50 text-muted-foreground border border-border/50 hover:bg-muted hover:text-foreground",
                                                    isSending && "opacity-50 cursor-not-allowed"
                                                )}
                                                title={googleImageSearchEnabled ? "Desactivar búsqueda de imágenes" : "Buscar imágenes reales como referencia visual para la generación"}
                                            >
                                                <ImageIcon className="h-4 w-4" />
                                                <span>Image Search</span>
                                            </button>
                                        )}
                                    </div>
                                )}
                                {/* Selected Seed Indicator */}
                                {selectedSeed && (isImageConversation || isVideoConversation) && (
                                    <div className="flex items-center justify-center gap-2 py-2 px-4 border-t border-border/50">
                                        <div className="flex items-center gap-2 bg-purple-500/10 text-purple-400 px-3 py-1.5 rounded-full text-sm">
                                            <Dices className="h-4 w-4" />
                                            <span className="font-mono">Seed: {selectedSeed}</span>
                                            <button
                                                onClick={() => {
                                                    setSelectedSeed(null);
                                                    setSeedPrompt(null);
                                                }}
                                                className="hover:bg-purple-500/20 rounded-full p-0.5 transition-colors"
                                                title="Limpiar seed"
                                            >
                                                <X className="h-3 w-3" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <MessageInput
                                    onSend={(content, files, noContext) => {
                                        // Route based on generation type
                                        if (isVideoConversation && generationMode === "video") {
                                            // Build combined asset list: conversation-selected first, then new files
                                            const allAssetFiles: AttachedFile[] = [];
                                            let assetCounter = 1;

                                            // Add conversation-selected assets (images/videos already on CDN)
                                            for (const asset of selectedKlingAssets) {
                                                allAssetFiles.push({
                                                    dataUrl: asset.url, // Already a URL, not base64
                                                    mimeType: asset.type === "video" ? "video/mp4" : "image/png",
                                                    name: `conversation_${asset.type}`,
                                                    type: asset.type,
                                                    size: 0,
                                                    assetId: `asset${assetCounter}`,
                                                });
                                                assetCounter++;
                                            }

                                            // Add newly attached files from disk
                                            if (files) {
                                                for (const file of files) {
                                                    allAssetFiles.push({
                                                        ...file,
                                                        assetId: `asset${assetCounter}`,
                                                    });
                                                    assetCounter++;
                                                }
                                            }

                                            sendVideoMessage(content, selectedSeed || undefined, allAssetFiles.length > 0 ? allAssetFiles : undefined, videoNumVariations);
                                            setSelectedKlingAssets([]);
                                            // Clear selected seed and prompt after use
                                            if (selectedSeed) {
                                                setSelectedSeed(null);
                                                setSeedPrompt(null);
                                            }
                                        } else if (isImageConversation || (isVideoConversation && generationMode === "image")) {
                                            // Image generation - pass noContext parameter
                                            const imgSettings = {
                                                aspectRatio: imageAspectRatio,
                                                size: imageSize,
                                                negativePrompt: imageNegativePrompt || undefined,
                                                isImagen4: isImagen4Model,
                                                seed: selectedSeed || undefined,
                                                numberOfImages,
                                                supportsMultiImage,
                                            };
                                            // Pass generation_type_override when in video conversation with image mode
                                            const typeOverride = isVideoConversation && generationMode === "image" ? "image" as const : undefined;
                                            sendMessage(content, files, undefined, imgSettings, typeOverride, noContext);
                                            // Clear selected seed and prompt after use
                                            if (selectedSeed) {
                                                setSelectedSeed(null);
                                                setSeedPrompt(null);
                                            }
                                        } else {
                                            // Text generation - pass noContext parameter
                                            sendMessage(content, files, undefined, undefined, undefined, noContext);
                                        }
                                        // Clear selected images after sending
                                        setSelectedConversationImages([]);
                                        setReuseImages([]);
                                    }}
                                    disabled={!currentModelInfo?.id}
                                    supportsFiles={isTextConversation || isImageConversation || (isVideoConversation && generationMode === "image") || (isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26)}
                                    assetMode={isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26}
                                    maxFilesOverride={isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26 ? klingMaxAssets : ((isImageConversation || (isVideoConversation && generationMode === "image")) && supportsMultiImage) ? 14 : undefined}
                                    onAssetsChange={isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26 ? setKlingAssetList : undefined}
                                    preselectedImages={
                                        isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26
                                            ? selectedKlingAssets.map((a, idx) => ({ url: a.url, assetLabel: `asset${idx + 1}` }))
                                            : [
                                                ...reuseImages.map(url => ({ url })),
                                                ...selectedConversationImages.map(url => ({ url })),
                                            ]
                                    }
                                    onRemovePreselectedImage={(url) => {
                                        if (isVideoConversation && generationMode === "video" && isKlingVideoProvider && !isKlingV26) {
                                            setSelectedKlingAssets(prev => prev.filter(a => a.url !== url));
                                        } else {
                                            setSelectedConversationImages(prev => prev.filter(u => u !== url));
                                            setReuseImages(prev => prev.filter(u => u !== url));
                                        }
                                    }}
                                    initialValue={seedPrompt || reusePrompt || undefined}
                                    onInitialValueUsed={() => { setSeedPrompt(null); setReusePrompt(null); }}
                                    showNoContextOption={true}
                                    guide={isImageConversation || isVideoConversation
                                        ? { kind: isVideoConversation && generationMode === "video" ? "video" : "image", projectId: selectedProjectId }
                                        : undefined}
                                />
                            </div>
                        )
                    )}
                    </div>
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto">
                    {selectedClient ? (
                        <ClientView
                            client={selectedClient}
                            projects={allProjects.filter((p) => p.client_id === selectedClient.id)}
                            favoriteIds={favoriteProjectIds}
                            onToggleFavorite={toggleProjectFavorite}
                            onOpenProject={openProject}
                            onBack={() => goHome("proyectos")}
                            onCreateProject={canCreateProjects ? () => setCreateProjectOpen(true) : undefined}
                        >
                            {/* Producción (solo admin) */}
                            {isAdminUser && PRODUCTION_ENABLED && <ClientProductionSection clientId={selectedClient.id} />}
                        </ClientView>
                    ) : !selectedClientId && (
                        <HomeView
                            screen={homeScreen}
                            projects={allProjects}
                            projectsLoading={allProjectsLoading}
                            clients={clients}
                            favoriteIds={favoriteProjectIds}
                            onToggleFavorite={toggleProjectFavorite}
                            onOpenProject={openProject}
                            onOpenClient={goClient}
                            onOpenWork={openWork}
                            onShowProjects={() => goHome("proyectos")}
                            onCreate={startCreate}
                            onCreateProject={canCreateProjects ? () => setCreateProjectOpen(true) : undefined}
                            busy={launch !== null}
                            isAdmin={isAdminUser}
                        />
                    )}
                </div>
            )}

            {/* Right Sidebar - Settings (solo visible con conversación activa, no galería, no audio) */}
            {selectedProjectId && rightSidebarOpen && activeTabId !== null && !activeTab?.isGallery && !isAudioConversation && !isMusicConversation && !isFullConversation && !isCanvasConversation && (
                <div className="w-72 border-l border-border/50 bg-sidebar overflow-y-auto relative max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:z-40 max-md:shadow-2xl">
                    {/* Close button */}
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setRightSidebarOpen(false)}
                        className="absolute top-2 left-2 h-7 w-7 text-muted-foreground hover:text-foreground z-10"
                        title="Cerrar panel"
                    >
                        <PanelRightClose className="h-4 w-4"/>
                    </Button>

                    <div className="p-4 pt-10 space-y-6">
                        {/* Archived indicator */}
                        {activeTab?.isArchived && (
                            <div className="flex items-center gap-2 p-3 bg-orange-500/10 border border-orange-500/30 rounded-lg text-orange-400 text-sm">
                                <Archive className="h-4 w-4"/>
                                <span>Conversación archivada</span>
                            </div>
                        )}

                        {/* Model & Quality Selector */}
                        <div className="space-y-3">
                            <div>
                                <label className="text-sm font-medium mb-2 block">Modelo</label>
                                <div className="bg-card border border-border/30 rounded-lg px-3 py-2 text-sm">
                                    {currentModelInfo?.name || "Sin modelo asignado"}
                                </div>
                            </div>

                            {/* Quality Selector - only show if not archived and has both models */}
                            {!activeTab?.isArchived && currentTypeConfig && currentTypeConfig.models.length > 0 && (
                                <div>
                                    <label className="text-sm font-medium mb-2 block">Calidad</label>
                                    <ModelSelector
                                        models={currentTypeConfig?.models ?? []}
                                        selectedModelId={selectedConfigModelId}
                                        onSelect={setSelectedConfigModelId}
                                        disabled={isSending || messages.length > 0}
                                    />
                                    {messages.length > 0 && (
                                        <p className="text-xs text-muted-foreground mt-1">
                                            La calidad no se puede cambiar después del primer mensaje
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* Reasoning Level - only for text conversations with thinking-capable models */}
                            {!activeTab?.isArchived && isTextConversation && supportsThinking && (
                                <div>
                                    <label className="text-sm font-medium mb-2 block">Razonamiento</label>
                                    <ReasoningSelector
                                        value={thinkingLevel}
                                        onChange={setThinkingLevel}
                                        showThoughts={showThoughts}
                                        onShowThoughtsChange={setShowThoughts}
                                        disabled={isSending}
                                    />
                                </div>
                            )}

                            {/* Generation Type Badge */}
                            {currentConversation?.generation_type && (
                                <div>
                                    <label className="text-sm font-medium mb-2 block">Tipo</label>
                                    <GenerationTypeBadge type={currentConversation.generation_type} />
                                </div>
                            )}
                        </div>

                        {/* System Instruction */}
                        <div>
                            <label className="text-sm font-medium mb-2 flex items-center gap-2">
                                Instrucción del sistema
                                {(messages.length > 0 || activeTab?.isArchived) &&
                                    <Lock className="h-3 w-3 text-muted-foreground"/>}
                            </label>
                            {!activeTab?.isArchived && messages.length === 0 ? (
                                <textarea
                                    value={systemInstruction}
                                    onChange={(e) => setSystemInstruction(e.target.value)}
                                    onBlur={(e) => handleSettingChange("system_instruction", e.target.value)}
                                    placeholder="Eres un asistente útil..."
                                    rows={4}
                                    disabled={isSending}
                                    className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm resize-none disabled:opacity-50"
                                />
                            ) : (
                                <>
                                    {systemInstruction ? (
                                        <div className="bg-card border border-border/30 rounded-lg px-3 py-2 text-sm">
                                            <p className="text-muted-foreground whitespace-pre-wrap">
                                                {systemInstruction}
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="bg-card border border-border/30 rounded-lg px-3 py-2 text-sm">
                                            <p className="text-muted-foreground/50 italic">Sin instrucción adicional</p>
                                        </div>
                                    )}
                                    {!activeTab?.isArchived && (
                                        <p className="text-xs text-muted-foreground mt-2">
                                            Para cambiar el system instruction, inicia una nueva conversación.
                                        </p>
                                    )}
                                </>
                            )}
                        </div>

                        {/* Image Generation Settings - Only show for image conversations */}
                        {isImageConversation && !activeTab?.isArchived && (
                            <div className="space-y-4 p-4 bg-card rounded-lg border border-border/50">
                                {isImagen4Model ? (
                                    /* Dedicated image model settings (Imagen 4, Grok) */
                                    <ImageSettings
                                        modelId={currentImageModelId}
                                        aspectRatio={imageAspectRatio as ImagenAspectRatio}
                                        resolution={imageSize as ImagenResolution}
                                        numberOfImages={numberOfImages}
                                        negativePrompt={imageNegativePrompt}
                                        disabled={isSending}
                                        isAdmin={session?.user?.role === "admin"}
                                        onChange={(settings) => {
                                            if (settings.aspectRatio !== undefined) {
                                                setImageAspectRatio(settings.aspectRatio);
                                                handleSettingChange("image_aspect_ratio", settings.aspectRatio);
                                            }
                                            if (settings.resolution !== undefined) {
                                                setImageSize(settings.resolution);
                                                handleSettingChange("image_size", settings.resolution);
                                            }
                                            if (settings.numberOfImages !== undefined) {
                                                setNumberOfImages(settings.numberOfImages);
                                            }
                                            if (settings.negativePrompt !== undefined) {
                                                setImageNegativePrompt(settings.negativePrompt);
                                            }
                                        }}
                                    />
                                ) : (
                                    /* Gemini native image settings */
                                    <>
                                        <div className="flex items-center gap-2 text-sm font-medium">
                                            <ImageIcon className="h-4 w-4 text-primary"/>
                                            Generacion de Imágenes
                                        </div>

                                        {/* Aspect Ratio */}
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-2 block">
                                                Relacion de aspecto
                                            </label>
                                            <select
                                                className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
                                                value={imageAspectRatio}
                                                onChange={(e) => handleSettingChange("image_aspect_ratio", e.target.value)}
                                                disabled={isSending}
                                            >
                                                <option value="16:9">16:9 (Panoramico)</option>
                                                <option value="1:1">1:1 (Cuadrado)</option>
                                                <option value="9:16">9:16 (Movil vertical)</option>
                                                <option value="4:3">4:3 (Paisaje)</option>
                                                <option value="3:4">3:4 (Retrato)</option>
                                                <option value="3:2">3:2 (Paisaje)</option>
                                                <option value="2:3">2:3 (Retrato)</option>
                                                <option value="21:9">21:9 (Ultra panoramico)</option>
                                            </select>
                                        </div>

                                        {/* Image Size */}
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-2 block">
                                                Tamano de imagen
                                            </label>
                                            <select
                                                className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
                                                value={imageSize}
                                                onChange={(e) => handleSettingChange("image_size", e.target.value)}
                                                disabled={isSending}
                                            >
                                                <option value="1K">1K (Estandar)</option>
                                                <option value="2K">2K (Alta definicion)</option>
                                                <option value="4K">4K (Ultra alta definicion)</option>
                                            </select>
                                        </div>

                                        {/* Number of Images */}
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-2 block">
                                                Cantidad de imagenes
                                            </label>
                                            <div className="flex gap-1">
                                                {[1, 2, 3, 4].map((n) => (
                                                    <button
                                                        key={n}
                                                        onClick={() => setNumberOfImages(n)}
                                                        className={cn(
                                                            "flex-1 px-3 py-1.5 text-sm rounded-lg border transition-colors",
                                                            numberOfImages === n
                                                                ? "bg-primary text-primary-foreground border-primary"
                                                                : "bg-muted border-border/50 hover:border-primary/50"
                                                        )}
                                                    >
                                                        {n}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}

                        {/* Video Generation Settings - Only show for video conversations in video mode */}
                        {isVideoConversation && !activeTab?.isArchived && generationMode === "video" && (
                            <div className="space-y-4 p-4 bg-card rounded-lg border border-border/50">
                                <VideoSettings
                                    duration={videoDuration}
                                    resolution={videoResolution}
                                    aspectRatio={videoAspectRatio}
                                    audioEnabled={videoAudioEnabled}
                                    negativePrompt={videoNegativePrompt}
                                    disabled={isSending}
                                    hasReferenceImages={videoReferenceImages.length > 0}
                                    hasVideoInput={isKlingVideoProvider && !isKlingV26 && klingHasVideoInput}
                                    provider={isKlingVideoProvider ? "kling" : isXaiVideoProvider ? "xai" : isOmniVideoProvider ? "omni" : isSeedanceVideoProvider ? "seedance" : "google"}
                                    modelId={activeVideoModel?.model_id}
                                    imageAssets={isKlingVideoProvider && !isKlingV26 ? klingImageAssets.map(a => ({ assetId: a.assetId, type: a.type as "image" | "video", label: a.label })) : undefined}
                                    voiceBindings={isKlingVideoProvider ? klingVoiceBindings : undefined}
                                    onVoiceBindingsChange={isKlingVideoProvider ? setKlingVoiceBindings : undefined}
                                    onChange={(settings) => {
                                        if (settings.duration !== undefined) {
                                            setVideoDuration(settings.duration);
                                            handleSettingChange("video_duration", settings.duration);
                                        }
                                        if (settings.resolution !== undefined) {
                                            setVideoResolution(settings.resolution);
                                            handleSettingChange("video_resolution", settings.resolution);
                                        }
                                        if (settings.aspectRatio !== undefined) {
                                            setVideoAspectRatio(settings.aspectRatio);
                                            handleSettingChange("video_aspect_ratio", settings.aspectRatio);
                                        }
                                        if (settings.audioEnabled !== undefined) {
                                            setVideoAudioEnabled(settings.audioEnabled);
                                            handleSettingChange("video_audio_enabled", settings.audioEnabled);
                                        }
                                        if (settings.negativePrompt !== undefined) {
                                            setVideoNegativePrompt(settings.negativePrompt);
                                            handleSettingChange("video_negative_prompt", settings.negativePrompt);
                                        }
                                    }}
                                />
                                {/* VEO parallel variations selector */}
                                {isVeoProvider && (
                                    <div className="mt-3 pt-3 border-t border-border/30">
                                        <label className="text-xs text-muted-foreground mb-1.5 block">
                                            Variaciones
                                            {veoAvailableSlots !== null && veoAvailableSlots < 4 && (
                                                <span className="ml-1 text-yellow-600 dark:text-yellow-400">
                                                    ({veoAvailableSlots} disponible{veoAvailableSlots !== 1 ? "s" : ""})
                                                </span>
                                            )}
                                        </label>
                                        <div className="flex gap-1">
                                            {[1, 2, 3, 4].map((n) => {
                                                const disabled = isSending || (veoAvailableSlots !== null && n > veoAvailableSlots);
                                                return (
                                                    <button
                                                        key={n}
                                                        onClick={() => setVideoNumVariations(n)}
                                                        disabled={disabled}
                                                        className={cn(
                                                            "flex-1 px-3 py-1.5 text-sm rounded-lg border transition-colors",
                                                            videoNumVariations === n
                                                                ? "bg-primary text-primary-foreground border-primary"
                                                                : disabled
                                                                    ? "bg-muted/50 border-border/30 text-muted-foreground/40 cursor-not-allowed"
                                                                    : "bg-muted border-border/50 hover:border-primary/50"
                                                        )}
                                                    >
                                                        {n}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Video Input Frames - Only show for video conversations in video mode */}
                        {isVideoConversation && !activeTab?.isArchived && generationMode === "video" && (
                            <div className="space-y-4 p-4 bg-card rounded-lg border border-border/50">
                                <VideoInputFrames
                                    projectId={selectedProjectId!}
                                    firstFrame={videoFirstFrame}
                                    lastFrame={videoLastFrame}
                                    referenceImages={videoReferenceImages}
                                    onFirstFrameChange={setVideoFirstFrame}
                                    onLastFrameChange={setVideoLastFrame}
                                    onReferenceImagesChange={setVideoReferenceImages}
                                    disabled={isSending}
                                    supportsReferenceImages={!isKlingVideoProvider && !isOmniVideoProvider}
                                    provider={isKlingVideoProvider ? "kling" : isXaiVideoProvider ? "xai" : isOmniVideoProvider ? "omni" : isSeedanceVideoProvider ? "seedance" : "google"}
                                    maxReferenceImages={seedanceMaxReferences}
                                    isGeminiBackend={activeVideoModel?.api_backend === "gemini"}
                                />
                            </div>
                        )}

                        {/* Audio Settings removed from sidebar - now integrated in TTSComposer in center */}

                        {/* Image Settings when video conversation is in image mode */}
                        {isVideoConversation && !activeTab?.isArchived && generationMode === "image" && (
                            <div className="space-y-4 p-4 bg-card rounded-lg border border-border/50">
                                {isImagen4Model ? (
                                    /* Dedicated image model settings (Imagen 4, Grok) */
                                    <ImageSettings
                                        modelId={currentImageModelId}
                                        aspectRatio={imageAspectRatio as ImagenAspectRatio}
                                        resolution={imageSize as ImagenResolution}
                                        numberOfImages={numberOfImages}
                                        negativePrompt={imageNegativePrompt}
                                        disabled={isSending}
                                        isAdmin={session?.user?.role === "admin"}
                                        onChange={(settings) => {
                                            if (settings.aspectRatio !== undefined) {
                                                setImageAspectRatio(settings.aspectRatio);
                                            }
                                            if (settings.resolution !== undefined) {
                                                setImageSize(settings.resolution);
                                            }
                                            if (settings.numberOfImages !== undefined) {
                                                setNumberOfImages(settings.numberOfImages);
                                            }
                                            if (settings.negativePrompt !== undefined) {
                                                setImageNegativePrompt(settings.negativePrompt);
                                            }
                                        }}
                                    />
                                ) : (
                                    /* Gemini native image settings */
                                    <>
                                        <div className="flex items-center gap-2 text-sm font-medium">
                                            <ImageIcon className="h-4 w-4 text-primary"/>
                                            Configuracion de Imagen
                                        </div>

                                        {/* Aspect Ratio */}
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-2 block">
                                                Relacion de aspecto
                                            </label>
                                            <select
                                                className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
                                                value={imageAspectRatio}
                                                onChange={(e) => setImageAspectRatio(e.target.value)}
                                                disabled={isSending}
                                            >
                                                <option value="16:9">16:9 (Panoramico)</option>
                                                <option value="1:1">1:1 (Cuadrado)</option>
                                                <option value="9:16">9:16 (Movil vertical)</option>
                                                <option value="4:3">4:3 (Paisaje)</option>
                                                <option value="3:4">3:4 (Retrato)</option>
                                                <option value="3:2">3:2 (Paisaje)</option>
                                                <option value="2:3">2:3 (Retrato)</option>
                                                <option value="21:9">21:9 (Ultra panoramico)</option>
                                            </select>
                                        </div>

                                        {/* Image Size */}
                                        <div>
                                            <label className="text-xs text-muted-foreground mb-2 block">
                                                Tamano de imagen
                                            </label>
                                            <select
                                                className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
                                                value={imageSize}
                                                onChange={(e) => setImageSize(e.target.value)}
                                                disabled={isSending}
                                            >
                                                <option value="1K">1K (Estandar)</option>
                                                <option value="2K">2K (Alta definicion)</option>
                                                <option value="4K">4K (Ultra alta definicion)</option>
                                            </select>
                                        </div>

                                        {/* Number of Images - hidden: Gemini native rate-limits parallel requests */}
                                    </>
                                )}
                            </div>
                        )}

                        {/* Advanced Settings Toggle - Only show if not archived */}
                        {!activeTab?.isArchived && (
                            <>
                                <button
                                    onClick={() => setShowAdvanced(!showAdvanced)}
                                    className="flex items-center gap-2 w-full text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    {showAdvanced ? (
                                        <ChevronDown className="h-4 w-4"/>
                                    ) : (
                                        <ChevronRight className="h-4 w-4"/>
                                    )}
                                    <SlidersHorizontal className="h-4 w-4"/>
                                    Avanzado
                                </button>

                                {/* Advanced Settings */}
                                {showAdvanced && (
                                    <div className="space-y-6 pt-2 border-t border-border/50">
                                        {/* Only show sampling params for text/image, not video generation */}
                                        {!(isVideoConversation && generationMode === "video") && (
                                            <>
                                                {/* Temperature */}
                                                <div>
                                                    <div className="flex justify-between mb-2">
                                                        <div className="flex items-center gap-1.5">
                                                            <label className="text-sm font-medium">Temperature</label>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                                                                </TooltipTrigger>
                                                                <TooltipContent side="top" className="max-w-[250px]">
                                                                    Controla la aleatoriedad. Valores altos (1.5-2) generan respuestas más creativas y variadas. Valores bajos (0-0.5) producen respuestas más enfocadas y predecibles.
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        </div>
                                                        <span className="text-sm text-muted-foreground">{temperature}</span>
                                                    </div>
                                                    <input
                                                        type="range"
                                                        min="0"
                                                        max="2"
                                                        step="0.1"
                                                        value={temperature}
                                                        onChange={(e) => setTemperature(parseFloat(e.target.value))}
                                                        onMouseUp={(e) => handleSettingChange("temperature", parseFloat((e.target as HTMLInputElement).value))}
                                                        onTouchEnd={(e) => handleSettingChange("temperature", parseFloat((e.target as HTMLInputElement).value))}
                                                        disabled={isSending}
                                                        className="w-full accent-primary"
                                                    />
                                                </div>

                                                {/* Top P */}
                                                <div>
                                                    <div className="flex justify-between mb-2">
                                                        <div className="flex items-center gap-1.5">
                                                            <label className="text-sm font-medium">Top P</label>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                                                                </TooltipTrigger>
                                                                <TooltipContent side="top" className="max-w-[250px]">
                                                                    Muestreo nucleus. Considera solo los tokens cuya probabilidad acumulada no supere este valor. Menor valor = respuestas más enfocadas y coherentes.
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        </div>
                                                        <span className="text-sm text-muted-foreground">{topP}</span>
                                                    </div>
                                                    <input
                                                        type="range"
                                                        min="0"
                                                        max="1"
                                                        step="0.05"
                                                        value={topP}
                                                        onChange={(e) => setTopP(parseFloat(e.target.value))}
                                                        onMouseUp={(e) => handleSettingChange("top_p", parseFloat((e.target as HTMLInputElement).value))}
                                                        onTouchEnd={(e) => handleSettingChange("top_p", parseFloat((e.target as HTMLInputElement).value))}
                                                        disabled={isSending}
                                                        className="w-full accent-primary"
                                                    />
                                                </div>

                                                {/* Top K */}
                                                <div>
                                                    <div className="flex justify-between mb-2">
                                                        <div className="flex items-center gap-1.5">
                                                            <label className="text-sm font-medium">Top K</label>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                                                                </TooltipTrigger>
                                                                <TooltipContent side="top" className="max-w-[250px]">
                                                                    Limita la selección a los K tokens más probables. Menor valor = respuestas más predecibles. Mayor valor = más diversidad en las respuestas.
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        </div>
                                                        <span className="text-sm text-muted-foreground">{topK}</span>
                                                    </div>
                                                    <input
                                                        type="range"
                                                        min="1"
                                                        max="100"
                                                        step="1"
                                                        value={topK}
                                                        onChange={(e) => setTopK(parseInt(e.target.value))}
                                                        onMouseUp={(e) => handleSettingChange("top_k", parseInt((e.target as HTMLInputElement).value))}
                                                        onTouchEnd={(e) => handleSettingChange("top_k", parseInt((e.target as HTMLInputElement).value))}
                                                        disabled={isSending}
                                                        className="w-full accent-primary"
                                                    />
                                                </div>

                                                {/* Max Output Tokens */}
                                                <div>
                                                    <div className="flex items-center gap-1.5 mb-2">
                                                        <label className="text-sm font-medium">Max Output Tokens</label>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <HelpCircle className="h-3.5 w-3.5 text-muted-foreground cursor-help" />
                                                            </TooltipTrigger>
                                                            <TooltipContent side="top" className="max-w-[250px]">
                                                                Límite máximo de tokens en la respuesta. Un token equivale aproximadamente a 4 caracteres. Aumentar permite respuestas más largas.
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    </div>
                                                    <Input
                                                        type="number"
                                                        min="1"
                                                        max="32768"
                                                        value={maxOutputTokens}
                                                        onChange={(e) => setMaxOutputTokens(parseInt(e.target.value) || 8192)}
                                                        onBlur={(e) => handleSettingChange("max_output_tokens", parseInt(e.target.value) || 8192)}
                                                        disabled={isSending}
                                                        className="bg-muted border-border/50"
                                                    />
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}
            </div>

            {/* New Conversation Modal */}
            {canCreateProjects && (
                <CreateProjectDialog
                    open={createProjectOpen}
                    onOpenChange={setCreateProjectOpen}
                    defaultClientId={selectedClientId}
                    onProjectCreated={async (projectId) => {
                        // Desde Inicio o el menú puede ser de cualquier cliente.
                        const res = await fetch("/api/projects");
                        const list: StudioProject[] = res.ok ? await res.json() : [];
                        setAllProjects(list);
                        const created = list.find((p) => p.id === projectId);
                        if (!created) return;
                        if (created.client_id === selectedClientId) await fetchProjects(selectedClientId ?? undefined);
                        openProject(created);
                    }}
                />
            )}
            <Dialog open={showNewConversationModal} onOpenChange={setShowNewConversationModal}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Nueva conversación</DialogTitle>
                        <DialogDescription>
                            Selecciona el tipo de contenido que deseas generar
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                        <GenerationTypeSelector
                            enabledTypes={generationConfig
                                // Solo admin puede crear conversaciones de tipo "texto".
                                // Para el resto se oculta la opción (el selector omite
                                // los tipos que no estén en la lista).
                                .filter(c => session?.user?.role === "admin" || c.generation_type !== "text")
                                .map(c => ({
                                    type: c.generation_type,
                                    isEnabled: c.is_enabled && !!(
                                        c.models.length > 0
                                    ),
                                }))}
                            selectedType={newConversationType}
                            onSelect={setNewConversationType}
                        />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setShowNewConversationModal(false)}>
                            Cancelar
                        </Button>
                        <Button
                            onClick={() => {
                                handleNewTab();
                                setShowNewConversationModal(false);
                            }}
                            disabled={
                                (session?.user?.role !== "admin" && newConversationType === "text") ||
                                !generationConfig.some(c => c.is_enabled && c.generation_type === newConversationType && c.models.length > 0)
                            }
                        >
                            Crear conversación
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Image Viewer Modal */}
            {viewingImageMessage && viewingImageMessage.image_url && !showTopazStudio && (
                <div
                    className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center"
                    onClick={() => {
                        setViewingImageMessage(null);
                        setViewingImageDimensions(null);
                    }}
                >
                    {/* Top bar with actions */}
                    <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
                        <div className="flex items-center gap-2">
                            {viewingImageDimensions && (
                                <span className="text-sm text-white/70 bg-black/50 px-3 py-1.5 rounded-lg">
                                    {viewingImageDimensions.width} × {viewingImageDimensions.height}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            {/* Download button */}
                            <button
                                onClick={async (e) => {
                                    e.stopPropagation();
                                    try {
                                        const response = await fetch(viewingImageMessage.image_url!);
                                        const blob = await response.blob();
                                        const url = window.URL.createObjectURL(blob);
                                        const link = document.createElement("a");
                                        link.href = url;
                                        link.download = viewingImageMessage.image_url!.split("/").pop() || "image.png";
                                        document.body.appendChild(link);
                                        link.click();
                                        document.body.removeChild(link);
                                        window.URL.revokeObjectURL(url);
                                    } catch (err) {
                                        console.error("Error downloading:", err);
                                    }
                                }}
                                className="p-2.5 bg-black/50 hover:bg-black/70 rounded-lg transition-colors"
                                title="Descargar imagen"
                            >
                                <Download className="h-5 w-5 text-white" />
                            </button>
                            {/* Topaz Studio button */}
                            {viewingImageDimensions && (
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowTopazStudio(true);
                                    }}
                                    className="flex items-center gap-2 px-3 py-2 bg-purple-600/80 hover:bg-purple-600 rounded-lg transition-colors"
                                    title="Abrir Topaz Studio"
                                >
                                    <Sparkles className="h-5 w-5 text-white" />
                                    <span className="text-sm font-medium text-white">Topaz Studio</span>
                                </button>
                            )}
                            {/* Close button */}
                            <button
                                onClick={() => {
                                    setViewingImageMessage(null);
                                    setViewingImageDimensions(null);
                                }}
                                className="p-2.5 bg-black/50 hover:bg-black/70 rounded-lg transition-colors"
                            >
                                <X className="h-5 w-5 text-white" />
                            </button>
                        </div>
                    </div>
                    <div
                        className="relative max-w-[90vw] max-h-[85vh] flex items-center justify-center mt-16"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <img
                            src={viewingImageMessage.image_url}
                            alt=""
                            className="max-w-full max-h-[85vh] object-contain rounded-lg"
                            onLoad={(e) => {
                                const img = e.target as HTMLImageElement;
                                setViewingImageDimensions({
                                    width: img.naturalWidth,
                                    height: img.naturalHeight,
                                });
                            }}
                        />
                    </div>
                </div>
            )}

            {/* Topaz Studio */}
            {showTopazStudio && viewingImageMessage && viewingImageMessage.image_url && viewingImageDimensions && (
                <TopazStudio
                    imageUrl={viewingImageMessage.image_url}
                    messageId={viewingImageMessage.id}
                    imageDimensions={viewingImageDimensions}
                    onClose={() => setShowTopazStudio(false)}
                />
            )}

            {/* Video Viewer Modal */}
            {viewingVideoMessage && viewingVideoMessage.video_url && !showTopazVideoStudio && (
                <div
                    className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center"
                    onClick={() => setViewingVideoMessage(null)}
                >
                    {/* Top bar with actions */}
                    <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
                        <div className="flex items-center gap-2">
                            {viewingVideoMessage.video_duration && (
                                <span className="text-sm text-white/70 bg-black/50 px-3 py-1.5 rounded-lg">
                                    {Math.floor(viewingVideoMessage.video_duration / 60)}:{String(Math.floor(viewingVideoMessage.video_duration % 60)).padStart(2, '0')}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            {/* Download button */}
                            <button
                                onClick={async (e) => {
                                    e.stopPropagation();
                                    try {
                                        const response = await fetch(viewingVideoMessage.video_url!);
                                        const blob = await response.blob();
                                        const url = window.URL.createObjectURL(blob);
                                        const link = document.createElement("a");
                                        link.href = url;
                                        link.download = viewingVideoMessage.video_url!.split("/").pop() || "video.mp4";
                                        document.body.appendChild(link);
                                        link.click();
                                        document.body.removeChild(link);
                                        window.URL.revokeObjectURL(url);
                                    } catch (err) {
                                        console.error("Error downloading:", err);
                                    }
                                }}
                                className="p-2.5 bg-black/50 hover:bg-black/70 rounded-lg transition-colors"
                                title="Descargar video"
                            >
                                <Download className="h-5 w-5 text-white" />
                            </button>
                            {/* Topaz Video Studio button */}
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setShowTopazVideoStudio(true);
                                }}
                                className="flex items-center gap-2 px-3 py-2 bg-purple-600/80 hover:bg-purple-600 rounded-lg transition-colors"
                                title="Abrir Topaz Video Studio"
                            >
                                <Sparkles className="h-5 w-5 text-white" />
                                <span className="text-sm font-medium text-white">Topaz Video</span>
                            </button>
                            {/* Close button */}
                            <button
                                onClick={() => setViewingVideoMessage(null)}
                                className="p-2.5 bg-black/50 hover:bg-black/70 rounded-lg transition-colors"
                            >
                                <X className="h-5 w-5 text-white" />
                            </button>
                        </div>
                    </div>
                    <div
                        className="relative max-w-[90vw] max-h-[85vh] flex items-center justify-center mt-16"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <video
                            src={viewingVideoMessage.video_url}
                            className="max-w-full max-h-[85vh] object-contain rounded-lg"
                            controls
                            playsInline
                        />
                    </div>
                </div>
            )}

            {/* Topaz Video Studio */}
            {showTopazVideoStudio && viewingVideoMessage && viewingVideoMessage.video_url && (
                <TopazStudioVideo
                    videoUrl={viewingVideoMessage.video_url}
                    messageId={viewingVideoMessage.id}
                    videoMetadata={{
                        duration: viewingVideoMessage.video_duration || 0,
                    }}
                    onClose={() => setShowTopazVideoStudio(false)}
                />
            )}

            {viewer && (
                <ResultViewer
                    target={viewer}
                    projectId={viewer.projectId}
                    currentUserId={Number(session?.user?.id) || 0}
                    onClose={closeViewer}
                />
            )}
            {screenRequest && (
                <div role="status" className="fixed top-28 left-1/2 z-50 flex w-max max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-border bg-card py-2 pl-4 pr-2 text-sm shadow-lg">
                    <span>Claude quiere mostrarte {screenRequest.message_id ? "un resultado" : screenRequest.conversation_id ? "una conversación" : "un proyecto"}</span>
                    <Button size="sm" className="bg-brand text-black hover:bg-brand/90" onClick={() => openRequested(screenRequest)}>Abrir</Button>
                    <Button size="sm" variant="ghost" onClick={() => setScreenRequest(null)}>Ahora no</Button>
                </div>
            )}

            {/* Changelog Modal */}
            {pendingChangelog && (
                <ChangelogModal
                    changelog={pendingChangelog}
                    onClose={() => setPendingChangelog(null)}
                />
            )}
        </div>
    );
}
