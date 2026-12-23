"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { count, usd } from "@/components/dashboard/activity";
import ClientBrandGuideSection from "@/components/dashboard/client-brand-guide-section";
import ClientBrandKitsSection from "@/components/dashboard/client-brand-kits-section";
import ClientCreditsSection from "@/components/dashboard/client-credits-section";
import { ClientFormDialog, deleteClientRequest, type EditableClient } from "@/components/dashboard/client-form";
import ClientProductionSection from "@/components/dashboard/client-production-section";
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
  type ConfirmRequest,
} from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PRODUCTION_ENABLED } from "@/lib/production/feature-flag";
import { formatDateLocal } from "@/lib/utils";

interface Client extends EditableClient {
  created_at: string;
}

type Tab = "proyectos" | "cuotas" | "marca" | "calculadora" | "produccion";
const TABS: { id: Tab; label: string }[] = [
  { id: "proyectos", label: "Proyectos" },
  { id: "cuotas", label: "Cuotas" },
  { id: "marca", label: "Marca" },
  { id: "calculadora", label: "Calculadora" },
  ...(PRODUCTION_ENABLED ? [{ id: "produccion" as const, label: "Producción" }] : []),
];

export default function ClientDetailPage() {
  const clientId = Number(useParams().id);
  const router = useRouter();
  const [client, setClient] = useState<Client | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("proyectos");
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const fetchClient = useCallback(async () => {
    const data = await load<Client>(`/api/clients/${clientId}`);
    if (data) setClient(data);
    setFailed(!data);
  }, [clientId]);

  useEffect(() => {
    void (async () => fetchClient())();
  }, [fetchClient]);

  if (!client) {
    if (!failed) return <PageLoading />;
    return (
      <div className="space-y-4">
        <BackLink href="/dashboard/clients">Clientes</BackLink>
        <p className="text-muted-foreground">No se encontró este cliente o no se pudo cargar.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <BackLink href="/dashboard/clients">Clientes</BackLink>
        <div className="flex items-start gap-4">
          <ClientMark name={client.name} logo={client.logo} className="h-14 w-14 rounded-xl text-xl" />
          <div className="min-w-0 flex-1">
            <PageHeader
              title={client.name}
              description={
                <span className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  <span>Cliente desde el {formatDateLocal(client.created_at)}</span>
                  {!!client.is_internal && <span>Interno</span>}
                  {!!client.hidden && <span className="flex items-center gap-2"><EyeOff className="h-4 w-4" aria-hidden /> Oculto</span>}
                </span>
              }
            >
              <QuietButton onClick={() => setEditing(true)}>
                <Pencil aria-hidden /> Editar
              </QuietButton>
              <RowMenu label="Más acciones">
                <DropdownMenuItem variant="destructive" onClick={() => setConfirm(deleteClientRequest(client, () => router.push("/dashboard/clients")))}>
                  <Trash2 aria-hidden /> Eliminar cliente
                </DropdownMenuItem>
              </RowMenu>
            </PageHeader>
          </div>
        </div>
      </div>

      <FilterTabs label="Secciones del cliente" value={tab} onChange={setTab} options={TABS} />

      {tab === "proyectos" && <Projects clientId={clientId} />}
      {tab === "cuotas" && <ClientCreditsSection clientId={clientId} onConfirm={setConfirm} />}
      {tab === "marca" && (
        <div className="space-y-14">
          <ClientBrandKitsSection clientId={clientId} />
          {/* Se vuelve a cargar si cambia el slug desde "Editar" */}
          <ClientBrandGuideSection key={client.slug ?? ""} clientId={clientId} onEditClient={() => setEditing(true)} />
        </div>
      )}
      {tab === "calculadora" && <Quoters clientId={clientId} onConfirm={setConfirm} />}
      {tab === "produccion" && <ClientProductionSection clientId={clientId} />}

      <ClientFormDialog open={editing} onOpenChange={setEditing} client={client} onSaved={fetchClient} />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

interface ClientProject {
  id: number;
  title: string;
  status: string;
  conversation_count: number;
  estimated_cost: number | string;
  last_message_at: string | null;
}

function Projects({ clientId }: { clientId: number }) {
  const [projects, setProjects] = useState<ClientProject[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    const list = await load<ClientProject[]>(`/api/projects?client_id=${clientId}`);
    setProjects(list ?? []);
    setFailed(!list);
  }, [clientId]);

  useEffect(() => {
    void (async () => refresh())();
  }, [refresh]);

  if (!projects) return <PageLoading />;
  return (
    <Section
      title="Proyectos"
      actions={
        <QuietButton onClick={() => setCreating(true)}>
          <Plus aria-hidden /> Crear proyecto
        </QuietButton>
      }
    >
      {projects.length === 0 && (
        <p className="py-4 text-muted-foreground">{failed ? "No se pudieron cargar los proyectos. Recarga la página." : "Este cliente todavía no tiene proyectos."}</p>
      )}
      <ul>
        {projects.map((p) => (
          <ListRow key={p.id} actions={<span className="shrink-0 font-semibold tabular-nums">{usd(p.estimated_cost)}</span>}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href={`/dashboard/projects/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
              <ProjectStatus status={p.status} />
            </div>
            <div className="text-[13px] text-muted-foreground">
              {count(p.conversation_count)} {Number(p.conversation_count) === 1 ? "conversación" : "conversaciones"}
              {p.last_message_at && `, última actividad el ${formatDateLocal(p.last_message_at)}`}
            </div>
          </ListRow>
        ))}
      </ul>
      <ProjectFormDialog open={creating} onOpenChange={setCreating} project={null} clientId={clientId} onSaved={refresh} />
    </Section>
  );
}

interface Quoter {
  id: number;
  name: string | null;
  email: string;
  image: string | null;
}

/** client_users solo decide quién cotiza para el cliente; no da ni quita acceso a proyectos. */
function Quoters({ clientId, onConfirm }: { clientId: number; onConfirm: (request: ConfirmRequest) => void }) {
  const [assigned, setAssigned] = useState<Quoter[] | null>(null);
  const [users, setUsers] = useState<(Quoter & { deleted_at: string | null; role: string })[]>([]);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/clients/${clientId}/users`;

  const refresh = useCallback(async () => {
    const list = await load<Quoter[]>(url);
    setAssigned(list ?? []);
    if (!list) setError("No se pudo cargar la lista. Recarga la página.");
  }, [url]);

  useEffect(() => {
    void (async () => {
      await refresh();
      setUsers((await load<typeof users>("/api/users")) ?? []);
    })();
  }, [refresh]);

  if (!assigned) return <PageLoading />;
  return (
    <Section
      title="Quién puede cotizarle"
      description="Estas personas ven las cotizaciones de este cliente en la Calculadora IA y pueden crear otras. También necesitan el permiso Calculadora IA en Usuarios. Los administradores cotizan a todos los clientes."
    >
      <FormError>{error}</FormError>
      {assigned.length === 0 && !error && <p className="py-4 text-muted-foreground">Solo los administradores pueden cotizarle por ahora.</p>}
      <ul>
        {assigned.map((user) => (
          <ListRow
            key={user.id}
            actions={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Quitar a ${user.name || user.email}`}
                className="h-10 w-10 cursor-pointer rounded-xl text-muted-foreground"
                onClick={() =>
                  onConfirm({
                    title: `¿Quitar a ${user.name || user.email}?`,
                    description: "Dejará de ver las cotizaciones de este cliente. Puedes volver a agregarlo cuando quieras.",
                    action: "Quitar",
                    run: async () => {
                      const failed = await send(url, "DELETE", { userId: user.id });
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
            <Person name={user.name} email={user.email} image={user.image} />
          </ListRow>
        ))}
      </ul>
      <AddPerson
        people={users.filter((u) => !u.deleted_at && u.role !== "admin" && !assigned.some((a) => a.id === u.id))}
        onAdd={async (userId) => {
          const failed = await send(url, "POST", { userIds: [userId] });
          setError(failed);
          if (!failed) await refresh();
          return !failed;
        }}
      />
    </Section>
  );
}
