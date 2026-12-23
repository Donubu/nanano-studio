"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatDateLocal } from "@/lib/utils";
import { count } from "./activity";
import { load, send } from "./send";
import { AddPerson, FormError, ListRow, PageLoading, Person, QuietButton, Section, SwitchRow, fieldClass, type ConfirmRequest } from "./ui";

type GenType = "image" | "video";

interface CreditStatus {
  type: GenType;
  effective_limit: number | null;
  used: number;
  remaining: number | null;
  blocked: boolean;
}

interface CreditsSummary {
  client_id: number;
  policy: {
    monthly_image_limit: number | null;
    monthly_video_limit: number | null;
  };
  period: { year: number; month: number };
  usage: { image: CreditStatus; video: CreditStatus };
  adjustments_total: { image: number; video: number };
}

interface AdjustmentRow {
  id: number;
  client_id: number;
  period_year: number;
  period_month: number;
  generation_type: GenType;
  delta: number;
  reason: string | null;
  created_by_name: string | null;
  created_by_email: string | null;
  created_at: string;
}

interface ExceptionRow {
  id: number;
  user_id: number;
  reason: string | null;
  created_at: string;
  user_email: string;
  user_name: string | null;
  user_image: string | null;
}

const TYPES: { id: GenType; label: string }[] = [
  { id: "image", label: "Imágenes" },
  { id: "video", label: "Videos" },
];
const signed = (n: number) => `${n > 0 ? "+" : ""}${count(n)}`;
const monthName = (year: number, month: number) => new Date(year, month - 1, 1).toLocaleDateString("es-CL", { month: "long", year: "numeric" });

export default function ClientCreditsSection({ clientId, onConfirm }: { clientId: number; onConfirm: (request: ConfirmRequest) => void }) {
  const [data, setData] = useState<{ summary: CreditsSummary; adjustments: AdjustmentRow[]; exceptions: ExceptionRow[] } | null>(null);
  const [users, setUsers] = useState<{ id: number; name: string | null; email: string; deleted_at: string | null }[]>([]);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const base = `/api/clients/${clientId}`;

  const refresh = useCallback(async () => {
    const [summary, adjustments, exceptions] = await Promise.all([
      load<CreditsSummary>(`${base}/credits`),
      load<AdjustmentRow[]>(`${base}/credits/adjustments`),
      load<ExceptionRow[]>(`${base}/exceptions`),
    ]);
    if (summary && adjustments && exceptions) setData({ summary, adjustments, exceptions });
    setFailed(!(summary && adjustments && exceptions));
  }, [base]);

  useEffect(() => {
    void (async () => {
      await refresh();
      setUsers((await load<typeof users>("/api/users")) ?? []);
    })();
  }, [refresh]);

  if (!data) return failed ? <p className="text-muted-foreground">No se pudieron cargar las cuotas. Recarga la página.</p> : <PageLoading />;
  const { summary, adjustments, exceptions } = data;
  const month = monthName(summary.period.year, summary.period.month);

  const removeButton = (label: string, request: ConfirmRequest) => (
    <Button variant="ghost" size="icon" aria-label={label} onClick={() => onConfirm(request)} className="h-10 w-10 cursor-pointer rounded-xl text-muted-foreground">
      <X aria-hidden />
    </Button>
  );
  const removing = (url: string) => async () => {
    const problem = await send(url, "DELETE");
    if (!problem) await refresh();
    return problem;
  };

  return (
    <div className="space-y-14">
      {failed && <FormError>No se pudieron actualizar los datos. Recarga la página.</FormError>}
      <Section title={`Uso de ${month}`} description="Se cuenta cada imagen o video terminado, sin importar el modelo ni la calidad. Texto, audio y música no se cuentan.">
        {/* Al guardar, el formulario parte de nuevo con lo que quedó en la base */}
        <Limits key={JSON.stringify(summary.policy)} summary={summary} url={`${base}/credits`} onSaved={refresh} />
      </Section>

      <Section title="Ajustes del mes" description="Suman o restan a la cuota de un mes puntual, sin cambiar el límite de siempre.">
        <ul>
          {adjustments.map((a) => (
            <ListRow
              key={a.id}
              actions={removeButton("Eliminar ajuste", {
                title: "¿Eliminar este ajuste?",
                description: `La cuota de ${monthName(a.period_year, a.period_month)} vuelve a calcularse sin él.`,
                action: "Eliminar ajuste",
                run: removing(`${base}/credits/adjustments/${a.id}`),
              })}
            >
              <div>
                <span className="font-semibold tabular-nums">
                  {signed(a.delta)} {a.generation_type === "image" ? "imágenes" : "videos"}
                </span>
                <span className="ml-2 text-muted-foreground">{monthName(a.period_year, a.period_month)}</span>
              </div>
              <div className="text-[13px] text-muted-foreground">
                {a.reason && `${a.reason}. `}
                Agregado el {formatDateLocal(a.created_at)}
                {(a.created_by_name || a.created_by_email) && ` por ${a.created_by_name || a.created_by_email}`}
              </div>
            </ListRow>
          ))}
        </ul>
        <AdjustmentForm url={`${base}/credits/adjustments`} period={summary.period} month={month} onSaved={refresh} />
      </Section>

      <Section title="Personas sin límite" description="Pueden generar aunque se acabe la cuota, y lo que hacen no la descuenta.">
        <FormError>{error}</FormError>
        <ul>
          {exceptions.map((e) => (
            <ListRow
              key={e.id}
              actions={removeButton(`Quitar a ${e.user_name || e.user_email}`, {
                title: `¿Quitar a ${e.user_name || e.user_email}?`,
                description: "Desde ahora le aplicará la cuota del cliente.",
                action: "Quitar",
                run: removing(`${base}/exceptions/${e.user_id}`),
              })}
            >
              <Person name={e.user_name} email={e.user_email} image={e.user_image} note={e.reason} />
            </ListRow>
          ))}
        </ul>
        <AddPerson
          people={users.filter((u) => !u.deleted_at && !exceptions.some((e) => e.user_id === u.id))}
          action="Agregar sin límite"
          onAdd={async (userId) => {
            const problem = await send(`${base}/exceptions`, "POST", { user_id: userId, reason: reason.trim() || null });
            setError(problem);
            if (problem) return false;
            setReason("");
            await refresh();
            return true;
          }}
        >
          <input aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} className={cn(fieldClass, "sm:max-w-xs")} />
        </AddPerson>
      </Section>
    </div>
  );
}

