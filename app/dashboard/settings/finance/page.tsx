"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { count, usd } from "@/components/dashboard/activity";
import { NumberField } from "@/components/dashboard/number-field";
import { load, send } from "@/components/dashboard/send";
import { BrandButton, FormError, PageHeader, PageLoading, QuietButton } from "@/components/dashboard/ui";
import { formatDateLocal } from "@/lib/utils";

interface Finance {
  available_balance_usd: number | null;
  usd_clp_rate: number | null;
  updated_at: string | null;
  updated_by: string | null;
}

export default function FinanceSettingsPage() {
  const [saved, setSaved] = useState<Finance | null | undefined>(undefined);
  const [balance, setBalance] = useState<number | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    load<Finance>("/api/settings/finance").then((data) => {
      setSaved(data);
      setBalance(data?.available_balance_usd ?? null);
      setRate(data?.usd_clp_rate ?? null);
    });
  }, []);

  if (saved === undefined) return <PageLoading />;
  if (saved === null) return <p className="text-muted-foreground">No se pudieron cargar los ajustes. Recarga la página.</p>;

  const changed = balance !== saved.available_balance_usd || rate !== saved.usd_clp_rate;
  const save = async () => {
    setSaving(true);
    const failed = await send("/api/settings/finance", "PUT", { available_balance_usd: balance, usd_clp_rate: rate });
    const fresh = failed ? null : await load<Finance>("/api/settings/finance");
    setSaving(false);
    setError(failed);
    setDone(!failed);
    if (fresh) setSaved(fresh);
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Ajustes financieros" description="Los usa Semanal por cliente para mostrar cuánto queda y pasar los montos a pesos">
        <QuietButton asChild><Link href="/dashboard/analytics/weekly">Ver Semanal por cliente</Link></QuietButton>
      </PageHeader>
      <form
        className="max-w-md space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <NumberField
          label="Saldo cargado"
          unit="usd"
          value={balance}
          onChange={(v) => { setBalance(v); setDone(false); }}
          hint={
            <>
              Todo lo cargado desde el comienzo, no lo que queda: el reporte le resta lo gastado.
              {balance !== null && rate ? ` Son $${count(Math.round(balance * rate))} pesos.` : ""}
            </>
          }
        />
        <NumberField label="Pesos por dólar" unit="rate" value={rate} onChange={(v) => { setRate(v); setDone(false); }} hint="No se actualiza solo. En el reporte se puede probar otro valor sin cambiar este." />
        <FormError>{error}</FormError>
        <div className="flex flex-wrap items-center gap-4">
          <BrandButton type="submit" disabled={!changed || balance === null || !rate || saving}>
            {saving && <Loader2 className="animate-spin" aria-hidden />} Guardar
          </BrandButton>
          <p role="status" className="text-sm text-muted-foreground">
            {done && !changed
              ? `Guardado: ${usd(balance)}.`
              : saved.updated_at && `Último cambio: ${formatDateLocal(saved.updated_at)}${saved.updated_by ? `, ${saved.updated_by}` : ""}`}
          </p>
        </div>
      </form>
    </div>
  );
}
