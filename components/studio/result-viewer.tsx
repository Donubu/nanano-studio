"use client";

import { useEffect, useState } from "react";
import { GenerationModal, type Generation, type TagInfo } from "@/components/chat/generation-modal";

export interface ResultTarget {
  conversationId: number;
  messageId: number;
}

/** Un resultado en grande encima de su conversación, para recorrer los demás. Lo abren Claude y los enlaces con ?ver=ID. */
export function ResultViewer({ target, projectId, currentUserId, onClose }: { target: ResultTarget; projectId: number; currentUserId: number; onClose: () => void }) {
  const [items, setItems] = useState<Generation[]>([]);
  const [index, setIndex] = useState<number | null>(null);
  const [tags, setTags] = useState<TagInfo[]>([]);

  useEffect(() => {
    let current = true;
    (async () => {
      const res = await fetch(`/api/conversations/${target.conversationId}/generations?collections=true`).catch(() => null);
      const all: Generation[] = res?.ok ? await res.json() : [];
      if (!current) return;
      const shown = all.filter((g) => !g.deleted_at && (g.image_url || g.video_url));
      const at = shown.findIndex((g) => g.id === target.messageId);
      if (at === -1) return onClose();
      setItems(shown);
      setIndex(at);
    })();
    fetch(`/api/projects/${projectId}/tags`).then((r) => (r.ok ? r.json() : [])).then((t) => current && setTags(t)).catch(() => {});
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.conversationId, target.messageId, projectId]);

  // Escape cierra solo el visor: en captura, antes de que la navegación cierre la conversación.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const update = (id: number, changes: Partial<Generation>) => setItems((prev) => prev.map((g) => (g.id === id ? { ...g, ...changes } : g)));

  return (
    <GenerationModal
      generations={items}
      selectedIndex={index}
      onClose={onClose}
      onNavigate={setIndex}
      onUpdateGeneration={update}
      onToggleFavorite={async (id) => {
        const res = await fetch(`/api/messages/${id}/favorite`, { method: "POST" }).catch(() => null);
        if (res?.ok) update(id, { is_favorite: (await res.json()).is_favorite });
      }}
      projectId={projectId}
      currentUserId={currentUserId}
      projectTags={tags}
    />
  );
}