function Limits({ summary, url, onSaved }: { summary: CreditsSummary; url: string; onSaved: () => Promise<void> }) {
  const saved = { image: summary.policy.monthly_image_limit, video: summary.policy.monthly_video_limit };
  const [limits, setLimits] = useState({
    image: { unlimited: saved.image === null, value: String(saved.image ?? "") },
    video: { unlimited: saved.video === null, value: String(saved.video ?? "") },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = (type: GenType) => (limits[type].unlimited ? null : Number(limits[type].value));
  const changed = TYPES.some(({ id }) => limits[id].unlimited !== (saved[id] === null) || (!limits[id].unlimited && limits[id].value !== String(saved[id])));

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const problem = await send(url, "PUT", { monthly_image_limit: next("image"), monthly_video_limit: next("video") });
        setError(problem);
        if (!problem) await onSaved();
        setBusy(false);
      }}
    >
      <FormError>{error}</FormError>
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {TYPES.map(({ id, label }) => {
          const { used, effective_limit: limit } = summary.usage[id];
          const adjusted = summary.adjustments_total[id];
          const full = limit !== null && used >= limit;
          return (
            <div key={id}>
              <h3 className="text-sm text-muted-foreground">{label}</h3>
              <p className="mt-1 text-sm">
                <span className="font-display text-[28px] tabular-nums">{count(used)}</span>
                <span className="ml-2 text-muted-foreground">{limit === null ? "sin límite" : `de ${count(limit)}`}</span>
              </p>
              {limit !== null && (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div className={cn("h-full rounded-full", full ? "bg-destructive" : "bg-brand")} style={{ width: `${limit > 0 ? Math.min(100, (used / limit) * 100) : 100}%` }} />
                </div>
              )}
              <p className="mt-2 min-h-5 text-[13px] text-muted-foreground">
                {limit === 0 ? "Bloqueado: nadie puede generar. " : full ? "Cuota agotada. " : ""}
                {adjusted !== 0 && saved[id] !== null && `Incluye ${signed(adjusted)} de ajustes de este mes.`}
              </p>
              <SwitchRow label="Sin límite mensual" checked={limits[id].unlimited} onChange={(unlimited) => setLimits({ ...limits, [id]: { ...limits[id], unlimited } })} />
              {!limits[id].unlimited && (
                <label className="mt-2 block space-y-2">
                  <span className="block text-sm font-semibold">Límite al mes</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={limits[id].value}
                    onChange={(e) => setLimits({ ...limits, [id]: { ...limits[id], value: e.target.value } })}
                    className={fieldClass}
                  />
                  <span className="block text-[13px] text-muted-foreground">Con 0 queda bloqueado.</span>
                </label>
              )}
            </div>
          );
        })}
      </div>
      {changed && (
        <QuietButton type="submit" disabled={busy} className="mt-6">
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Guardar límites
        </QuietButton>
      )}
    </form>
  );
}

function AdjustmentForm({ url, period, month, onSaved }: { url: string; period: CreditsSummary["period"]; month: string; onSaved: () => Promise<void> }) {
  const [type, setType] = useState<GenType>("image");
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-4 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const problem = await send(url, "POST", {
          period_year: period.year,
          period_month: period.month,
          generation_type: type,
          delta: Number(delta),
          reason: reason.trim() || null,
        });
        setError(problem);
        if (!problem) {
          setDelta("");
          setReason("");
          await onSaved();
        }
        setBusy(false);
      }}
    >
      <FormError>{error}</FormError>
      <p className="text-sm font-semibold">Ajustar {month}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value as GenType)} className={cn(fieldClass, "sm:w-36")}>
          {TYPES.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
        <input type="number" step={1} required aria-label="Cantidad (negativa para restar)" placeholder="Ej: 50 o -50" value={delta} onChange={(e) => setDelta(e.target.value)} className={cn(fieldClass, "sm:w-36")} />
        <input aria-label="Motivo (opcional)" placeholder="Motivo (opcional)" value={reason} onChange={(e) => setReason(e.target.value)} className={cn(fieldClass, "sm:max-w-xs")} />
        <QuietButton type="submit" disabled={busy || !Number(delta)}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Agregar ajuste
        </QuietButton>
      </div>
    </form>
  );
}
