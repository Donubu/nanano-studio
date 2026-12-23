"use client";

import { FilterTabs, fieldClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

// Selector de período de las pantallas de Uso. El servidor lo lee con `requestRange`.

export type PeriodId = "1" | "7" | "30" | "90" | "all" | "custom";
export interface PeriodValue {
  id: PeriodId;
  from: string;
  to: string;
}

const OPTIONS: { id: PeriodId; label: string }[] = [
  { id: "1", label: "Hoy" },
  { id: "7", label: "7 días" },
  { id: "30", label: "30 días" },
  { id: "90", label: "90 días" },
  { id: "all", label: "Todo" },
  { id: "custom", label: "Elegir fechas" },
];

/** Parámetros para la API, o null si las fechas están incompletas o al revés. */
export function periodQuery(p: PeriodValue): Record<string, string> | null {
  if (p.id !== "custom") return { period: p.id };
  return p.from && p.to && p.from <= p.to ? { date_from: p.from, date_to: p.to } : null;
}

export function PeriodPicker({ value, onChange }: { value: PeriodValue; onChange: (value: PeriodValue) => void }) {
  const backwards = value.id === "custom" && !!value.from && !!value.to && value.from > value.to;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterTabs label="Período" value={value.id} onChange={(id) => onChange({ ...value, id })} options={OPTIONS} />
      {value.id === "custom" && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <input type="date" aria-label="Desde" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} className={cn(fieldClass, "w-40 text-foreground")} />
          a
          <input type="date" aria-label="Hasta" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} className={cn(fieldClass, "w-40 text-foreground")} />
        </div>
      )}
      {backwards && <p role="alert" className="text-sm text-destructive">La primera fecha debe ser anterior a la segunda.</p>}
    </div>
  );
}
