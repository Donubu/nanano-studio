"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { ClientFormDialog, deleteClientRequest } from "@/components/dashboard/client-form";
import { BrandButton, ClientMark, ConfirmDialog, EmptyRow, PageHeader, PageLoading, RowMenu, SearchField, type ConfirmRequest } from "@/components/dashboard/ui";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

interface Client {
  id: number;
  name: string;
  slug: string | null;
  logo: string | null;
  hidden: boolean;
  is_internal: boolean;
  default_project_id: number | null;
  monthly_image_limit: number | null;
  monthly_video_limit: number | null;
  created_at: string;
  project_count: number;
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const quota = (limit: number | null) => (limit === null ? "Sin límite" : limit === 0 ? "Bloqueado" : `${limit.toLocaleString("es-CL")} al mes`);

export default function ClientsPage() {
  const router = useRouter();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [query, setQuery] = useState("");

  const fetchClients = useCallback(async () => {
    try {
      const res = await fetch("/api/clients");
      if (res.ok) {
        const data = await res.json();
        setClients(data);
      }
    } catch (err) {
      console.error("Error fetching clients:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const openCreateDialog = () => {
    setEditingClient(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (client: Client) => {
    setEditingClient(client);
    setIsDialogOpen(true);
  };

  if (loading) return <PageLoading />;

  const rows = clients.filter((c) => plain(`${c.name} ${c.slug ?? ""}`).includes(plain(query.trim())));

  return (
    <div className="space-y-6">
      <PageHeader title="Clientes" description="Marcas, cuotas y kits de cada cliente">
        <SearchField value={query} onChange={setQuery} label="Buscar cliente" />
        <BrandButton onClick={openCreateDialog}>
          <Plus aria-hidden /> Crear cliente
        </BrandButton>
      </PageHeader>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Cliente</TableHead>
            <TableHead className="text-right">Proyectos</TableHead>
            <TableHead>Cuota de imágenes</TableHead>
            <TableHead>Cuota de videos</TableHead>
            <TableHead>Creado</TableHead>
            <TableHead className="w-14"><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={6}>{clients.length === 0 ? "Todavía no hay clientes." : "Ningún cliente coincide."}</EmptyRow>}
          {rows.map((client) => (
            <TableRow key={client.id} onClick={() => router.push(`/dashboard/clients/${client.id}`)} className="cursor-pointer">
              <TableCell>
                <div className="flex items-center gap-3">
                  <ClientMark name={client.name} logo={client.logo} className="h-10 w-10" />
                  <Link href={`/dashboard/clients/${client.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">
                    {client.name}
                  </Link>
                  {!!client.is_internal && <span className="text-[13px] text-muted-foreground">Interno</span>}
                  {!!client.hidden && <EyeOff className="h-3.5 w-3.5 text-muted-foreground" aria-label="Oculto" />}
                </div>
              </TableCell>
              <TableCell className="text-right tabular-nums">{client.project_count}</TableCell>
              {[client.monthly_image_limit, client.monthly_video_limit].map((limit, i) => (
                <TableCell key={i} className={cn("tabular-nums", limit === null && "text-muted-foreground", limit === 0 && "font-semibold text-destructive")}>
                  {quota(limit)}
                </TableCell>
              ))}
              <TableCell className="text-muted-foreground">{formatDateLocal(client.created_at)}</TableCell>
              <TableCell onClick={(e) => e.stopPropagation()} className="cursor-default text-right">
                <RowMenu label={`Acciones de ${client.name}`}>
                  <DropdownMenuItem onClick={() => openEditDialog(client)}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => setConfirm(deleteClientRequest(client, fetchClients))}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                </RowMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <ClientFormDialog open={isDialogOpen} onOpenChange={setIsDialogOpen} client={editingClient} onSaved={fetchClients} />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
