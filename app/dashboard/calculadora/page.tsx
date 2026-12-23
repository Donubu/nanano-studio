"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { NumberField } from "@/components/dashboard/number-field";
import { load, send } from "@/components/dashboard/send";
import { BrandButton, FormError, PageHeader, PageLoading, QuietButton, Section } from "@/components/dashboard/ui";
import { DEFAULT_CALCULATOR_CONFIG, type CalculatorConfig } from "@/lib/calculator-config";

type Unit = "clp" | "percent";
interface Rate {
  path: string;
  label: string;
  unit: Unit;
  hint: string;
}

const SECTIONS: { title: string; description: string; rates: Rate[] }[] = [
  {
    title: "Video",
    description: "Los porcentajes se calculan sobre el precio base.",
    rates: [
      { path: "video.basePlano", label: "Precio base por plano", unit: "clp", hint: "Se multiplica por la cantidad de planos." },
      { path: "video.lipSync", label: "Lip-sync", unit: "percent", hint: "Una vez, si el video lo lleva." },
      { path: "video.training", label: "Entrenamiento", unit: "percent", hint: "Una vez, si hay que entrenar un modelo." },
      { path: "video.complejo", label: "Plano complejo", unit: "percent", hint: "Por cada plano complejo." },
      { path: "video.adaptacion", label: "Adaptación", unit: "percent", hint: "Por cada adaptación de formato." },
      { path: "video.reduccion", label: "Reducción", unit: "percent", hint: "Por cada versión más corta." },
    ],
  },
  {
    title: "Foto",
    description: "Se multiplica por la cantidad de imágenes.",
    rates: [
      { path: "foto.baseImagen", label: "Precio base por imagen", unit: "clp", hint: "Generar una imagen." },
      { path: "foto.upscale", label: "Escalado", unit: "clp", hint: "Por imagen, si se entrega en más resolución." },
      { path: "foto.training", label: "Entrenamiento", unit: "percent", hint: "Sobre el precio base." },
      { path: "foto.capas", label: "Entrega en capas", unit: "percent", hint: "Sobre el subtotal de la foto." },
    ],
  },
  {
    title: "Retoque manual",
    description: "Precio por imagen retocada, según la dificultad.",
    rates: [
      { path: "foto.retouch.b", label: "Básico", unit: "clp", hint: "" },
      { path: "foto.retouch.m", label: "Medio", unit: "clp", hint: "" },
      { path: "foto.retouch.c", label: "Complejo", unit: "clp", hint: "" },
    ],
  },
  {
    title: "Tech fee",
    description: "Se agrega al final del presupuesto. Se puede quitar en cada uno.",
    rates: [{ path: "tech_fee", label: "Porcentaje", unit: "percent", hint: "" }],
  },
];
const RATES = SECTIONS.flatMap((s) => s.rates);

type Values = Record<string, number | null>;
// En pantalla los porcentajes van enteros (20); en la base, como fracción (0,2).
const round = (n: number) => Number(n.toFixed(6));
const toValues = (config: CalculatorConfig): Values =>
  Object.fromEntries(
    RATES.map(({ path, unit }) => {
      const value = path.split(".").reduce<unknown>((o, key) => (o as Record<string, unknown>)[key], config) as number;
      return [path, unit === "percent" ? round(value * 100) : value];
    }),
  );
function toConfig(values: Values): CalculatorConfig {
  const config = structuredClone(DEFAULT_CALCULATOR_CONFIG);
  for (const { path, unit } of RATES) {
    const keys = path.split(".");
    const last = keys.pop()!;
    const target = keys.reduce<unknown>((o, key) => (o as Record<string, unknown>)[key], config) as Record<string, number>;
    target[last] = unit === "percent" ? round((values[path] ?? 0) / 100) : (values[path] ?? 0);
  }
  return config;
}
const same = (a: Values, b: Values) => RATES.every(({ path }) => a[path] === b[path]);
const FACTORY = toValues(DEFAULT_CALCULATOR_CONFIG);

export default function CalculatorRatesPage() {
  const [saved, setSaved] = useState<Values | null | undefined>(undefined);
  const [values, setValues] = useState<Values>({});
  // Al reemplazar todos los valores, los campos se arman de nuevo.
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    load<CalculatorConfig>("/api/calculadora/config").then((config) => {
      setSaved(config && toValues(config));
      if (config) setValues(toValues(config));
    });
  }, []);

  if (saved === undefined) return <PageLoading />;
  if (saved === null) return <p className="text-muted-foreground">No se pudieron cargar las tarifas. Recarga la página.</p>;

  const changed = !same(values, saved);
  const invalid = RATES.some(({ path }) => values[path] === null);
  const replace = (next: Values) => {
    setValues(next);
    setVersion((v) => v + 1);
    setDone(false);
    setError(null);
  };
  const save = async () => {
    setSaving(true);
    const failed = await send("/api/calculadora/config", "PUT", toConfig(values));
    setSaving(false);
    setError(failed);
    setDone(!failed);
    if (!failed) setSaved(values);
  };

  return (
    <div className="space-y-10">
      <PageHeader title="Calculadora IA" description="Tarifas con las que se arman los presupuestos nuevos">
        <QuietButton asChild><Link href="/calculadora">Ver presupuestos</Link></QuietButton>
      </PageHeader>
      <form
        className="max-w-4xl space-y-10"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {SECTIONS.map((section) => (
          <Section key={section.title} title={section.title} description={section.description}>
            <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {section.rates.map((r) => (
                <NumberField
                  key={`${r.path}-${version}`}
                  label={r.label}
                  hint={r.hint}
                  unit={r.unit}
                  value={values[r.path]}
                  onChange={(value) => {
                    setValues((v) => ({ ...v, [r.path]: value }));
                    setDone(false);
                  }}
                />
              ))}
            </div>
          </Section>
        ))}
        <div className="sticky bottom-0 z-10 space-y-3 border-t bg-background py-4">
          <FormError>{error}</FormError>
          <div className="flex flex-wrap items-center gap-2">
            <BrandButton type="submit" disabled={!changed || invalid || saving}>
              {saving && <Loader2 className="animate-spin" aria-hidden />} Guardar
            </BrandButton>
            {changed && <QuietButton type="button" disabled={saving} onClick={() => replace(saved)}>Descartar cambios</QuietButton>}
            {!same(values, FACTORY) && <QuietButton type="button" disabled={saving} onClick={() => replace(FACTORY)}>Usar valores de fábrica</QuietButton>}
            <p role="status" className="px-2 text-sm text-muted-foreground">
              {invalid ? "Falta completar un valor." : done && !changed ? "Tarifas guardadas." : changed ? "Hay cambios sin guardar." : ""}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
