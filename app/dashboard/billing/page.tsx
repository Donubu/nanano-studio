"use client";

import { useEffect, useMemo, useState } from "react";
import { CloudDownload, Loader2 } from "lucide-react";
import { Figure, TimeChart, usd } from "@/components/dashboard/activity";
import { PeriodPicker, periodQuery, type PeriodValue } from "@/components/dashboard/period";
import { load, send } from "@/components/dashboard/send";
import { BrandButton, EmptyRow, FilterTabs, FormError, PageHeader, PageLoading } from "@/components/dashboard/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal, formatDateTimeLocal } from "@/lib/utils";
import type { GoogleCosts } from "@/lib/gcp-billing";

interface Costs extends GoogleCosts {
  configured: boolean;
}

// Los créditos y descuentos de Google llegan como costos negativos.
const money = (n: number) => (n < 0 ? `−${usd(-n)}` : n > 0 && n < 0.01 ? "< US$0,01" : usd(n));

export default function GoogleCostsPage() {
  const [period, setPeriod] = useState<PeriodValue>({ id: "30", from: "", to: "" });
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; costs: Costs | null } | null>(null);
  const [group, setGroup] = useState<"services" | "products">("services");
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = periodQuery(period);
    return params && new URLSearchParams(params).toString();
  }, [period]);

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    load<Costs>(`/api/admin/gcp-costs/summary?${query}`).then((costs) => {
      if (!cancelled) setResult((old) => ({ key: `${query}#${version}`, costs: costs ?? old?.costs ?? null }));
    });
    return () => {
      cancelled = true;
    };
  }, [query, version]);

  const sync = async () => {
    setSyncing(true);
    setError(await send("/api/admin/gcp-costs/sync", "POST"));
    setSyncing(false);
    setVersion((v) => v + 1);
  };

  const costs = result?.costs;
  const updating = !!query && result?.key !== `${query}#${version}`;
  const rows = costs ? (group === "services" ? costs.services.map((s) => ({ ...s, service: null })) : costs.products) : [];
  const status = costs && [
    costs.until ? `Costos cargados hasta el ${formatDateLocal(costs.until)}` : "Todavía no hay costos cargados",
    costs.lastSync && (costs.lastSync.ok ? `se trajeron el ${formatDateTimeLocal(costs.lastSync.at)}` : `el último intento, el ${formatDateTimeLocal(costs.lastSync.at)}, falló`),
  ].filter(Boolean).join("; ");

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <PageHeader title="Costos de Google" description="Lo que cobra Google Cloud: IA, servidores y almacenamiento">
          {costs?.configured && (
            <BrandButton onClick={sync} disabled={syncing}>
              {syncing ? <Loader2 className="animate-spin" aria-hidden /> : <CloudDownload aria-hidden />}
              {syncing ? "Trayendo costos…" : "Traer costos de Google"}
            </BrandButton>
          )}
        </PageHeader>
        <PeriodPicker value={period} onChange={setPeriod} />
        <FormError>{error}</FormError>
      </div>

      {!result && <PageLoading />}
      {result && !costs && <p className="text-muted-foreground">No se pudieron cargar los costos. Recarga la página.</p>}
      {costs && !costs.configured && (
        <div className="max-w-2xl space-y-3">
          <h2 className="font-display text-[22px]">Falta conectar la facturación</h2>
          <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
            <li>En BigQuery, crea un dataset llamado <code className="text-foreground">billing_export</code>.</li>
            <li>En la consola de Google, entra a Facturación y luego a Exportación de facturación.</li>
            <li>Activa la exportación del costo de uso estándar hacia ese dataset.</li>
            <li>Define GCP_BILLING_ACCOUNT_ID, GCP_BILLING_DATASET y GCP_BILLING_PROJECT en Coolify.</li>
            <li>Los primeros datos demoran entre 24 y 48 horas.</li>
          </ol>
        </div>
      )}
      {costs && (costs.configured || costs.until) && (
        <div aria-busy={updating} className={cn("space-y-12 transition-opacity", updating && "opacity-50")}>
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
              <Figure label="En el período" value={money(costs.total)} />
              <Figure label="Este mes" value={money(costs.thisMonth)} />
              <Figure label="Mes anterior" value={money(costs.lastMonth)} />
            </dl>
            <p className="text-sm text-muted-foreground">{status}. Se actualizan solos cada mañana, y Google demora cerca de un día en informar.</p>
          </div>

          <TimeChart
            title="Costo en el período"
            days={costs.days.map((d) => ({ date: d.date, value: d.cost }))}
            range={costs.range}
            format={money}
            empty="No hay costos cargados en este período."
          />

          <section>
            <div className="mb-3">
              <FilterTabs label="Agrupar por" value={group} onChange={setGroup} options={[{ id: "services", label: "Servicios" }, { id: "products", label: "Productos" }]} />
            </div>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{group === "services" ? "Servicio" : "Producto"}</TableHead>
                  <TableHead className="text-right">Costo</TableHead>
                  <TableHead className="text-right">Del total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && <EmptyRow colSpan={3}>No hay costos cargados en este período.</EmptyRow>}
                {rows.map((r) => (
                  <TableRow key={`${r.service}-${r.name}`} className="hover:bg-transparent">
                    <TableCell className="w-full max-w-0">
                      <div className="truncate font-semibold" title={r.name}>{r.name}</div>
                      {r.service && <div className="text-[13px] text-muted-foreground">{r.service}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.cost)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {costs.total > 0 ? `${((r.cost / costs.total) * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%` : ""}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {group === "products" && rows.length === 30 && <p className="mt-3 text-sm text-muted-foreground">Los 30 productos de mayor costo.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
