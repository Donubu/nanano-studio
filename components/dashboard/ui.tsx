"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Loader2, MoreHorizontal, Search } from "lucide-react";
import { ClientLogo } from "@/components/studio/client-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

// Piezas compartidas de Administración: mismas formas y colores que el estudio.

export const fieldClass =
  "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
export const dialogClass = "max-h-[90dvh] overflow-y-auto rounded-2xl bg-popover";

export function PageHeader({ title, description, children }: { title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <h1 className="font-display text-[32px] leading-tight">{title}</h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Acción principal: una por pantalla, en amarillo. */
export function BrandButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button className={cn("h-11 rounded-xl bg-brand px-4 font-semibold text-brand-foreground hover:bg-brand/90", className)} {...props} />;
}

export function QuietButton({ className, ...props }: ComponentProps<typeof Button>) {
  return <Button variant="secondary" className={cn("h-11 rounded-xl px-4 font-semibold", className)} {...props} />;
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="flex h-11 w-full items-center gap-2 rounded-xl bg-card px-3.5 text-muted-foreground focus-within:ring-2 focus-within:ring-ring/50 sm:w-72">
      <Search className="h-4 w-4 shrink-0" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
        className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}

export function FilterTabs<T extends string>({ value, onChange, options, label }: {
  value: T;
  onChange: (value: T) => void;
  options: { id: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={cn(
            "h-11 cursor-pointer rounded-xl px-3.5 text-sm font-semibold transition-colors",
            value === o.id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-2 font-normal tabular-nums text-muted-foreground">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

const TONES = {
  ok: "bg-emerald-500",
  warn: "bg-amber-500",
  bad: "bg-red-500",
  neutral: "bg-muted-foreground",
};

/** Estado: un punto de color y el texto; el color nunca va solo. */
export function StatusTag({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className={cn("h-2 w-2 shrink-0 rounded-full", TONES[tone])} aria-hidden />
      {children}
    </span>
  );
}

export function ClientMark({ name, logo, className }: { name: string; logo: string | null; className?: string }) {
  return (
    <span className={cn("relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-accent text-xs font-bold text-muted-foreground", className)}>
      <span aria-hidden>{name.charAt(0).toUpperCase()}</span>
      <ClientLogo src={logo} className="absolute inset-0 h-full w-full" />
    </span>
  );
}

export function SortHead<K extends string>({ id, sort, onSort, align, children }: {
  id: K;
  sort: { key: K; dir: "asc" | "desc" };
  onSort: (key: K) => void;
  align?: "right";
  children: ReactNode;
}) {
  const active = sort.key === id;
  const Arrow = sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={align === "right" ? "text-right" : undefined}>
      <button type="button" onClick={() => onSort(id)} className={cn("inline-flex h-11 cursor-pointer items-center gap-1 hover:text-foreground", active && "text-foreground")}>
        {children}
        {active && <Arrow className="h-3 w-3" aria-hidden />}
      </button>
    </TableHead>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="py-12 text-center text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}

/** Menú ⋯ al final de cada fila. */
export function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className="h-10 w-10 cursor-pointer rounded-xl text-muted-foreground">
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 rounded-2xl p-2 [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-xl">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="block text-[13px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function SwitchRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-2">
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-[13px] text-muted-foreground">{hint}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm">
      {children}
    </p>
  );
}

export function PageLoading() {
  return (
    <div role="status" aria-label="Cargando" className="flex h-64 items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="-mt-2 inline-flex h-10 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
      <ArrowLeft className="h-4 w-4" aria-hidden /> {children}
    </Link>
  );
}

export function Section({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="max-w-2xl">
          <h2 className="font-display text-[22px]">{title}</h2>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Fila de una lista: contenido a la izquierda, acciones a la derecha. */
export function ListRow({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <li className="flex min-h-[60px] items-center gap-4 border-b py-2">
      <div className="min-w-0 flex-1">{children}</div>
      {actions}
    </li>
  );
}

export function Person({ name, email, image, note }: { name: string | null; email: string; image: string | null; note?: string | null }) {
  const label = name || email;
  return (
    <div className="flex items-center gap-3">
      <Avatar className="h-9 w-9">
        <AvatarImage src={image || undefined} alt="" />
        <AvatarFallback className="bg-accent text-xs font-bold">{label.charAt(0).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <div className="truncate font-semibold">{label}</div>
        <div className="truncate text-[13px] text-muted-foreground">{[name && email, note].filter(Boolean).join(", ")}</div>
      </div>
    </div>
  );
}

/** Elegir a alguien de la lista y agregarlo. */
export function AddPerson({ people, onAdd, action = "Agregar", children }: {
  people: { id: number; name: string | null; email: string }[];
  onAdd: (userId: number) => Promise<boolean>;
  action?: string;
  children?: ReactNode;
}) {
  const [userId, setUserId] = useState("");
  const [busy, setBusy] = useState(false);
  if (people.length === 0) return null;
  return (
    <form
      className="mt-4 flex flex-col gap-2 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        if (await onAdd(Number(userId))) setUserId("");
        setBusy(false);
      }}
    >
      <select required aria-label="Persona" value={userId} onChange={(e) => setUserId(e.target.value)} className={cn(fieldClass, "sm:max-w-xs")}>
        <option value="">Elige una persona</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>{p.name || p.email}</option>
        ))}
      </select>
      {children}
      <QuietButton type="submit" disabled={!userId || busy}>
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        {action}
      </QuietButton>
    </form>
  );
}

export interface ConfirmRequest {
  title: string;
  description: ReactNode;
  action: string;
  /** Devuelve null si salió bien o el error para mostrar. */
  run: () => Promise<string | null>;
}

/** Pide confirmar algo que borra; el error queda en la misma ventana. */
export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest | null; onClose: () => void }) {
  // Se conserva el último pedido para que el texto no desaparezca mientras se cierra.
  const [shown, setShown] = useState<ConfirmRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (request && request !== shown) {
    setShown(request);
    setError(null);
  }
  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle>{shown?.title}</DialogTitle>
          <DialogDescription>{shown?.description}</DialogDescription>
        </DialogHeader>
        <FormError>{error}</FormError>
        <DialogFooter>
          <QuietButton onClick={onClose} disabled={busy}>Cancelar</QuietButton>
          <Button
            variant="destructive"
            disabled={busy}
            className="h-11 rounded-xl px-4 font-semibold"
            onClick={async () => {
              if (!request) return;
              setBusy(true);
              const failed = await request.run();
              setBusy(false);
              if (failed) setError(failed);
              else onClose();
            }}
          >
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {shown?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
