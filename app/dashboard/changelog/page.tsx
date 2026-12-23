"use client";

import { useEffect, useState } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { ChangelogModal, type Changelog } from "@/components/chat/changelog-modal";
import { count } from "@/components/dashboard/activity";
import { ChangelogForm } from "@/components/dashboard/changelog-form";
import { load, send } from "@/components/dashboard/send";
import { BrandButton, ConfirmDialog, EmptyRow, PageHeader, PageLoading, RowMenu, type ConfirmRequest } from "@/components/dashboard/ui";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateLocal } from "@/lib/utils";

interface Entry extends Changelog {
  published_at: string;
  seen_count: number;
}
interface Data {
  changelogs: Entry[];
  people: number;
}

export default function ChangelogPage() {
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<{ item: Entry | null } | null>(null);
  const [preview, setPreview] = useState<Entry | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let cancelled = false;
    load<Data>("/api/changelog").then((fresh) => !cancelled && setData((old) => fresh ?? old ?? null));
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (data === undefined) return <PageLoading />;
  if (data === null) return <p className="text-muted-foreground">No se pudieron cargar las novedades. Recarga la página.</p>;

  const remove = (item: Entry) =>
    setConfirm({
      title: "Eliminar novedad",
      description: `Se borra “${item.title}” (versión ${item.version}) y deja de aparecerles a quienes no la han visto. No se puede deshacer.`,
      action: "Eliminar",
      run: async () => {
        const failed = await send(`/api/changelog/${item.id}`, "DELETE");
        if (!failed) reload();
        return failed;
      },
    });

  return (
    <div className="space-y-6">
      <PageHeader title="Novedades" description="Avisos que cada persona ve una vez al entrar">
        <BrandButton onClick={() => setForm({ item: null })}><Plus aria-hidden /> Publicar novedad</BrandButton>
      </PageHeader>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Novedad</TableHead>
            <TableHead>Publicada</TableHead>
            <TableHead className="text-right">La vieron</TableHead>
            <TableHead className="w-14"><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.changelogs.length === 0 && <EmptyRow colSpan={4}>Todavía no hay novedades.</EmptyRow>}
          {data.changelogs.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <button type="button" onClick={() => setPreview(item)} className="block max-w-[180px] cursor-pointer truncate text-left font-semibold hover:underline sm:max-w-[420px]">{item.title}</button>
                <div className="text-[13px] text-muted-foreground">Versión {item.version}</div>
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDateLocal(item.published_at)}</TableCell>
              <TableCell className="text-right tabular-nums">{count(item.seen_count)} de {count(data.people)}</TableCell>
              <TableCell className="text-right">
                <RowMenu label={`Acciones de ${item.title}`}>
                  <DropdownMenuItem onSelect={() => setPreview(item)}><Eye aria-hidden /> Ver como aparece</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setForm({ item })}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => remove(item)}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                </RowMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {preview && <ChangelogModal changelog={preview} preview onClose={() => setPreview(null)} />}
      {form && <ChangelogForm item={form.item} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
