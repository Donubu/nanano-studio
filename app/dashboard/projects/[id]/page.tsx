"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Loader2, Pencil, Trash2, X } from "lucide-react";
import { DAYS, DailyCost, Figure, Ranking, TOP, Totals, compact, count, pieces, usd, type Period } from "@/components/dashboard/activity";
import { ProjectCalendar } from "@/components/dashboard/project-calendar";
import { ProjectFormDialog, ProjectStatus } from "@/components/dashboard/project-form";
import { load, send } from "@/components/dashboard/send";
import {
  AddPerson,
  BackLink,
  ClientMark,
  ConfirmDialog,
  FilterTabs,
  FormError,
  ListRow,
  PageHeader,
  PageLoading,
  Person,
  QuietButton,
  RowMenu,
  Section,
  fieldClass,
  type ConfirmRequest,
} from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn, formatDateLocal } from "@/lib/utils";

interface Project {
  id: number;
  title: string;
  description: string | null;
  client_id: number | null;
  client_name: string | null;
  client_logo: string | null;
  status: string;
  hidden: boolean;
  created_at: string;
}

interface Stats {
  totalConversations: number;
  totalImages: number;
  totalVideos: number;
  totalMusic: number;
  totalTokensInput: number;
  totalTokensOutput: number;
  totalEstimatedCost: number;
}

type Tab = "resumen" | "calendario" | "equipo" | "etiquetas";
const TABS: { id: Tab; label: string }[] = [
  { id: "resumen", label: "Resumen" },
  { id: "calendario", label: "Calendario" },
  { id: "equipo", label: "Equipo" },
  { id: "etiquetas", label: "Etiquetas" },
];

export default function ProjectDetailPage() {
  const projectId = Number(useParams().id);
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("resumen");
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const fetchProject = useCallback(async () => {
    const data = await load<Project>(`/api/projects/${projectId}`);
    if (data) setProject(data);
    setFailed(!data);
  }, [projectId]);

  useEffect(() => {
    void (async () => fetchProject())();
  }, [fetchProject]);

  if (!project) {
    if (!failed) return <PageLoading />;
    return (
      <div className="space-y-4">
        <BackLink href="/dashboard/projects">Proyectos</BackLink>
        <p className="text-muted-foreground">No se encontró este proyecto o no se pudo cargar.</p>
      </div>
    );
  }

  const askDelete = () =>
    setConfirm({
      title: `¿Eliminar ${project.title}?`,
      description: "Se borran sus etiquetas y las referencias subidas, y no se pueden recuperar. Las conversaciones se conservan, pero quedan sin proyecto.",
      action: "Eliminar proyecto",
      run: async () => {
        const error = await send(`/api/projects/${projectId}`, "DELETE");
        if (!error) router.push("/dashboard/projects");
        return error;
      },
    });

  return (
    <div className="space-y-8">
      <div>
        <BackLink href="/dashboard/projects">Proyectos</BackLink>
        <PageHeader title={project.title} description={project.description}>
          <QuietButton onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Editar
          </QuietButton>
          <RowMenu label="Más acciones">
            <DropdownMenuItem variant="destructive" onClick={askDelete}><Trash2 aria-hidden /> Eliminar proyecto</DropdownMenuItem>
          </RowMenu>
        </PageHeader>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          {project.client_id && project.client_name && (
            <Link href={`/dashboard/clients/${project.client_id}`} className="flex items-center gap-2.5 font-semibold hover:underline">
              <ClientMark name={project.client_name} logo={project.client_logo} /> {project.client_name}
            </Link>
          )}
          <ProjectStatus status={project.status} />
          {!!project.hidden && (
            <span className="flex items-center gap-2"><EyeOff className="h-4 w-4 text-muted-foreground" aria-hidden /> Oculto</span>
          )}
          <span className="text-muted-foreground">Creado el {formatDateLocal(project.created_at)}</span>
        </div>
      </div>

      <FilterTabs label="Secciones del proyecto" value={tab} onChange={setTab} options={TABS} />

      {tab === "resumen" && <Overview projectId={projectId} />}
      {tab === "calendario" && <ProjectCalendar projectId={projectId} />}
      {tab === "equipo" && <Team projectId={projectId} onConfirm={setConfirm} />}
      {tab === "etiquetas" && <Tags projectId={projectId} onConfirm={setConfirm} />}

      <ProjectFormDialog open={editing} onOpenChange={setEditing} project={project} onSaved={fetchProject} />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

function Overview({ projectId }: { projectId: number }) {
  const [data, setData] = useState<{ stats: Stats | null; period: Period | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      load<Stats>(`/api/projects/${projectId}/stats`),
      load<Period>(`/api/dashboard/analytics?period=${DAYS}&project_id=${projectId}`),
    ]).then(([stats, period]) => !cancelled && setData({ stats, period }));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (!data) return <PageLoading />;
  const { stats, period } = data;
  if (!stats && !period) return <p className="text-muted-foreground">No se pudo cargar el resumen. Recarga la página.</p>;

  return (
    <div className="space-y-12">
      {stats && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
          <Figure label="Costo estimado total" value={usd(stats.totalEstimatedCost)} />
          <Figure label="Imágenes" value={count(stats.totalImages)} />
          <Figure label="Videos" value={count(stats.totalVideos)} />
          <Figure label="Conversaciones" value={count(stats.totalConversations)} />
        </dl>
      )}
      {period && <DailyCost title={`Gasto por día, últimos ${DAYS} días`} days={period.dailyStats} />}
      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-2">
        {period && (
          <Ranking
            title={`Quién generó en los últimos ${DAYS} días`}
            rows={period.userBreakdown.slice(0, TOP).map((u) => ({ key: String(u.userId), name: u.userName, pieces: pieces(u), cost: u.estimatedCost }))}
          />
        )}
        {stats && (
          <Section title="Otros totales">
            <Totals
              rows={[
                ["Música", count(stats.totalMusic)],
                ["Tokens de entrada", compact(stats.totalTokensInput)],
                ["Tokens de salida", compact(stats.totalTokensOutput)],
              ]}
            />
          </Section>
        )}
      </div>
    </div>
  );
}

