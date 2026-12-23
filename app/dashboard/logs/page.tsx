"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { count } from "@/components/dashboard/activity";
import { load } from "@/components/dashboard/send";
import { PageHeader, PageLoading, QuietButton, SearchField, StatusTag, fieldClass } from "@/components/dashboard/ui";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { DockerContainer } from "@/lib/docker";

const REFRESH_MS = 5000;
const LINES = [100, 300, 1000, 3000];

// Docker antepone la hora en UTC a cada línea; se muestra en la de quien mira.
const readable = (line: string) =>
  line.replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\.?\d*Z /, (_, time: string) => {
    const d = new Date(`${time}Z`);
    return `${d.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("es-CL", { hour12: false })}  `;
  });

export default function LogsPage() {
  const [docker, setDocker] = useState<{ available: boolean; containers: DockerContainer[] } | null | undefined>(undefined);
  const [container, setContainer] = useState("");
  const [lines, setLines] = useState(300);
  const [live, setLive] = useState(false);
  const [version, setVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ key: string; container: string; logs: string | null } | null>(null);
  const box = useRef<HTMLPreElement>(null);
  // Se sigue el final solo si la persona ya estaba ahí: si subió a leer, no se la mueve.
  const atEnd = useRef(true);

  useEffect(() => {
    load<{ available: boolean; containers: DockerContainer[] }>("/api/dashboard/logs").then((data) => {
      setDocker(data);
      setContainer(data?.containers.find((c) => c.running)?.id ?? "");
    });
  }, []);

  const key = `${container}#${lines}#${version}`;
  useEffect(() => {
    if (!container) return;
    let cancelled = false;
    load<{ logs: string }>(`/api/dashboard/logs?container=${container}&tail=${lines}`).then((data) => {
      if (!cancelled) setResult({ key: `${container}#${lines}#${version}`, container, logs: data?.logs ?? null });
    });
    return () => {
      cancelled = true;
    };
  }, [container, lines, version]);

  const updating = !!container && result?.key !== key;
  useEffect(() => {
    // La espera parte cuando llegó la respuesta anterior.
    if (!live || updating) return;
    const timer = setTimeout(() => setVersion((v) => v + 1), REFRESH_MS);
    return () => clearTimeout(timer);
  }, [live, updating, key]);

  const current = result?.container === container ? result : null;
  const all = useMemo(() => (current?.logs ?? "").split("\n").filter(Boolean).map(readable), [current]);
  const query = search.trim().toLowerCase();
  const visible = useMemo(() => (query ? all.filter((l) => l.toLowerCase().includes(query)) : all), [all, query]);

  useEffect(() => {
    const toEnd = () => {
      if (box.current && atEnd.current) box.current.scrollTop = box.current.scrollHeight;
    };
    toEnd();
    // La primera vez, la letra de ancho fijo carga después y cambia el alto.
    let cancelled = false;
    void document.fonts.ready.then(() => !cancelled && toEnd());
    return () => {
      cancelled = true;
    };
  }, [visible]);

  if (docker === undefined) return <PageLoading />;

  const header = <PageHeader title="Registros" description="Lo que escribe cada contenedor: sirve para investigar un error" />;
  if (!docker?.available) {
    return (
      <div className="space-y-6">
        {header}
        <p className="max-w-2xl text-muted-foreground">
          {docker === null
            ? "No se pudieron leer los contenedores. Recarga la página."
            : "En este servidor los registros se ven en Coolify: abre el proyecto, elige el servicio (web, worker o redis) y entra a Logs."}
        </p>
      </div>
    );
  }

  const selected = docker.containers.find((c) => c.id === container);
  return (
    <div className="space-y-6">
      {header}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Contenedor"
            value={container}
            onChange={(e) => {
              atEnd.current = true;
              setContainer(e.target.value);
            }}
            className={cn(fieldClass, "sm:w-72")}
          >
            <option value="">Elige un contenedor</option>
            {[true, false].map((running) => {
              const group = docker.containers.filter((c) => c.running === running);
              return group.length > 0 && (
                <optgroup key={String(running)} label={running ? "Funcionando" : "Detenidos"}>
                  {group.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              );
            })}
          </select>
          <select aria-label="Cantidad de líneas" value={lines} onChange={(e) => setLines(Number(e.target.value))} className={cn(fieldClass, "w-40")}>
            {LINES.map((n) => <option key={n} value={n}>{count(n)} líneas</option>)}
          </select>
          <SearchField value={search} onChange={setSearch} label="Buscar en estas líneas" />
          <QuietButton onClick={() => setVersion((v) => v + 1)} disabled={!container || updating}>
            {updating ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} Actualizar
          </QuietButton>
          <label className="flex h-11 cursor-pointer items-center gap-2.5 px-1 text-sm">
            <Switch checked={live} onCheckedChange={setLive} /> En vivo
          </label>
        </div>
        {selected && <StatusTag tone={selected.running ? "ok" : "neutral"}>{selected.running ? "Funcionando" : "Detenido"} <span className="text-muted-foreground">{selected.status}</span></StatusTag>}
      </div>

      {container && (
        <pre
          ref={box}
          tabIndex={0}
          aria-label={`Registros de ${selected?.name ?? "contenedor"}`}
          onScroll={(e) => {
            const el = e.currentTarget;
            atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          className="h-[60dvh] overflow-auto rounded-2xl bg-card p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {!current ? "Cargando…" : current.logs === null ? "No se pudieron leer los registros." : visible.length ? visible.join("\n") : query ? "Ninguna línea coincide." : "Este contenedor no ha escrito nada."}
        </pre>
      )}
    </div>
  );
}
