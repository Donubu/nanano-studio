"use client";

import { useEffect, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2, Loader2, Image, AudioLines, Video, DollarSign, Sparkles, Clapperboard, Mic, Archive, Music, Star } from "lucide-react";

interface Model {
  id: number;
  model_id: string;
  display_name: string;
  description: string | null;
  is_active: boolean;
  is_obsolete: boolean;
  replaced_by_model_id: number | null;
  supports_images: boolean;
  supports_audio: boolean;
  supports_video: boolean;
  supports_image_generation: boolean;
  supports_video_generation: boolean;
  supports_audio_generation: boolean;
  supports_music_generation: boolean;
  supports_reference_images: boolean;
  max_tokens: number;
  cost_input_per_million: number;
  cost_output_per_million: number;
  cost_image_1k: number;
  cost_image_2k: number;
  cost_image_4k: number;
  cost_video_per_second: number;
  cost_audio_per_minute: number;
  generation_type: string;
  is_default: boolean;
  created_at: string;
}

export default function ModelsPage() {
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<Model | null>(null);
  const [deletingModel, setDeletingModel] = useState<Model | null>(null);
  const [formData, setFormData] = useState({
    model_id: "",
    display_name: "",
    description: "",
    is_active: true,
    supports_images: false,
    supports_audio: false,
    supports_video: false,
    supports_image_generation: false,
    supports_video_generation: false,
    supports_audio_generation: false,
    supports_music_generation: false,
    supports_reference_images: false,
    max_tokens: 8192,
    cost_input_per_million: 0,
    cost_output_per_million: 0,
    cost_image_1k: 0,
    cost_image_2k: 0,
    cost_image_4k: 0,
    cost_video_per_second: 0,
    cost_audio_per_minute: 0,
  });
  const [isObsoleteDialogOpen, setIsObsoleteDialogOpen] = useState(false);
  const [obsoletingModel, setObsoletingModel] = useState<Model | null>(null);
  const [replacementModelId, setReplacementModelId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch("/api/models?active=false");
      if (res.ok) {
        const data = await res.json();
        setModels(data);
      }
    } catch (err) {
      console.error("Error fetching models:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModels();
  }, [fetchModels]);

  const openCreateDialog = () => {
    setEditingModel(null);
    setFormData({
      model_id: "",
      display_name: "",
      description: "",
      is_active: true,
      supports_images: false,
      supports_audio: false,
      supports_video: false,
      supports_image_generation: false,
      supports_video_generation: false,
      supports_audio_generation: false,
    supports_music_generation: false,
      supports_reference_images: false,
      max_tokens: 8192,
      cost_input_per_million: 0,
      cost_output_per_million: 0,
      cost_image_1k: 0,
      cost_image_2k: 0,
      cost_image_4k: 0,
      cost_video_per_second: 0,
      cost_audio_per_minute: 0,
    });
    setError("");
    setIsDialogOpen(true);
  };

  const openEditDialog = (model: Model) => {
    setEditingModel(model);
    setFormData({
      model_id: model.model_id,
      display_name: model.display_name,
      description: model.description || "",
      is_active: model.is_active,
      supports_images: !!model.supports_images,
      supports_audio: !!model.supports_audio,
      supports_video: !!model.supports_video,
      supports_image_generation: !!model.supports_image_generation,
      supports_video_generation: !!model.supports_video_generation,
      supports_audio_generation: !!model.supports_audio_generation,
      supports_music_generation: !!model.supports_music_generation,
      supports_reference_images: !!model.supports_reference_images,
      max_tokens: model.max_tokens,
      cost_input_per_million: Number(model.cost_input_per_million) || 0,
      cost_output_per_million: Number(model.cost_output_per_million) || 0,
      cost_image_1k: Number(model.cost_image_1k) || 0,
      cost_image_2k: Number(model.cost_image_2k) || 0,
      cost_image_4k: Number(model.cost_image_4k) || 0,
      cost_video_per_second: Number(model.cost_video_per_second) || 0,
      cost_audio_per_minute: Number(model.cost_audio_per_minute) || 0,
    });
    setError("");
    setIsDialogOpen(true);
  };

  const openDeleteDialog = (model: Model) => {
    setDeletingModel(model);
    setIsDeleteDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const url = editingModel
        ? `/api/models/${editingModel.id}`
        : "/api/models";
      const method = editingModel ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Error al guardar");
        return;
      }

      setIsDialogOpen(false);
      fetchModels();
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingModel) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/models/${deletingModel.id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setIsDeleteDialogOpen(false);
        fetchModels();
      } else {
        const data = await res.json();
        alert(data.error || "Error al eliminar");
      }
    } catch (err) {
      console.error("Error:", err);
      alert("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const openObsoleteDialog = (model: Model) => {
    setObsoletingModel(model);
    setReplacementModelId(null);
    setError("");
    setIsObsoleteDialogOpen(true);
  };

  const handleMarkObsolete = async () => {
    if (!obsoletingModel) return;
    setSaving(true);
    setError("");

    try {
      const res = await fetch(`/api/models/${obsoletingModel.id}/obsolete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          replacement_model_id: replacementModelId,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Error al marcar como obsoleto");
        return;
      }

      setIsObsoleteDialogOpen(false);
      fetchModels();
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (model: Model) => {
    try {
      const res = await fetch(`/api/models/${model.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !model.is_active }),
      });
      if (!res.ok) alert((await res.json()).error || "Error al cambiar el estado");
      fetchModels();
    } catch (err) {
      console.error("Error:", err);
    }
  };

  const makeDefault = async (model: Model) => {
    const res = await fetch(`/api/models/${model.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_default: true }),
    });
    if (!res.ok) alert((await res.json()).error || "Error al cambiar el predeterminado");
    fetchModels();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-[32px] leading-tight">Modelos</h1>
          <p className="text-muted-foreground">
            Todo modelo activo queda disponible en todos los proyectos. Los de OpenRouter, solo para los usuarios que tú habilites.
          </p>
        </div>
        <Button onClick={openCreateDialog} className="gap-2">
          <Plus className="h-4 w-4" />
          Nuevo Modelo
        </Button>
      </div>

      <div className="bg-card rounded-xl border border-border/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="border-border/50 hover:bg-transparent">
              <TableHead className="text-muted-foreground">Nombre</TableHead>
              <TableHead className="text-muted-foreground">Model ID</TableHead>
              <TableHead className="text-muted-foreground">Capacidades</TableHead>
              <TableHead className="text-muted-foreground">Max Tokens</TableHead>
              <TableHead className="text-muted-foreground text-center">Predeterminado</TableHead>
              <TableHead className="text-muted-foreground">Estado</TableHead>
              <TableHead className="w-[100px] text-muted-foreground">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                  No hay modelos registrados
                </TableCell>
              </TableRow>
            ) : (
              models.map((model) => (
                <TableRow key={model.id} className={`border-border/50 hover:bg-accent/50 ${model.is_obsolete ? "opacity-50" : ""}`}>
                  <TableCell>
                    <div>
                      <div className="font-medium flex items-center gap-2">
                        {model.display_name}
                        {!!model.is_obsolete && (
                          <Badge className="bg-orange-500/20 text-orange-400 text-[10px]">Obsoleto</Badge>
                        )}
                      </div>
                      {model.description && (
                        <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                          {model.description}
                        </div>
                      )}
                      {!!model.is_obsolete && model.replaced_by_model_id && (
                        <div className="text-xs text-orange-400/70">
                          Reemplazado por: {models.find(m => m.id === model.replaced_by_model_id)?.display_name || `ID ${model.replaced_by_model_id}`}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-sm text-muted-foreground">
                    {model.model_id}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1 flex-wrap">
                      {!!model.supports_images && (
                        <span title="Entrada de Imágenes" className="p-1 rounded bg-blue-500/20">
                          <Image className="h-3 w-3 text-blue-400" />
                        </span>
                      )}
                      {!!model.supports_audio && (
                        <span title="Audio" className="p-1 rounded bg-green-500/20">
                          <AudioLines className="h-3 w-3 text-green-400" />
                        </span>
                      )}
                      {!!model.supports_video && (
                        <span title="Entrada de Video" className="p-1 rounded bg-purple-500/20">
                          <Video className="h-3 w-3 text-purple-400" />
                        </span>
                      )}
                      {!!model.supports_image_generation && (
                        <span title="Genera Imágenes" className="p-1 rounded bg-amber-500/20">
                          <Sparkles className="h-3 w-3 text-amber-400" />
                        </span>
                      )}
                      {!!model.supports_video_generation && (
                        <span title="Genera Video" className="p-1 rounded bg-pink-500/20">
                          <Clapperboard className="h-3 w-3 text-pink-400" />
                        </span>
                      )}
                      {!!model.supports_audio_generation && (
                        <span title="Genera Audio (TTS)" className="p-1 rounded bg-violet-500/20">
                          <Mic className="h-3 w-3 text-violet-400" />
                        </span>
                      )}
                      {!!model.supports_music_generation && (
                        <span title="Genera Música" className="p-1 rounded bg-teal-500/20">
                          <Music className="h-3 w-3 text-teal-400" />
                        </span>
                      )}
                      {!model.supports_music_generation && !model.supports_images && !model.supports_audio && !model.supports_video && !model.supports_image_generation && !model.supports_video_generation && !model.supports_audio_generation && (
                        <span className="text-xs text-muted-foreground">Solo texto</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {model.max_tokens.toLocaleString()}
                  </TableCell>
                  <TableCell className="text-center">
                    {!!model.is_active && !model.is_obsolete && (
                      <button
                        onClick={() => !model.is_default && makeDefault(model)}
                        title={model.is_default ? "Predeterminado de su tipo" : "Hacer predeterminado"}
                        aria-pressed={!!model.is_default}
                        className="rounded p-1 hover:bg-accent"
                      >
                        <Star className={`h-4 w-4 ${model.is_default ? "fill-brand text-brand" : "text-muted-foreground/40"}`} />
                        <span className="sr-only">{model.is_default ? "Predeterminado" : "Hacer predeterminado"}</span>
                      </button>
                    )}
                  </TableCell>
                  <TableCell>
                    <button onClick={() => toggleActive(model)} disabled={!!model.is_obsolete}>
                      <Badge className={
                        model.is_obsolete
                          ? "bg-orange-500/20 text-orange-400"
                          : model.is_active
                            ? "bg-green-500/20 text-green-400"
                            : "bg-red-500/20 text-red-400"
                      }>
                        {model.is_obsolete ? "Obsoleto" : model.is_active ? "Activo" : "Inactivo"}
                      </Badge>
                    </button>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-accent"
                        onClick={() => openEditDialog(model)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      {!model.is_obsolete && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 hover:bg-orange-500/10"
                          onClick={() => openObsoleteDialog(model)}
                          title="Marcar como obsoleto"
                        >
                          <Archive className="h-4 w-4 text-orange-400" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-red-500/10"
                        onClick={() => openDeleteDialog(model)}
                      >
                        <Trash2 className="h-4 w-4 text-red-400" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Dialog para crear/editar */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="bg-card border-border/50">
          <DialogHeader>
            <DialogTitle>
              {editingModel ? "Editar Modelo" : "Nuevo Modelo"}
            </DialogTitle>
            <DialogDescription>
              {editingModel
                ? "Modifica los datos del modelo"
                : "Configura un nuevo modelo de IA"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit}>
            <div className="space-y-4 py-4">
              {error && (
                <div className="bg-red-500/10 text-red-400 p-3 rounded-lg text-sm border border-red-500/20">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Model ID *</label>
                  <Input
                    type="text"
                    placeholder="gemini-3.8-flash"
                    value={formData.model_id}
                    onChange={(e) =>
                      setFormData({ ...formData, model_id: e.target.value })
                    }
                    required
                    className="bg-muted border-border/50 font-mono text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Nombre *</label>
                  <Input
                    type="text"
                    placeholder="Nano Banana Pro"
                    value={formData.display_name}
                    onChange={(e) =>
                      setFormData({ ...formData, display_name: e.target.value })
                    }
                    required
                    className="bg-muted border-border/50"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Descripción</label>
                <textarea
                  placeholder="Descripción del modelo (opcional)"
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({ ...formData, description: e.target.value })
                  }
                  rows={2}
                  className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm resize-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Max Output Tokens</label>
                <Input
                  type="number"
                  min="1"
                  value={formData.max_tokens}
                  onChange={(e) =>
                    setFormData({ ...formData, max_tokens: parseInt(e.target.value) || 8192 })
                  }
                  className="bg-muted border-border/50"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Entrada (Input)</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_images}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_images: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Image className="h-4 w-4 text-blue-400" />
                    <span className="text-sm">Imágenes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_audio}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_audio: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <AudioLines className="h-4 w-4 text-green-400" />
                    <span className="text-sm">Audio</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_video}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_video: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Video className="h-4 w-4 text-purple-400" />
                    <span className="text-sm">Video</span>
                  </label>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Generación (Output)</label>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_image_generation}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_image_generation: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <span className="text-sm">Genera Imágenes</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_video_generation}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_video_generation: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Clapperboard className="h-4 w-4 text-pink-400" />
                    <span className="text-sm">Genera Video</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_audio_generation}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_audio_generation: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Mic className="h-4 w-4 text-violet-400" />
                    <span className="text-sm">Genera Audio (TTS)</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_music_generation}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_music_generation: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Music className="h-4 w-4 text-teal-400" />
                    <span className="text-sm">Genera Música</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.supports_reference_images}
                      onChange={(e) =>
                        setFormData({ ...formData, supports_reference_images: e.target.checked })
                      }
                      className="w-4 h-4 rounded accent-primary"
                    />
                    <Image className="h-4 w-4 text-cyan-400" />
                    <span className="text-sm">Ref Images (Video)</span>
                  </label>
                </div>
              </div>
              <div className="space-y-3 pt-2 border-t border-border/50">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <DollarSign className="h-4 w-4 text-green-400" />
                  Costos (USD)
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Input por Millón Tokens</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.cost_input_per_million}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_input_per_million: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Output por Millón Tokens</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.cost_output_per_million}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_output_per_million: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Imagen 1K</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.cost_image_1k}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_image_1k: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Imagen 2K</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.cost_image_2k}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_image_2k: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Imagen 4K</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.cost_image_4k}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_image_4k: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Video por Segundo</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.cost_video_per_second}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_video_per_second: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-muted-foreground">Audio por Minuto</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={formData.cost_audio_per_minute}
                      onChange={(e) =>
                        setFormData({ ...formData, cost_audio_per_minute: parseFloat(e.target.value) || 0 })
                      }
                      className="bg-muted border-border/50"
                    />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.is_active}
                  onChange={(e) =>
                    setFormData({ ...formData, is_active: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-primary"
                />
                <span className="text-sm">Modelo activo</span>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
                className="border-border/50"
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingModel ? "Guardar" : "Crear"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog para marcar como obsoleto */}
      <Dialog open={isObsoleteDialogOpen} onOpenChange={setIsObsoleteDialogOpen}>
        <DialogContent className="bg-card border-border/50">
          <DialogHeader>
            <DialogTitle>Marcar como Obsoleto</DialogTitle>
            <DialogDescription>
              Marcar <strong className="text-foreground">{obsoletingModel?.display_name}</strong> como obsoleto.
              {obsoletingModel && !!obsoletingModel.is_default && (
                <span className="block mt-2 text-orange-400">
                  Es el predeterminado de su tipo. Debes elegir un reemplazo del mismo tipo.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {error && (
              <div className="bg-red-500/10 text-red-400 p-3 rounded-lg text-sm border border-red-500/20">
                {error}
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Modelo de reemplazo {obsoletingModel && !!obsoletingModel.is_default ? "*" : "(opcional)"}
              </label>
              <select
                value={replacementModelId ?? ""}
                onChange={(e) => setReplacementModelId(e.target.value ? Number(e.target.value) : null)}
                className="w-full bg-muted border border-border/50 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Sin reemplazo</option>
                {models
                  .filter(m => m.id !== obsoletingModel?.id && !m.is_obsolete && m.is_active && m.generation_type === obsoletingModel?.generation_type)
                  .map(m => (
                    <option key={m.id} value={m.id}>{m.display_name}</option>
                  ))
                }
              </select>
              <p className="text-xs text-muted-foreground">
                Si el obsoleto es el predeterminado, el reemplazo toma su lugar.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsObsoleteDialogOpen(false)}
              className="border-border/50"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleMarkObsolete}
              disabled={saving || (obsoletingModel != null && !!obsoletingModel.is_default && !replacementModelId)}
              className="bg-orange-500 hover:bg-orange-600"
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Marcar Obsoleto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog para confirmar eliminación */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="bg-card border-border/50">
          <DialogHeader>
            <DialogTitle>Eliminar Modelo</DialogTitle>
            <DialogDescription>
              ¿Estás seguro de que deseas eliminar{" "}
              <strong className="text-foreground">{deletingModel?.display_name}</strong>?
              Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDeleteDialogOpen(false)}
              className="border-border/50"
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={saving}
              className="bg-red-500 hover:bg-red-600"
            >
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
