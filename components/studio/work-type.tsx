import { AudioLines, ImageIcon, LayoutGrid, MessageSquare, Mic, Music, Video, Workflow, type LucideIcon } from "lucide-react";

const TYPES: Record<string, { label: string; icon: LucideIcon }> = {
  text: { label: "Texto", icon: MessageSquare },
  image: { label: "Imagen", icon: ImageIcon },
  video: { label: "Video", icon: Video },
  audio: { label: "Audio", icon: Mic },
  audio_hd: { label: "Audio HD", icon: AudioLines },
  music: { label: "Música", icon: Music },
  full: { label: "Estudio", icon: LayoutGrid },
  canvas: { label: "Canvas", icon: Workflow },
};

export function workType(type: string | null | undefined) {
  return TYPES[type ?? "text"] ?? TYPES.text;
}

export function WorkTypeIcon({ type, className }: { type: string | null | undefined; className?: string }) {
  const Icon = workType(type).icon;
  return <Icon className={className} aria-hidden />;
}
