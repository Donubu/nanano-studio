"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, Eye, EyeOff, Loader2, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { load, send } from "@/components/dashboard/send";
import {
  BrandButton,
  ConfirmDialog,
  Field,
  FilterTabs,
  FormError,
  ListRow,
  PageHeader,
  PageLoading,
  QuietButton,
  RowMenu,
  Section,
  SwitchRow,
  dialogClass,
  fieldClass,
  type ConfirmRequest,
} from "@/components/dashboard/ui";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { OPENROUTER_MODEL_CAPS } from "@/lib/openrouter-video-caps";
import { cn } from "@/lib/utils";

type ModelType = "text" | "image" | "video" | "audio" | "music";
const TYPES: { id: ModelType; label: string }[] = [
  { id: "text", label: "Texto" },
  { id: "image", label: "Imagen" },
  { id: "video", label: "Video" },
  { id: "audio", label: "Voz" },
  { id: "music", label: "Música" },
];

const PROVIDERS: Record<string, string> = {
  gemini: "Google (API Gemini)",
  vertex: "Google (Vertex)",
  omni: "Google (Omni)",
  chirp: "Google (Chirp)",
  kling: "Kling",
  openrouter: "OpenRouter",
  xai: "xAI",
};

/** Precios en USD. `types`: dónde se usa cada uno. */
const COSTS = [
  { key: "cost_input_per_million", label: "Entrada, por millón de tokens", types: ["text"] },
  { key: "cost_output_per_million", label: "Salida, por millón de tokens", types: ["text"] },
  { key: "cost_image_1k", label: "Imagen 1K", types: ["image"] },
  { key: "cost_image_2k", label: "Imagen 2K", types: ["image"] },
  { key: "cost_image_4k", label: "Imagen 4K", types: ["image"] },
  { key: "cost_video_per_second", label: "Segundo de video", types: ["video"] },
  { key: "cost_audio_per_minute", label: "Minuto de voz", types: ["audio"] },
] as const satisfies { key: string; label: string; types: ModelType[] }[];
type CostKey = (typeof COSTS)[number]["key"];

const INPUTS = [
  { key: "supports_images", label: "Imágenes" },
  { key: "supports_audio", label: "Audio" },
  { key: "supports_video", label: "Video" },
] as const;
type InputKey = (typeof INPUTS)[number]["key"];

type Model = Record<CostKey, number | string> & Record<InputKey, boolean | number> & {
  id: number;
  model_id: string;
  display_name: string;
  description: string | null;
  is_active: boolean | number;
  is_obsolete: boolean | number;
  is_default: boolean | number;
  replaced_by_model_id: number | null;
  max_tokens: number;
  api_backend: string | null;
  generation_type: ModelType;
};

type Status = "disponibles" | "inactivos" | "retirados";
const statusOf = (m: Model): Status => (m.is_obsolete ? "retirados" : m.is_active ? "disponibles" : "inactivos");
const EMPTY: Record<Status, string> = {
  disponibles: "No hay modelos disponibles. Nadie puede generar hasta que actives uno.",
  inactivos: "No hay modelos inactivos.",
  retirados: "No hay modelos retirados.",
};

// Un segundo de video o un minuto de voz pueden costar fracciones de centavo.
const price = (n: number) => `US$${n.toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 5 })}`;
const range = (values: number[]) => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? price(min) : `${price(min)} a ${price(max)}`;
};

/** Lo que cuesta, en la unidad en que se cobra. */
function priceOf(m: Model): { value: string; unit: string } | null {
  if (m.api_backend === "openrouter") {
    const pricing = OPENROUTER_MODEL_CAPS[m.model_id]?.pricing;
    if (!pricing) return null;
    const rates = Object.values(pricing.rates).filter((r): r is number => !!r);
    return pricing.unit === "second"
      ? { value: range(rates), unit: "por segundo, según resolución" }
      : { value: range(rates.map((r) => r * 1_000_000)), unit: "por millón de tokens, según resolución" };
  }
  const n = (key: CostKey) => Number(m[key]) || 0;
  const tokens = n("cost_input_per_million") || n("cost_output_per_million")
    ? { value: `${price(n("cost_input_per_million"))} / ${price(n("cost_output_per_million"))}`, unit: "por millón de tokens, entrada / salida" }
    : null;
  if (m.generation_type === "music") return { value: "Precio fijo", unit: "por canción" };
  if (m.generation_type === "video") return n("cost_video_per_second") ? { value: price(n("cost_video_per_second")), unit: "por segundo" } : null;
  if (m.generation_type === "audio") return n("cost_audio_per_minute") ? { value: price(n("cost_audio_per_minute")), unit: "por minuto" } : tokens;
  if (m.generation_type === "image") {
    const sizes = [n("cost_image_1k"), n("cost_image_2k"), n("cost_image_4k")].filter(Boolean);
    return sizes.length ? { value: range(sizes), unit: "por imagen, según tamaño" } : null;
  }
  return tokens;
}

