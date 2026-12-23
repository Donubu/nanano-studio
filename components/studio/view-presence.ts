"use client";

import { useEffect } from "react";

// Avisa al servidor qué proyecto, conversación y nodos tiene abiertos esta
// pestaña, para que Claude (MCP) entienda "este canvas" o "este nodo". Si el
// aviso falla no pasa nada: el siguiente lo repone.

const HEARTBEAT_MS = 60_000;
const DEBOUNCE_MS = 600;

const view = { project_id: null as number | null, conversation_id: null as number | null, node_ids: [] as string[] };
let tab = "";
let mounted = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function send(extra: { used?: boolean; closed?: boolean }) {
  tab ||= Math.random().toString(36).slice(2, 12).padEnd(10, "0");
  void fetch("/api/me/view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tab, ...view, ...extra }),
    keepalive: true,
  }).catch(() => {});
}

function changed() {
  if (!mounted) return;
  clearTimeout(timer);
  timer = setTimeout(() => send({ used: document.visibilityState === "visible" }), DEBOUNCE_MS);
}

/** Proyecto y conversación abiertos (una vez, en la pantalla principal). */
export function useViewPresence(projectId: number | null, conversationId: number | null) {
  useEffect(() => {
    view.project_id = projectId || null;
    view.conversation_id = conversationId || null;
    changed();
  }, [projectId, conversationId]);

  useEffect(() => {
    mounted = true;
    changed();
    const beat = setInterval(() => send({}), HEARTBEAT_MS);
    const close = () => {
      clearTimeout(timer);
      send({ closed: true });
    };
    const visible = () => document.visibilityState === "visible" && changed();
    window.addEventListener("focus", changed);
    window.addEventListener("pageshow", changed);
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", visible);
    return () => {
      mounted = false;
      clearInterval(beat);
      window.removeEventListener("focus", changed);
      window.removeEventListener("pageshow", changed);
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", visible);
      close();
    };
  }, []);
}

/** Nodos seleccionados en el canvas abierto; `key` son los ids unidos por coma. */
export function useSelectedNodesPresence(key: string) {
  useEffect(() => {
    view.node_ids = key ? key.split(",").slice(0, 50) : [];
    changed();
    return () => {
      view.node_ids = [];
    };
  }, [key]);
}
