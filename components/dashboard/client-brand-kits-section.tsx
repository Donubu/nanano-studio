"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { BrandKit, EMPTY_KIT_CONTENT, brandKitFromApi } from "@/lib/production/brand-kit";
import { cn, formatDateLocal } from "@/lib/utils";
import { BrandKitEditor } from "./brand-kit-editor";
import { load, send } from "./send";
import { ConfirmDialog, FormError, ListRow, PageLoading, QuietButton, RowMenu, Section, fieldClass, type ConfirmRequest } from "./ui";

const URL = "/api/production/brand-kits";
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function ClientBrandKitsSection({ clientId }: { clientId: number }) {
  const [kits, setKits] = useState<BrandKit[] | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  // Los eliminados se guardan (borrado suave) y se pueden recuperar desde acá.
  const [showDeleted, setShowDeleted] = useState(false);

  const refresh = useCallback(async () => {
    const rows = await load<Parameters<typeof brandKitFromApi>[0][]>(`${URL}?client_id=${clientId}${showDeleted ? "&include_deleted=true" : ""}`);
    setKits((rows ?? []).map((row) => brandKitFromApi(row)));
    if (!rows) setError("No se pudieron cargar los kits. Recarga la página.");
  }, [clientId, showDeleted]);

  useEffect(() => {
    void (async () => refresh())();
  }, [refresh]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName?.trim()) return;
    setCreating(true);
    const created = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: clientId,
        name: newName.trim(),
        colors_json: { tokens: [] },
        typography_json: { fonts: [], scales: [] },
        logos_json: { logos: [] },
        spacing_json: { tokens: [] },
      }),
    })
      .then((res) => (res.ok ? (res.json() as Promise<{ id: number }>) : null))
      .catch(() => null);
    setError(created ? null : "No se pudo crear el kit. Vuelve a intentarlo.");
    if (created) {
      setNewName(null);
      await refresh();
      setEditingId(created.id);
    }
    setCreating(false);
  };

  const askDelete = (kit: BrandKit) =>
    setConfirm({
      title: `¿Eliminar el kit ${kit.name}?`,
      description: "Puedes recuperarlo después con “Ver eliminados”.",
      action: "Eliminar kit",
      run: async () => {
        const failed = await send(`${URL}/${kit.id}`, "DELETE");
        if (failed) return failed;
        if (editingId === kit.id) setEditingId(null);
        await refresh();
        return null;
      },
    });

  const restore = async (kit: BrandKit) => {
    const failed = await send(`${URL}/${kit.id}`, "PUT", { restore: true });
    setError(failed);
    if (!failed) await refresh();
  };

  return (
    <Section
      title="Kits de marca"
      description="Colores, tipografías, logos y espacios que usan las piezas de producción."
      actions={
        <>
          <button
            type="button"
            aria-pressed={showDeleted}
            onClick={() => setShowDeleted(!showDeleted)}
            className="h-11 cursor-pointer rounded-xl px-3 text-sm font-semibold text-muted-foreground hover:text-foreground"
          >
            {showDeleted ? "Ocultar eliminados" : "Ver eliminados"}
          </button>
          {newName === null && (
            <QuietButton onClick={() => setNewName("")}>
              <Plus aria-hidden /> Crear kit
            </QuietButton>
          )}
        </>
      }
    >
      <FormError>{error}</FormError>
      {newName !== null && (
        <form onSubmit={create} className="mb-4 flex flex-wrap gap-2">
          <input autoFocus aria-label="Nombre del kit" placeholder="Nombre del kit" value={newName} onChange={(e) => setNewName(e.target.value)} className={cn(fieldClass, "sm:w-72")} />
          <QuietButton type="submit" disabled={!newName.trim() || creating}>
            {creating && <Loader2 className="animate-spin" aria-hidden />}
            Crear kit
          </QuietButton>
          <QuietButton type="button" variant="ghost" onClick={() => setNewName(null)} disabled={creating}>Cancelar</QuietButton>
        </form>
      )}

      {!kits ? (
        <PageLoading />
      ) : kits.length === 0 ? (
        !error && <p className="py-4 text-muted-foreground">Este cliente todavía no tiene kits de marca.</p>
      ) : (
        <ul>
          {kits.map((kit) => {
            const deleted = !!kit.deleted_at;
            const open = !deleted && editingId === kit.id;
            const c = kit.content ?? EMPTY_KIT_CONTENT;
            const Chevron = open ? ChevronDown : ChevronRight;
            const summary = (
              <>
                <span className="flex flex-wrap items-center gap-x-3">
                  <span className="font-semibold">{kit.name}</span>
                  {kit.is_default && !deleted && <span className="text-[13px] text-muted-foreground">Predeterminado</span>}
                  {kit.production_project_id != null && <span className="text-[13px] text-muted-foreground">Solo de un proyecto</span>}
                </span>
                <span className="block text-[13px] text-muted-foreground">
                  {deleted && kit.deleted_at
                    ? `Eliminado el ${formatDateLocal(kit.deleted_at)}`
                    : [
                        plural(c.colors.length, "color", "colores"),
                        plural(c.fonts.length, "tipografía", "tipografías"),
                        plural(c.scales.length, "tamaño de letra", "tamaños de letra"),
                        plural(c.spacing.length, "espacio", "espacios"),
                        plural(c.logos.length, "logo", "logos"),
                      ].join(", ")}
                </span>
              </>
            );
            return (
              <li key={kit.id}>
                <ul>
                  <ListRow
                    actions={
                      deleted ? (
                        <QuietButton onClick={() => restore(kit)}>
                          <RotateCcw aria-hidden /> Recuperar
                        </QuietButton>
                      ) : (
                        <RowMenu label={`Acciones de ${kit.name}`}>
                          <DropdownMenuItem variant="destructive" onClick={() => askDelete(kit)}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                        </RowMenu>
                      )
                    }
                  >
                    {deleted ? (
                      <div className="py-1 opacity-70">{summary}</div>
                    ) : (
                      <button type="button" aria-expanded={open} onClick={() => setEditingId(open ? null : kit.id)} className="flex w-full cursor-pointer items-center gap-3 py-1 text-left">
                        <Chevron className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="min-w-0">{summary}</span>
                        <span className="ml-auto hidden shrink-0 gap-1 sm:flex" aria-hidden>
                          {c.colors.slice(0, 8).map((color, i) => (
                            <span key={i} className="h-6 w-6 rounded-full border" style={{ backgroundColor: color.value }} />
                          ))}
                        </span>
                      </button>
                    )}
                  </ListRow>
                </ul>
                {open && (
                  <div className="py-4">
                    <BrandKitEditor
                      kit={kit}
                      onCancel={() => setEditingId(null)}
                      onSaved={(content, name, isDefault) => {
                        setKits((prev) =>
                          (prev ?? []).map((k) => (k.id === kit.id ? { ...k, name, is_default: isDefault, content } : isDefault ? { ...k, is_default: false } : k)),
                        );
                        setEditingId(null);
                      }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </Section>
  );
}
