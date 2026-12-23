// Qué tiene abierto cada usuario en Puerto Studio, para que Claude entienda
// "esta conversación" o "este nodo" (herramienta que_estoy_viendo). Lo manda el
// navegador (components/studio/view-presence.ts); solo ids, nunca contenido.
// Vive en Redis y vence solo a los minutos de cerrar la app.

import { getRedisConnection } from "@/lib/redis";

export const VIEW_TTL_S = 5 * 60;

export interface ViewState {
  project_id: number | null;
  conversation_id: number | null;
  /** Nodos seleccionados en el canvas abierto. */
  node_ids: string[];
}

export interface StoredView extends ViewState {
  /** Última vez que la persona usó esa pestaña (ms). */
  active_at: number;
  /** Última señal de la pestaña (ms). */
  seen_at: number;
}

const keyOf = (userId: number) => `mcp:view:${userId}`;

/** La pestaña vigente: entre las que siguen abiertas, la que se usó último. */
export function latestView(tabs: Record<string, string>, now: number): (StoredView & { tab: string }) | null {
  let best: (StoredView & { tab: string }) | null = null;
  for (const [tab, raw] of Object.entries(tabs)) {
    let v: StoredView;
    try {
      v = JSON.parse(raw) as StoredView;
    } catch {
      continue;
    }
    if (now - v.seen_at > VIEW_TTL_S * 1000) continue;
    if (!best || v.active_at > best.active_at) best = { ...v, tab };
  }
  return best;
}

/** `used`: la persona hizo algo en la pestaña (no es solo la señal periódica). */
export async function saveView(userId: number, tab: string, view: ViewState, used: boolean): Promise<void> {
  const redis = getRedisConnection();
  const key = keyOf(userId);
  const now = Date.now();
  const tabs = await redis.hgetall(key);
  const stale = Object.keys(tabs).filter((t) => t !== tab && !latestView({ [t]: tabs[t] }, now));
  const previous = tabs[tab] ? latestView({ [tab]: tabs[tab] }, now) : null;
  const next: StoredView = { ...view, seen_at: now, active_at: used ? now : (previous?.active_at ?? 0) };
  const tx = redis.multi().hset(key, tab, JSON.stringify(next)).expire(key, VIEW_TTL_S);
  if (stale.length) tx.hdel(key, ...stale);
  await tx.exec();
}

export async function removeView(userId: number, tab: string): Promise<void> {
  await getRedisConnection().hdel(keyOf(userId), tab);
}

/** Conversaciones abiertas en alguna pestaña del usuario. */
export function openConversationIds(tabs: Record<string, string>, now: number): Set<number> {
  const ids = Object.values(tabs).map((raw) => latestView({ t: raw }, now)?.conversation_id);
  return new Set(ids.filter((id): id is number => Boolean(id)));
}

export async function openConversations(userId: number): Promise<Set<number>> {
  return openConversationIds(await getRedisConnection().hgetall(keyOf(userId)), Date.now());
}

export async function currentView(userId: number): Promise<(StoredView & { tab: string }) | null> {
  return latestView(await getRedisConnection().hgetall(keyOf(userId)), Date.now());
}
