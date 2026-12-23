// Abrir algo en la ventana de Puerto Studio que el usuario ya tiene abierta
// (herramienta abrir_en_pantalla). El MCP publica el pedido en Redis; el proceso
// que tiene conectada esa pestaña (GET /api/me/view/events) se lo entrega y el
// navegador responde qué hizo con POST /api/me/view.

import { randomBytes } from "node:crypto";
import { createRedisConnection, getRedisConnection } from "@/lib/redis";

export interface ScreenRequest {
  id: string;
  project_id: number;
  conversation_id: number | null;
  /** Resultado que se muestra en grande, encima de su conversación. */
  message_id: number | null;
}

/** `opened`: se abrió. `asked`: el usuario está en medio de algo y ve un aviso con "Abrir". */
export type ScreenOutcome = "opened" | "asked";

const CHANNEL = "mcp:screen";
const ACK_WAIT_MS = 4000;
const ackKey = (userId: number, id: string) => `mcp:screen:ack:${userId}:${id}`;
const tabKey = (userId: number, tab: string) => `${userId}:${tab}`;

type Send = (request: ScreenRequest) => void;
// En globalThis para que recargar código en desarrollo no acumule conexiones.
const holder = globalThis as unknown as { __screenTabs?: Map<string, Send> };

function connectedTabs(): Map<string, Send> {
  if (holder.__screenTabs) return holder.__screenTabs;
  const tabs = (holder.__screenTabs = new Map<string, Send>());
  const sub = createRedisConnection();
  sub.on("error", (err) => console.error("[Pantalla] Redis:", err.message));
  sub.on("message", (_channel, raw) => {
    const { key, request } = JSON.parse(raw) as { key: string; request: ScreenRequest };
    tabs.get(key)?.(request);
  });
  void sub.subscribe(CHANNEL).catch((err) => console.error("[Pantalla] No se pudo suscribir:", err));
  return tabs;
}

/** Conecta una pestaña; devuelve cómo desconectarla. */
export function listenTab(userId: number, tab: string, send: Send): () => void {
  const tabs = connectedTabs();
  const key = tabKey(userId, tab);
  tabs.set(key, send);
  return () => {
    // Si la pestaña ya se reconectó, la conexión nueva se queda.
    if (tabs.get(key) === send) tabs.delete(key);
  };
}

export async function saveOutcome(userId: number, id: string, outcome: ScreenOutcome): Promise<void> {
  await getRedisConnection().set(ackKey(userId, id), outcome, "EX", 30);
}

/** Pide abrir algo en esa pestaña y espera su respuesta; null si no contestó. */
export async function openOnScreen(userId: number, tab: string, target: Omit<ScreenRequest, "id">): Promise<ScreenOutcome | null> {
  const redis = getRedisConnection();
  const request: ScreenRequest = { id: randomBytes(8).toString("hex"), ...target };
  await redis.publish(CHANNEL, JSON.stringify({ key: tabKey(userId, tab), request }));
  const until = Date.now() + ACK_WAIT_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 150));
    const outcome = await redis.get(ackKey(userId, request.id));
    if (outcome === "opened" || outcome === "asked") return outcome;
  }
  return null;
}
