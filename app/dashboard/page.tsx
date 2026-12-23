"use client";

import { useEffect, useState } from "react";
import { DAYS, DailyCost, Figure, Ranking, TOP, Totals, compact, count, pieces, usd, type Period } from "@/components/dashboard/activity";
import { load } from "@/components/dashboard/send";
import { PageHeader, PageLoading } from "@/components/dashboard/ui";

interface DashboardStats {
  totalUsers: number;
  totalProjects: number;
  totalConversations: number;
  totalImages: number;
  totalVideos: number;
  totalMusic: number;
  totalAudio: number;
  totalAudioHd: number;
  totalTokensInput: number;
  totalTokensOutput: number;
  totalEstimatedCost: number;
  topazImageCredits: number;
  topazVideoCredits: number;
  totalModels: number;
  activeModels: number;
  totalBudgets: number;
  draftBudgets: number;
  acceptedBudgets: number;
}

export default function DashboardPage() {
  const [data, setData] = useState<{ stats: DashboardStats | null; period: Period | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([load<DashboardStats>("/api/dashboard/stats"), load<Period>(`/api/dashboard/analytics?period=${DAYS}`)]).then(
      ([stats, period]) => !cancelled && setData({ stats, period }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return <PageLoading />;
  const { stats, period } = data;

  return (
    <div className="space-y-12">
      <PageHeader title="Resumen" description={`Los últimos ${DAYS} días en Puerto Studio`} />

      {period ? (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            <Figure label="Costo estimado" value={usd(period.summary.estimatedCost)} />
            <Figure label="Imágenes" value={count(period.summary.imageCount)} />
            <Figure label="Videos" value={count(period.summary.videoCount)} />
            <Figure label="Conversaciones con actividad" value={count(period.summary.conversationCount)} />
          </dl>
          <DailyCost days={period.dailyStats} />
          <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
            <Ranking
              title="Proyectos con más gasto"
              rows={period.projectBreakdown.slice(0, TOP).map((p) => ({
                key: String(p.projectId ?? "sin-proyecto"),
                name: p.projectName,
                detail: p.clientName ?? undefined,
                href: p.projectId ? `/dashboard/projects/${p.projectId}` : undefined,
                pieces: pieces(p),
                cost: p.estimatedCost,
              }))}
              more={{ href: "/dashboard/projects", label: "Ver todos los proyectos" }}
            />
            <Ranking
              title="Personas con más gasto"
              rows={period.userBreakdown.slice(0, TOP).map((u) => ({ key: String(u.userId), name: u.userName, pieces: pieces(u), cost: u.estimatedCost }))}
              more={{ href: "/dashboard/analytics", label: "Ver estadísticas" }}
            />
          </div>
        </>
      ) : (
        <p className="text-muted-foreground">No se pudo cargar la actividad reciente. Recarga la página.</p>
      )}

      {stats ? (
        <section>
          <h2 className="font-display mb-4 text-[22px]">Desde el comienzo</h2>
          <div className="grid gap-x-12 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
            <Totals
              rows={[
                ["Costo estimado", usd(stats.totalEstimatedCost)],
                ["Usuarios", count(stats.totalUsers)],
                ["Proyectos", count(stats.totalProjects)],
                ["Conversaciones", count(stats.totalConversations)],
                ["Modelos activos", `${count(stats.activeModels)} de ${count(stats.totalModels)}`],
              ]}
            />
            <Totals
              rows={[
                ["Imágenes", count(stats.totalImages)],
                ["Videos", count(stats.totalVideos)],
                ["Música", count(stats.totalMusic)],
                ["Audio", count(stats.totalAudio)],
                ["Audio Chirp 3 HD", count(stats.totalAudioHd)],
              ]}
            />
            <Totals
              rows={[
                ["Tokens de entrada", compact(stats.totalTokensInput)],
                ["Tokens de salida", compact(stats.totalTokensOutput)],
                ["Créditos Topaz en imágenes", count(stats.topazImageCredits)],
                ["Créditos Topaz en videos", count(stats.topazVideoCredits)],
                ["Cotizaciones", `${count(stats.totalBudgets)} (${count(stats.acceptedBudgets)} aprobadas, ${count(stats.draftBudgets)} en borrador)`],
              ]}
            />
          </div>
        </section>
      ) : (
        <p className="text-muted-foreground">No se pudieron cargar los totales. Recarga la página.</p>
      )}
    </div>
  );
}
