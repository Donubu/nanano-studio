"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="mt-2 flex items-center gap-2 rounded-md border border-border bg-muted/50 py-1 pl-3 pr-1">
      <code className="min-w-0 flex-1 break-all text-xs">{value}</code>
      <Button type="button" size="icon-sm" variant="ghost" onClick={copy} aria-label={copied ? "Copiado" : "Copiar"}>
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

interface Connection {
  id: number;
  name: string;
  created: string;
  lastUsed: string | null;
}

export function ConnectionsList({ initial }: { initial: Connection[] }) {
  const [connections, setConnections] = useState(initial);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: number) => {
    setBusy(id);
    setError(null);
    const res = await fetch(`/api/oauth/connections?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok || res?.status === 404) setConnections((list) => list.filter((c) => c.id !== id));
    else setError("No se pudo quitar la conexión. Intenta de nuevo.");
    setBusy(null);
  };

  if (connections.length === 0) return <p className="text-sm text-muted-foreground">Todavía no has conectado ninguna aplicación.</p>;
  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {connections.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{c.name}</p>
              <p className="text-xs text-muted-foreground">
                Conectada el {c.created}
                {c.lastUsed ? ` · último uso ${c.lastUsed}` : ""}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" disabled={busy === c.id} onClick={() => remove(c.id)}>
              {busy === c.id ? "Quitando…" : "Quitar"}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
    </>
  );
}
