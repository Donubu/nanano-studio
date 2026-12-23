// Quién puede editar cada canvas: una persona a la vez. Lo usan los dos
// servidores de colaboración (server.custom.ts en desarrollo, collab-server.ts
// en producción) y el MCP, que corre en el mismo proceso.
//
// - En el navegador edita la primera persona presente; al irse, pasa a la que
//   lleve más tiempo.
// - Claude (MCP) toma el turno de su usuario mientras edita o genera, solo si
//   nadie más está editando. Lo conserva un momento después de cada cambio,
//   porque suele hacer varios seguidos.

import type { CollabUser } from "./types";

/** Cuánto conserva Claude el turno después de su último cambio. */
export const HOLD_LINGER_MS = 60_000;

/**
 * Margen para quien acaba de perder el turno: al cerrar la pestaña, sus últimos
 * cambios llegan al servidor cuando el turno ya pasó a otra persona.
 */
export const HANDOFF_GRACE_MS = 15_000;

export interface EditorState {
  editorUserId: number | null;
  /** Para mostrarlo cuando quien edita no está en la sala (edita desde Claude). */
  editorName: string | null;
}

interface Hold {
  userId: number;
  name: string;
  /** Operaciones en curso; con 0 solo queda el rato de gracia. */
  active: number;
  timer?: ReturnType<typeof setTimeout>;
}

interface Room {
  // Conserva el orden de llegada. Una persona puede tener varias pestañas.
  present: Map<number, { user: CollabUser; sockets: Set<string> }>;
  editor: number | null;
  hold: Hold | null;
}

// En globalThis: el servidor de colaboración y las rutas de Next cargan copias
// distintas de este módulo dentro del mismo proceso.
const g = globalThis as unknown as {
  __canvasRooms?: Map<number, Room>;
  __canvasHandoffs?: Map<number, { userId: number; until: number }>;
};
const rooms = (g.__canvasRooms ??= new Map());
// Quién tuvo el turno recién. Aparte de la sala: puede haber quedado vacía.
const handoffs = (g.__canvasHandoffs ??= new Map());

function rememberHandoff(conversationId: number, userId: number): void {
  const now = Date.now();
  for (const [id, h] of handoffs) if (h.until <= now) handoffs.delete(id);
  handoffs.set(conversationId, { userId, until: now + HANDOFF_GRACE_MS });
}

function roomOf(conversationId: number): Room {
  let room = rooms.get(conversationId);
  if (!room) rooms.set(conversationId, (room = { present: new Map(), editor: null, hold: null }));
  return room;
}

function settle(conversationId: number): EditorState {
  const room = rooms.get(conversationId);
  if (!room) return { editorUserId: null, editorName: null };
  const previous = room.editor;
  if (room.hold) room.editor = room.hold.userId;
  else if (room.editor === null || !room.present.has(room.editor)) room.editor = room.present.keys().next().value ?? null;
  if (previous !== null && previous !== room.editor) rememberHandoff(conversationId, previous);
  if (room.editor === null) {
    rooms.delete(conversationId);
    return { editorUserId: null, editorName: null };
  }
  const present = room.present.get(room.editor);
  return { editorUserId: room.editor, editorName: present ? present.user.name : `${room.hold!.name} (desde Claude)` };
}

export const editorState = settle;

/** Nombre de quien impide que esta persona cambie el canvas, o null si puede. */
export function canvasWriteBlock(conversationId: number, userId: number): string | null {
  const { editorUserId, editorName } = settle(conversationId);
  if (editorUserId === null || editorUserId === userId) return null;
  const handoff = handoffs.get(conversationId);
  if (handoff?.userId === userId && handoff.until > Date.now()) return null;
  return editorName;
}

export function presentUsers(conversationId: number): CollabUser[] {
  return [...(rooms.get(conversationId)?.present.values() ?? [])].map((p) => p.user);
}

export function presentUser(conversationId: number, userId: number): CollabUser | undefined {
  return rooms.get(conversationId)?.present.get(userId)?.user;
}

/** Entra una pestaña. `changed`: cambió quién edita y hay que avisar a la sala. */
export function joinCanvas(conversationId: number, user: CollabUser, socketId: string): EditorState & { changed: boolean } {
  const before = settle(conversationId);
  const room = roomOf(conversationId);
  const present = room.present.get(user.userId);
  if (present) {
    present.sockets.add(socketId);
    present.user = { ...present.user, name: user.name, image: user.image };
  } else room.present.set(user.userId, { user, sockets: new Set([socketId]) });
  return withChange(before, settle(conversationId));
}

/** Se va una pestaña. `left`: era la última de esa persona. */
export function leaveCanvas(conversationId: number, userId: number, socketId: string): EditorState & { changed: boolean; left: boolean } {
  const before = settle(conversationId);
  const room = rooms.get(conversationId);
  const present = room?.present.get(userId);
  let left = false;
  if (room && present?.sockets.delete(socketId) && present.sockets.size === 0) {
    room.present.delete(userId);
    left = true;
  }
  return { ...withChange(before, settle(conversationId)), left };
}

/**
 * Toma el turno para editar desde Claude. Si otra persona está editando no lo
 * toma y dice quién es. `onChange` avisa a la sala; quien lo toma debe llamar
 * a `release` al terminar.
 */
export function claimCanvas(
  conversationId: number,
  user: { userId: number; name: string },
  onChange: (state: EditorState) => void,
): { ok: true; release: () => void } | { ok: false; editorName: string } {
  const before = settle(conversationId);
  if (before.editorUserId !== null && before.editorUserId !== user.userId) return { ok: false, editorName: before.editorName! };

  const room = roomOf(conversationId);
  const hold: Hold = (room.hold ??= { ...user, active: 0 });
  clearTimeout(hold.timer);
  hold.active++;
  const after = withChange(before, settle(conversationId));
  if (after.changed) onChange(after);

  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      if (--hold.active > 0) return;
      hold.timer = setTimeout(() => {
        const held = settle(conversationId);
        room.hold = null;
        const now = withChange(held, settle(conversationId));
        if (now.changed) onChange(now);
      }, HOLD_LINGER_MS);
      hold.timer.unref?.();
    },
  };
}

function withChange(before: EditorState, after: EditorState): EditorState & { changed: boolean } {
  return { ...after, changed: before.editorUserId !== after.editorUserId || before.editorName !== after.editorName };
}
