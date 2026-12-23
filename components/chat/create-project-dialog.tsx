"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Plus, Loader2 } from "lucide-react";

interface Client {
  id: number;
  name: string;
}

interface CreateProjectDialogProps {
  onProjectCreated: (projectId: number) => void;
  // Cliente preseleccionado (p. ej. el cliente activo en el chat).
  defaultClientId?: number | null;
  // Modo controlado: el padre decide cuándo abrir (p. ej. desde una opción
  // del selector de proyectos). Con `open` definido no se renderiza trigger.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Apariencia del trigger en modo no controlado.
  variant?: "icon" | "button";
}

export function CreateProjectDialog({
  onProjectCreated,
  defaultClientId,
  open: controlledOpen,
  onOpenChange,
  variant = "icon",
}: CreateProjectDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = (v: boolean) => {
    if (!isControlled) setUncontrolledOpen(v);
    onOpenChange?.(v);
  };
  const [clients, setClients] = useState<Client[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    title: "",
    description: "",
    client_id: "",
  });

  useEffect(() => {
    if (!open) return;
    // Cliente por defecto: el activo en el contexto desde donde se abrió.
    if (defaultClientId) {
      setForm((f) => (f.client_id ? f : { ...f, client_id: String(defaultClientId) }));
    }
    fetch("/api/clients").then(r => r.json()).then(setClients).catch(() => {});
  }, [open]);

  const handleSubmit = async () => {
    if (!form.title.trim()) {
      setError("El título es requerido");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim() || null,
          client_id: form.client_id ? Number(form.client_id) : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Error al crear proyecto");
        return;
      }

      const project = await res.json();

      setOpen(false);
      setForm({ title: "", description: "", client_id: "" });
      onProjectCreated(project.id as number);
    } catch {
      setError("Error al crear proyecto");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setError(""); }}>
      {!isControlled && (
        <DialogTrigger asChild>
          {variant === "button" ? (
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" />
              Crear proyecto
            </Button>
          ) : (
            <button
              className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              title="Crear proyecto"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Nuevo Proyecto</DialogTitle>
          <DialogDescription>
            Parte con todos los modelos disponibles.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <label className="text-sm font-medium mb-1.5 block">Título *</label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Nombre del proyecto"
              autoFocus
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Descripción</label>
            <Input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Descripción opcional"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Cliente</label>
            <select
              className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
              value={form.client_id}
              onChange={(e) => setForm({ ...form, client_id: e.target.value })}
            >
              <option value="">Sin cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          {error && (
            <p className="text-sm text-red-500">{error}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Crear
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
