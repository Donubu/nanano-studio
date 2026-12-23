"use client";

import { useEffect, useState } from "react";
import { Figure, count } from "@/components/dashboard/activity";
import { load } from "@/components/dashboard/send";
import { EmptyRow, FilterTabs, PageHeader, PageLoading, Section, StatusTag, dialogClass } from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { QueueJob, WorkersStatus } from "@/app/api/dashboard/workers/route";

const REFRESH_MS = 5000;
const TYPES: Record<string, string> = { text: "Texto", image: "Imagen", full: "Estudio", canvas: "Canvas" };

function duration(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
const when = (time: number | null) =>
  time ? new Date(time).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

function What({ job }: { job: QueueJob }) {
  return (
    <>
      <div className="max-w-[220px] truncate font-semibold">{job.model}</div>
      <div className="text-[13px] text-muted-foreground">{TYPES[job.type] ?? job.type}</div>
    </>
  );
}
function Who({ job }: { job: QueueJob }) {
  return (
    <>
      <div className="max-w-[220px] truncate">{job.user ?? "Sin registrar"}</div>
      {job.project && <div className="max-w-[220px] truncate text-[13px] text-muted-foreground">{job.project}</div>}
    </>
  );
}

function health(s: WorkersStatus): { tone: "ok" | "warn" | "bad"; text: string } {
  if (s.redis === "off") return { tone: "warn", text: "Redis no está configurado: no hay cola de trabajos." };
  if (s.redis === "down") return { tone: "bad", text: "Redis no responde. Los textos y las imágenes no se pueden generar hasta que vuelva." };
  // Un worker ocupado en ambas colas no espera trabajo, y por eso no se cuenta.
  if (!s.workers && s.active.length) return { tone: "ok", text: "Todos los workers están ocupados." };
  if (!s.workers) return { tone: "bad", text: "No hay workers conectados. Los textos y las imágenes van a quedar en espera." };
  return s.waiting ? { tone: "warn", text: "Hay trabajos esperando su turno." } : { tone: "ok", text: "Funcionando con normalidad." };
}

export default function WorkersPage() {
  const [status, setStatus] = useState<WorkersStatus | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [stale, setStale] = useState(false);
  const [filter, setFilter] = useState<"all" | "failed">("all");
  const [shown, setShown] = useState<QueueJob | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    // Cada consulta espera a la anterior; con la pestaña oculta no se consulta.
    const refresh = async () => {
      if (!document.hidden) {
        const data = await load<WorkersStatus>("/api/dashboard/workers");
        if (cancelled) return;
        setStatus((old) => data ?? old ?? null);
        setStale(!data);
      }
      timer = setTimeout(refresh, REFRESH_MS);
    };
    void refresh();
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, []);

  if (status === undefined) return <PageLoading />;
  if (status === null) return <p className="text-muted-foreground">No se pudo leer el estado de los workers. Recarga la página.</p>;

  const { tone, text } = health(status);
  const failed = status.finished.filter((j) => j.error);
  const finished = filter === "failed" ? failed : status.finished;

  return (
    <div className="space-y-10">
      <PageHeader title="Workers" description="Procesos que generan los textos y las imágenes. El video, la voz y la música no pasan por acá." />

      <div className="space-y-6">
        <div role="status"><StatusTag tone={stale ? "warn" : tone}>{stale ? "No se pudo actualizar. Se muestra lo último que se leyó." : text}</StatusTag></div>
        {status.redis === "ok" && (
          <dl className="grid grid-cols-3 gap-x-6 gap-y-8">
            <Figure label="Workers libres" value={count(status.workers)} />
            <Figure label="Generando ahora" value={count(status.active.length)} />
            <Figure label="En espera" value={count(status.waiting)} />
          </dl>
        )}
      </div>

      {status.active.length > 0 && (
        <Section title="Generando ahora">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Modelo</TableHead>
                <TableHead className="text-right">Lleva</TableHead>
                <TableHead>Persona</TableHead>
                <TableHead>Worker</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {status.active.map((job) => (
                <TableRow key={job.key} className="hover:bg-transparent">
                  <TableCell><What job={job} /></TableCell>
                  <TableCell className="text-right tabular-nums">{job.startedAt ? duration(now - job.startedAt) : ""}</TableCell>
                  <TableCell><Who job={job} /></TableCell>
                  <TableCell className="text-muted-foreground">{job.worker}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      {status.redis === "ok" && (
        <Section
          title="Últimos trabajos"
          description="Redis guarda los 20 últimos de cada tipo. El historial completo está en Generaciones."
          actions={
            <FilterTabs label="Resultado" value={filter} onChange={setFilter} options={[{ id: "all", label: "Todos", count: status.finished.length }, { id: "failed", label: "Fallidos", count: failed.length }]} />
          }
        >
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Modelo</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead className="text-right">Demoró</TableHead>
                <TableHead>Persona</TableHead>
                <TableHead>Worker</TableHead>
                <TableHead>Terminó</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {finished.length === 0 && <EmptyRow colSpan={6}>{filter === "failed" ? "Ningún trabajo reciente falló." : "Todavía no hay trabajos."}</EmptyRow>}
              {finished.map((job) => (
                <TableRow key={job.key} className="hover:bg-transparent">
                  <TableCell><What job={job} /></TableCell>
                  <TableCell>
                    {job.error ? (
                      <Button variant="ghost" onClick={() => setShown(job)} className="-ml-3 h-11 cursor-pointer rounded-xl px-3 font-normal">
                        <StatusTag tone="bad"><span className="underline decoration-muted-foreground/50 underline-offset-4">Ver error</span></StatusTag>
                      </Button>
                    ) : (
                      <StatusTag tone="ok">Listo</StatusTag>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{job.startedAt && job.finishedAt ? duration(job.finishedAt - job.startedAt) : ""}</TableCell>
                  <TableCell><Who job={job} /></TableCell>
                  <TableCell className="text-muted-foreground"><div className="max-w-[160px] truncate">{job.worker}</div></TableCell>
                  <TableCell className="text-muted-foreground">{when(job.finishedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      <Dialog open={!!shown} onOpenChange={(open) => !open && setShown(null)}>
        <DialogContent className={`${dialogClass} sm:max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>Error al generar</DialogTitle>
            <DialogDescription>{shown && [shown.model, shown.user, when(shown.finishedAt)].filter(Boolean).join(", ")}</DialogDescription>
          </DialogHeader>
          <pre className="max-h-[50dvh] overflow-auto rounded-xl bg-background p-4 font-mono text-xs whitespace-pre-wrap break-words">{shown?.error}</pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
