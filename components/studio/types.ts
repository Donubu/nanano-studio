import type { GenerationType } from "@/components/chat/generation-type-selector";
import type { AttachedFile } from "@/components/chat/message-input";

/** Pantallas sin proyecto abierto. */
export type HomeScreen = "inicio" | "canvas" | "proyectos";

export interface StudioProject {
  id: number;
  title: string;
  client_id: number | null;
  client_name: string | null;
  client_logo: string | null;
  conversation_count?: number;
  last_message_at: string | null;
  is_personal?: boolean | number;
}

export interface StudioClient {
  id: number;
  name: string;
  logo: string | null;
  hidden: boolean;
}

export interface Cover {
  image: string | null;
  video: string | null;
}

/** Un trabajo del usuario en "Sigue donde quedaste". */
export interface RecentWork {
  id: number;
  title: string;
  generation_type: GenerationType;
  updated_at: string;
  project_id: number;
  project_title: string;
  client_id: number | null;
  client_name: string | null;
  cover: Cover | null;
}

/** Lo que pide el compositor: se crea la conversación en el proyecto y se envía. */
export interface CreateRequest {
  project: StudioProject;
  type: Extract<GenerationType, "image" | "video" | "audio" | "audio_hd" | "music" | "text">;
  modelId: number;
  prompt: string;
  /** Imagen y texto: adjuntos. Video: el primero es el primer fotograma. */
  files: AttachedFile[];
  aspectRatio?: string;
  size?: string;
  count?: number;
  duration?: number;
  resolution?: string;
  voiceId?: string;
}