interface Member {
  id: number;
  user_id: number;
  user_email: string;
  user_name: string | null;
  user_image: string | null;
}

function Team({ projectId, onConfirm }: { projectId: number; onConfirm: (request: ConfirmRequest) => void }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [users, setUsers] = useState<{ id: number; name: string | null; email: string; deleted_at: string | null }[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const list = await load<Member[]>(`/api/projects/${projectId}/users`);
    setMembers(list ?? []);
    if (!list) setError("No se pudo cargar el equipo. Recarga la página.");
  }, [projectId]);

  useEffect(() => {
    void (async () => {
      await refresh();
      setUsers((await load<typeof users>("/api/users")) ?? []);
    })();
  }, [refresh]);

  if (!members) return <PageLoading />;
  return (
    <Section title="Equipo" description="Todos pueden entrar al proyecto. Quienes están en el equipo pueden además vincular y descargar los canvas que hicieron otras personas.">
      <FormError>{error}</FormError>
      {members.length === 0 && !error && <p className="py-4 text-muted-foreground">Todavía no hay nadie en el equipo.</p>}
      <ul>
        {members.map((m) => (
          <ListRow
            key={m.id}
            actions={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Quitar a ${m.user_name || m.user_email}`}
                className="h-10 w-10 cursor-pointer rounded-xl text-muted-foreground"
                onClick={() =>
                  onConfirm({
                    title: `¿Quitar a ${m.user_name || m.user_email} del equipo?`,
                    description: "Podrá seguir entrando al proyecto. Puedes volver a agregarlo cuando quieras.",
                    action: "Quitar del equipo",
                    run: async () => {
                      const failed = await send(`/api/projects/${projectId}/users?user_id=${m.user_id}`, "DELETE");
                      if (!failed) await refresh();
                      return failed;
                    },
                  })
                }
              >
                <X aria-hidden />
              </Button>
            }
          >
            <Person name={m.user_name} email={m.user_email} image={m.user_image} />
          </ListRow>
        ))}
      </ul>
      <AddPerson
        people={users.filter((u) => !u.deleted_at && !members.some((m) => m.user_id === u.id))}
        onAdd={async (userId) => {
          const failed = await send(`/api/projects/${projectId}/users`, "POST", { user_id: userId });
          setError(failed);
          if (!failed) await refresh();
          return !failed;
        }}
      />
    </Section>
  );
}

interface ProjectTag {
  id: number;
  name: string;
  color: string;
  usage_count: number;
}

const TAG_COLORS = [
  { value: "#6366f1", label: "Índigo" },
  { value: "#ec4899", label: "Rosado" },
  { value: "#f59e0b", label: "Ámbar" },
  { value: "#10b981", label: "Verde" },
  { value: "#3b82f6", label: "Azul" },
  { value: "#8b5cf6", label: "Violeta" },
  { value: "#ef4444", label: "Rojo" },
  { value: "#06b6d4", label: "Celeste" },
];

function Tags({ projectId, onConfirm }: { projectId: number; onConfirm: (request: ConfirmRequest) => void }) {
  const [tags, setTags] = useState<ProjectTag[] | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/projects/${projectId}/tags`;

  const refresh = useCallback(async () => {
    const list = await load<ProjectTag[]>(url);
    setTags(list ?? []);
    if (!list) setError("No se pudieron cargar las etiquetas. Recarga la página.");
  }, [url]);

  useEffect(() => {
    void (async () => refresh())();
  }, [refresh]);

  const save = async (method: "POST" | "PUT", body: object) => {
    const failed = await send(url, method, body);
    setError(failed);
    if (!failed) await refresh();
    return !failed;
  };

  if (!tags) return <PageLoading />;
  return (
    <Section title="Etiquetas" description="Sirven para ordenar los resultados del proyecto.">
      <FormError>{error}</FormError>
      <TagForm action="Crear etiqueta" onSave={(tag) => save("POST", tag)} />
      {tags.length === 0 && !error && <p className="py-6 text-muted-foreground">Todavía no hay etiquetas.</p>}
      <ul className="mt-4">
        {tags.map((tag) =>
          editing === tag.id ? (
            <li key={tag.id} className="border-b py-3">
              <TagForm
                initial={tag}
                action="Guardar"
                onCancel={() => setEditing(null)}
                onSave={async (next) => {
                  const ok = await save("PUT", { tag_id: tag.id, ...next });
                  if (ok) setEditing(null);
                  return ok;
                }}
              />
            </li>
          ) : (
            <ListRow
              key={tag.id}
              actions={
                <RowMenu label={`Acciones de ${tag.name}`}>
                  <DropdownMenuItem onClick={() => setEditing(tag.id)}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() =>
                      onConfirm({
                        title: `¿Eliminar la etiqueta ${tag.name}?`,
                        description: "Se quitará de todos los resultados que la tienen.",
                        action: "Eliminar etiqueta",
                        run: async () => {
                          const failed = await send(`${url}?tag_id=${tag.id}`, "DELETE");
                          if (!failed) await refresh();
                          return failed;
                        },
                      })
                    }
                  >
                    <Trash2 aria-hidden /> Eliminar
                  </DropdownMenuItem>
                </RowMenu>
              }
            >
              <div className="flex items-center gap-3">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} aria-hidden />
                <span className="truncate font-semibold">{tag.name}</span>
                <span className="text-[13px] text-muted-foreground">
                  {count(tag.usage_count)} {Number(tag.usage_count) === 1 ? "resultado" : "resultados"}
                </span>
              </div>
            </ListRow>
          ),
        )}
      </ul>
    </Section>
  );
}

function TagForm({ initial, action, onSave, onCancel }: {
  initial?: { name: string; color: string };
  action: string;
  onSave: (tag: { name: string; color: string }) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [color, setColor] = useState(initial?.color ?? TAG_COLORS[0].value);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        const ok = await onSave({ name: name.trim(), color });
        setBusy(false);
        if (ok && !initial) setName("");
      }}
    >
      <input
        aria-label="Nombre de la etiqueta"
        placeholder="Nombre de la etiqueta"
        value={name}
        onChange={(e) => setName(e.target.value.toUpperCase())}
        className={cn(fieldClass, "sm:w-64")}
      />
      <div role="group" aria-label="Color" className="flex">
        {TAG_COLORS.map((c) => (
          <button key={c.value} type="button" aria-label={c.label} aria-pressed={color === c.value} onClick={() => setColor(c.value)} className="flex h-11 w-9 cursor-pointer items-center justify-center">
            <span className={cn("h-6 w-6 rounded-full", color === c.value && "ring-2 ring-foreground ring-offset-2 ring-offset-background")} style={{ backgroundColor: c.value }} />
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <QuietButton type="submit" disabled={!name.trim() || busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          {action}
        </QuietButton>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel} className="h-11 rounded-xl px-4 font-semibold">Cancelar</Button>}
      </div>
    </form>
  );
}
