"use client";

import { useState, type ReactNode } from "react";
import { Field, fieldClass } from "@/components/dashboard/ui";
import { cn } from "@/lib/utils";

const FORMATS = {
  // Pesos sin decimales: el punto separa miles.
  clp: { prefix: "$", suffix: "", decimals: 0, parse: (t: string) => t.replace(/[.\s]/g, "").replace(",", ".") },
  usd: { prefix: "US$", suffix: "", decimals: 2, parse: parseDecimal },
  rate: { prefix: "$", suffix: "", decimals: 2, parse: parseDecimal },
  percent: { prefix: "", suffix: "%", decimals: 2, parse: (t: string) => t.replace(",", ".") },
};

/** "7.500,50", "7500.50" y "7.500" (miles) son lo que la gente escribe. */
function parseDecimal(text: string) {
  const t = text.replace(/\s/g, "");
  return t.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t;
}

/** Número con su unidad. Vacío o inválido entrega null: la pantalla no deja guardar. */
export function NumberField({ label, hint, unit, value, onChange }: {
  label: string;
  hint?: ReactNode;
  unit: keyof typeof FORMATS;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const { prefix, suffix, decimals, parse } = FORMATS[unit];
  // Mientras se escribe se respeta el texto; al salir se muestra con formato.
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing ?? (value === null ? "" : value.toLocaleString("es-CL", { maximumFractionDigits: decimals, useGrouping: true }));
  return (
    <Field label={label} hint={hint}>
      <span className="relative block">
        {prefix && <span aria-hidden className="absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">{prefix}</span>}
        <input
          type="text"
          inputMode={decimals ? "decimal" : "numeric"}
          value={shown}
          aria-invalid={value === null}
          onChange={(e) => {
            setTyping(e.target.value);
            const text = parse(e.target.value.trim());
            const n = Number(text);
            onChange(text !== "" && Number.isFinite(n) && n >= 0 ? n : null);
          }}
          onBlur={() => value !== null && setTyping(null)}
          className={cn(fieldClass, "tabular-nums aria-invalid:border-destructive", prefix === "US$" ? "pl-12" : prefix && "pl-7", suffix && "pr-8")}
        />
        {suffix && <span aria-hidden className="absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">{suffix}</span>}
      </span>
    </Field>
  );
}