export default function ModelsPage() {
  const [models, setModels] = useState<Model[] | null>(null);
  const [status, setStatus] = useState<Status>("disponibles");
  const [form, setForm] = useState<{ model: Model | null } | null>(null);
  const [retiring, setRetiring] = useState<Model | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const list = await load<Model[]>("/api/models?active=false");
    if (list) setModels(list);
    else {
      setModels((prev) => prev ?? []);
      setError("No se pudieron cargar los modelos. Recarga la página.");
    }
  }, []);

  useEffect(() => {
    void (async () => refresh())();
  }, [refresh]);

  if (!models) return <PageLoading />;

  const update = async (model: Model, change: object) => {
    const failed = await send(`/api/models/${model.id}`, "PUT", change);
    setError(failed);
    if (!failed) await refresh();
  };
  const askDelete = (model: Model) =>
    setConfirm({
      title: `¿Eliminar ${model.display_name}?`,
      description: "Se borra de la lista y no se puede recuperar. Solo se puede si nadie lo ha usado; si ya se usó, retíralo.",
      action: "Eliminar modelo",
      run: async () => {
        const failed = await send(`/api/models/${model.id}`, "DELETE");
        if (!failed) await refresh();
        return failed;
      },
    });

  const shown = models.filter((m) => statusOf(m) === status);
  const total = (s: Status) => models.filter((m) => statusOf(m) === s).length;

  return (
    <div className="space-y-8">
      <PageHeader title="Modelos" description="Los disponibles aparecen en todos los proyectos. Los de OpenRouter, solo a quienes tengan ese permiso en Usuarios.">
        <BrandButton onClick={() => setForm({ model: null })}>
          <Plus aria-hidden /> Agregar modelo
        </BrandButton>
      </PageHeader>

      <FilterTabs
        label="Estado de los modelos"
        value={status}
        onChange={setStatus}
        options={[
          { id: "disponibles", label: "Disponibles", count: total("disponibles") },
          { id: "inactivos", label: "Inactivos", count: total("inactivos") },
          { id: "retirados", label: "Retirados", count: total("retirados") },
        ]}
      />
      <FormError>{error}</FormError>
      {shown.length === 0 && !error && <p className="py-4 text-muted-foreground">{EMPTY[status]}</p>}

      <div className="space-y-12">
        {TYPES.map((type) => {
          const list = shown.filter((m) => m.generation_type === type.id);
          if (list.length === 0) return null;
          return (
            <Section key={type.id} title={type.label}>
              <ul>
                {list.map((m) => {
                  const cost = priceOf(m);
                  const replacement = models.find((r) => r.id === m.replaced_by_model_id);
                  return (
                    <ListRow
                      key={m.id}
                      actions={
                        <RowMenu label={`Acciones de ${m.display_name}`}>
                          {status === "disponibles" && !m.is_default && (
                            <DropdownMenuItem onClick={() => update(m, { is_default: true })}><Star aria-hidden /> Usar por defecto</DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => setForm({ model: m })}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                          {status === "disponibles" && !m.is_default && (
                            <DropdownMenuItem onClick={() => update(m, { is_active: false })}><EyeOff aria-hidden /> Desactivar</DropdownMenuItem>
                          )}
                          {status === "inactivos" && (
                            <DropdownMenuItem onClick={() => update(m, { is_active: true })}><Eye aria-hidden /> Activar</DropdownMenuItem>
                          )}
                          {status !== "retirados" && (
                            <DropdownMenuItem onClick={() => setRetiring(m)}><Archive aria-hidden /> Retirar</DropdownMenuItem>
                          )}
                          {!m.is_default && (
                            <DropdownMenuItem variant="destructive" onClick={() => askDelete(m)}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                          )}
                        </RowMenu>
                      }
                    >
                      <div className="grid gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3">
                            <span className="font-semibold">{m.display_name}</span>
                            {!!m.is_default && (
                              <span className="flex items-center gap-1.5 text-[13px]"><Star className="h-3.5 w-3.5 fill-brand text-brand" aria-hidden /> Por defecto</span>
                            )}
                          </div>
                          <div className="text-[13px] break-words text-muted-foreground">
                            {m.api_backend ? (PROVIDERS[m.api_backend] ?? m.api_backend) : "Sin proveedor"}, <span className="font-mono text-xs">{m.model_id}</span>
                          </div>
                          {status === "retirados" && replacement && (
                            <div className="text-[13px] text-muted-foreground">Reemplazado por {replacement.display_name}</div>
                          )}
                        </div>
                        <div className="text-[13px] text-muted-foreground md:text-right">
                          {cost ? (
                            <>
                              <span className="font-semibold tabular-nums text-foreground md:block md:text-sm">{cost.value}</span> {cost.unit}
                            </>
                          ) : (
                            "Sin precio definido"
                          )}
                        </div>
                      </div>
                    </ListRow>
                  );
                })}
              </ul>
            </Section>
          );
        })}
      </div>

      <Dialog open={!!form} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>{form?.model ? "Editar modelo" : "Agregar modelo"}</DialogTitle>
            <DialogDescription className="sr-only">Datos del modelo</DialogDescription>
          </DialogHeader>
          {form && <ModelForm model={form.model} onSaved={refresh} close={() => setForm(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!retiring} onOpenChange={(open) => !open && setRetiring(null)}>
        <DialogContent className={dialogClass}>
          {retiring && <RetireForm model={retiring} models={models} onSaved={refresh} close={() => setRetiring(null)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function ModelForm({ model, onSaved, close }: { model: Model | null; onSaved: () => Promise<void>; close: () => void }) {
  const [data, setData] = useState({
    model_id: model?.model_id ?? "",
    display_name: model?.display_name ?? "",
    description: model?.description ?? "",
    api_backend: model ? (model.api_backend ?? "") : "gemini",
    max_tokens: String(model?.max_tokens ?? 8192),
    is_active: model ? !!model.is_active : true,
  });
  const [type, setType] = useState<ModelType>(model?.generation_type ?? "image");
  const [inputs, setInputs] = useState(() => Object.fromEntries(INPUTS.map((i) => [i.key, !!model?.[i.key]])) as Record<InputKey, boolean>);
  const [costs, setCosts] = useState(() => Object.fromEntries(COSTS.map((c) => [c.key, String(Number(model?.[c.key]) || 0)])) as Record<CostKey, string>);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Los del tipo elegido, más cualquiera que ya tenga un valor guardado.
  const visibleCosts = COSTS.filter((c) => (c.types as readonly ModelType[]).includes(type) || Number(model?.[c.key]) > 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const failed = await send(model ? `/api/models/${model.id}` : "/api/models", model ? "PUT" : "POST", {
      ...data,
      api_backend: data.api_backend || null,
      max_tokens: Number(data.max_tokens),
      ...inputs,
      ...Object.fromEntries(COSTS.map((c) => [c.key, Number(costs[c.key]) || 0])),
      ...(model && type === model.generation_type
        ? {}
        : {
            supports_image_generation: type === "image",
            supports_video_generation: type === "video",
            supports_audio_generation: type === "audio",
            supports_music_generation: type === "music",
          }),
    });
    setError(failed);
    if (!failed) {
      await onSaved();
      close();
    }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <FormError>{error}</FormError>
      <Field label="Nombre" hint="Como lo ve el equipo al elegir modelo.">
        <input required maxLength={255} value={data.display_name} onChange={(e) => setData({ ...data, display_name: e.target.value })} className={fieldClass} />
      </Field>
      <Field label="Identificador" hint="El nombre exacto que usa el proveedor en su API.">
        <input required maxLength={255} placeholder="ej: gemini-3.8-flash" value={data.model_id} onChange={(e) => setData({ ...data, model_id: e.target.value.trim() })} className={cn(fieldClass, "font-mono")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Qué genera" hint={model?.is_default ? "Es el modelo por defecto: elige otro antes de cambiarlo." : undefined}>
          <select disabled={!!model?.is_default} value={type} onChange={(e) => setType(e.target.value as ModelType)} className={fieldClass}>
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Proveedor">
          <select required={!model || !!model.api_backend} value={data.api_backend} onChange={(e) => setData({ ...data, api_backend: e.target.value })} className={fieldClass}>
            {model && !model.api_backend && <option value="">Sin proveedor</option>}
            {Object.entries(PROVIDERS).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Descripción (opcional)">
        <textarea rows={2} maxLength={1000} value={data.description} onChange={(e) => setData({ ...data, description: e.target.value })} className={cn(fieldClass, "h-auto resize-none py-2.5")} />
      </Field>
      <fieldset>
        <legend className="text-sm font-semibold">Qué puede recibir además de texto</legend>
        <div className="mt-1 flex flex-wrap gap-x-6">
          {INPUTS.map((i) => (
            <label key={i.key} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={inputs[i.key]} onChange={(e) => setInputs({ ...inputs, [i.key]: e.target.checked })} className="h-4 w-4 accent-primary" />
              {i.label}
            </label>
          ))}
        </div>
      </fieldset>
      {data.api_backend === "openrouter" || visibleCosts.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          {data.api_backend === "openrouter" ? "El precio de los modelos de OpenRouter está en el código de la app." : "El precio por canción está en el código de la app."}
        </p>
      ) : (
        <fieldset>
          <legend className="mb-3 text-sm font-semibold">Precio en dólares</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {visibleCosts.map((c) => (
              <label key={c.key} className="block space-y-2 text-[13px] text-muted-foreground">
                <span className="block">{c.label}</span>
                <input type="number" min={0} step="any" required value={costs[c.key]} onChange={(e) => setCosts({ ...costs, [c.key]: e.target.value })} className={cn(fieldClass, "text-foreground")} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {type === "text" && (
        <Field label="Largo máximo de la respuesta, en tokens">
          <input type="number" min={1} max={1000000} step={1} required value={data.max_tokens} onChange={(e) => setData({ ...data, max_tokens: e.target.value })} className={fieldClass} />
        </Field>
      )}
      {!model && <SwitchRow label="Disponible desde ya" hint="Aparece en todos los proyectos al guardar" checked={data.is_active} onChange={(is_active) => setData({ ...data, is_active })} />}
      <DialogFooter>
        <QuietButton type="button" onClick={close}>Cancelar</QuietButton>
        <BrandButton type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" aria-hidden />}
          {model ? "Guardar" : "Agregar modelo"}
        </BrandButton>
      </DialogFooter>
    </form>
  );
}

function RetireForm({ model, models, onSaved, close }: { model: Model; models: Model[]; onSaved: () => Promise<void>; close: () => void }) {
  const [replacement, setReplacement] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const options = models.filter((m) => m.id !== model.id && statusOf(m) === "disponibles" && m.generation_type === model.generation_type);
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const failed = await send(`/api/models/${model.id}/obsolete`, "POST", { replacement_model_id: replacement ? Number(replacement) : null });
        setError(failed);
        if (!failed) {
          await onSaved();
          close();
        }
        setSaving(false);
      }}
    >
      <DialogHeader>
        <DialogTitle>¿Retirar {model.display_name}?</DialogTitle>
        <DialogDescription>Nadie podrá elegirlo y no se puede volver a activar desde acá. Lo que ya se generó con él se conserva.</DialogDescription>
      </DialogHeader>
      <FormError>{error}</FormError>
      <Field label={model.is_default ? "Reemplazo" : "Reemplazo (opcional)"} hint={model.is_default ? "Es el modelo por defecto: el reemplazo toma su lugar." : undefined}>
        <select required={!!model.is_default} value={replacement} onChange={(e) => setReplacement(e.target.value)} className={fieldClass}>
          <option value="">{model.is_default ? "Elige un modelo" : "Sin reemplazo"}</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>{m.display_name}</option>
          ))}
        </select>
      </Field>
      <DialogFooter>
        <QuietButton type="button" onClick={close}>Cancelar</QuietButton>
        <BrandButton type="submit" disabled={saving}>
          {saving && <Loader2 className="animate-spin" aria-hidden />}
          Retirar modelo
        </BrandButton>
      </DialogFooter>
    </form>
  );
}
