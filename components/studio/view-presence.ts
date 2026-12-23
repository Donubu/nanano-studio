"use client";

import { useEffect, useRef } from "react";
import type { ScreenOutcome, ScreenRequest } from "@/lib/mcp/screen";

// Avisa al servidor qué proyecto, conversación y nodos tiene abiertos esta
// pestaña, para que Claude (MCP) entienda "este canvas" o "este nodo". Si el
// aviso falla no pasa nada: el siguiente lo repone.

const HEARTBEAT_MS = 60_000;
const DEBOUNCE_MS = 600;

const view = { project_id: null as number | null, conversation_id: null as number | null, node_ids: [] as string[] };
let tab = "";
let mounted = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function tabId(): string {
  return (tab ||= Math.random().toString(36).slice(2, 12).padEnd(10, "0"));
}

function send(extra: { used?: boolean; closed?: boolean; screen?: { id: string; outcome: ScreenOutcome } }) {
  void fetch("/api/me/view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tab: tabId(), ...view, ...extra }),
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

/** Claude pide abrir algo en esta pestaña; `handle` lo abre o avisa, y dice cuál de las dos. */
export function useScreenRequests(handle: (request: ScreenRequest) => ScreenOutcome) {
  const latest = useRef(handle);
  useEffect(() => {
    latest.current = handle;
  });
  useEffect(() => {
    let source: EventSource | null = null;
    const open = () => {
      if (source) return;
      source = new EventSource(`/api/me/view/events?tab=${tabId()}`);
      source.onmessage = (e) => {
        const request = JSON.parse(e.data) as ScreenRequest;
        send({ screen: { id: request.id, outcome: latest.current(request) } });
      };
    };
    const close = () => {
      source?.close();
      source = null;
    };
    open();
    window.addEventListener("pageshow", open);
    window.addEventListener("pagehide", close);
    return () => {
      window.removeEventListener("pageshow", open);
      window.removeEventListener("pagehide", close);
      close();
    };
  }, []);
}

/** Trabajo que se cortaría al salir de esta pantalla (una ejecución de canvas). */
const running = new Set<string>();
export function useBusyScreen(key: string, busy: boolean) {
  useEffect(() => {
    if (!busy) return;
    running.add(key);
    return () => {
      running.delete(key);
    };
  }, [key, busy]);
}

/** Hay algo que se perdería al cambiar de pantalla: texto sin enviar, un diálogo abierto o una ejecución. */
export function screenIsBusy(): boolean {
  if (running.size > 0 || document.querySelector('[role="dialog"][data-state="open"]')) return true;
  return [...document.querySelectorAll<HTMLTextAreaElement>("textarea[data-draft]")].some((t) => t.value.trim() !== "");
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
