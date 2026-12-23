import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HANDOFF_GRACE_MS, HOLD_LINGER_MS, canvasWriteBlock, claimCanvas, editorState, joinCanvas, leaveCanvas, presentUsers } from "../editor-lock";

const user = (userId: number, name: string) => ({ userId, name, image: null, color: "#fff" });
const ana = user(1, "Ana");
const beto = user(2, "Beto");
let id = 0;

beforeEach(() => {
  vi.useFakeTimers();
  id++;
});
afterEach(() => vi.useRealTimers());

const claim = (u: { userId: number; name: string }, onChange = vi.fn()) => {
  const r = claimCanvas(id, u, onChange);
  if (!r.ok) throw new Error(`ocupado por ${r.editorName}`);
  return r;
};

describe("turno en el navegador", () => {
  it("edita la primera persona y al irse pasa a la siguiente", () => {
    expect(joinCanvas(id, ana, "a").editorUserId).toBe(1);
    expect(joinCanvas(id, beto, "b")).toMatchObject({ editorUserId: 1, changed: false });
    expect(leaveCanvas(id, 1, "a")).toMatchObject({ editorUserId: 2, editorName: "Beto", changed: true, left: true });
    expect(leaveCanvas(id, 2, "b").editorUserId).toBeNull();
  });

  it("cerrar una de dos pestañas no suelta el turno", () => {
    joinCanvas(id, ana, "a1");
    joinCanvas(id, beto, "b");
    joinCanvas(id, ana, "a2");
    expect(leaveCanvas(id, 1, "a1")).toMatchObject({ editorUserId: 1, changed: false, left: false });
    expect(presentUsers(id)).toHaveLength(2);
    expect(leaveCanvas(id, 1, "a2")).toMatchObject({ editorUserId: 2, left: true });
  });

  it("la salida de una pestaña desconocida no cambia nada", () => {
    joinCanvas(id, ana, "a");
    expect(leaveCanvas(id, 1, "otra")).toMatchObject({ editorUserId: 1, left: false });
  });
});

describe("turno desde Claude", () => {
  it("no lo toma si otra persona edita, aunque el usuario esté mirando", () => {
    joinCanvas(id, ana, "a");
    joinCanvas(id, beto, "b");
    expect(claimCanvas(id, beto, vi.fn())).toEqual({ ok: false, editorName: "Ana" });
    expect(editorState(id).editorUserId).toBe(1);
  });

  it("el propio canvas abierto no bloquea", () => {
    joinCanvas(id, ana, "a");
    const onChange = vi.fn();
    claim(ana, onChange).release();
    vi.advanceTimersByTime(HOLD_LINGER_MS);
    expect(onChange).not.toHaveBeenCalled();
    expect(editorState(id)).toEqual({ editorUserId: 1, editorName: "Ana" });
  });

  it("quien abre mientras Claude edita entra en solo lectura y recibe el turno al final", () => {
    const onChange = vi.fn();
    const hold = claim(ana, onChange);
    expect(joinCanvas(id, beto, "b")).toMatchObject({ editorUserId: 1, editorName: "Ana (desde Claude)" });
    vi.advanceTimersByTime(HOLD_LINGER_MS * 10);
    expect(editorState(id).editorUserId).toBe(1);
    hold.release();
    hold.release();
    vi.advanceTimersByTime(HOLD_LINGER_MS - 1);
    expect(editorState(id).editorUserId).toBe(1);
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ editorUserId: 2, editorName: "Beto" }));
  });

  it("dos personas desde Claude no editan a la vez", () => {
    const hold = claim(ana);
    expect(claimCanvas(id, beto, vi.fn())).toEqual({ ok: false, editorName: "Ana (desde Claude)" });
    hold.release();
    vi.advanceTimersByTime(HOLD_LINGER_MS);
    expect(claimCanvas(id, beto, vi.fn()).ok).toBe(true);
  });

  it("dura hasta la última operación y cada cambio renueva el rato de gracia", () => {
    const first = claim(ana);
    const second = claim(ana);
    first.release();
    vi.advanceTimersByTime(HOLD_LINGER_MS * 2);
    expect(editorState(id).editorUserId).toBe(1);
    second.release();
    vi.advanceTimersByTime(HOLD_LINGER_MS / 2);
    claim(ana).release();
    vi.advanceTimersByTime(HOLD_LINGER_MS / 2 + 1);
    expect(editorState(id).editorUserId).toBe(1);
    vi.advanceTimersByTime(HOLD_LINGER_MS);
    expect(editorState(id).editorUserId).toBeNull();
  });

  it("si cierra el navegador mientras Claude genera, conserva el turno", () => {
    joinCanvas(id, ana, "a");
    joinCanvas(id, beto, "b");
    claim(ana);
    expect(leaveCanvas(id, 1, "a")).toMatchObject({ editorUserId: 1, editorName: "Ana (desde Claude)", changed: true, left: true });
  });
});

describe("escrituras en el servidor", () => {
  it("solo escribe quien tiene el turno; sin nadie presente, cualquiera", () => {
    expect(canvasWriteBlock(id, 2)).toBeNull();
    joinCanvas(id, ana, "a");
    joinCanvas(id, beto, "b");
    expect(canvasWriteBlock(id, 1)).toBeNull();
    expect(canvasWriteBlock(id, 2)).toBe("Ana");
    expect(canvasWriteBlock(id, 3)).toBe("Ana");
  });

  it("quien cierra alcanza a guardar sus últimos cambios, y después ya no", () => {
    joinCanvas(id, ana, "a");
    joinCanvas(id, beto, "b");
    leaveCanvas(id, 1, "a");
    expect(canvasWriteBlock(id, 1)).toBeNull();
    expect(canvasWriteBlock(id, 2)).toBeNull();
    vi.advanceTimersByTime(HANDOFF_GRACE_MS);
    expect(canvasWriteBlock(id, 1)).toBe("Beto");
  });

  it("el margen vale aunque la sala haya quedado vacía un momento", () => {
    joinCanvas(id, ana, "a");
    leaveCanvas(id, 1, "a");
    joinCanvas(id, beto, "b");
    expect(canvasWriteBlock(id, 1)).toBeNull();
    expect(canvasWriteBlock(id, 3)).toBe("Beto");
  });
});
