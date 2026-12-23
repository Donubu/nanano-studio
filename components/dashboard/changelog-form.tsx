"use client";

import { useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List, Loader2, Redo, Undo, type LucideIcon } from "lucide-react";
import { changelogProse, type Changelog } from "@/components/chat/changelog-modal";
import { send } from "@/components/dashboard/send";
import { BrandButton, Field, FormError, QuietButton, SwitchRow, dialogClass, fieldClass } from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

function Tool({ icon: Icon, label, active, disabled, onClick }: { icon: LucideIcon; label: string; active?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={onClick} className={cn("h-10 w-10 cursor-pointer rounded-lg", active && "bg-accent")}>
      <Icon aria-hidden />
    </Button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ bold: e.isActive("bold"), italic: e.isActive("italic"), list: e.isActive("bulletList"), undo: e.can().undo(), redo: e.can().redo() }),
  });
  return (
    <div role="toolbar" aria-label="Formato" className="flex flex-wrap gap-1 border-b p-1">
      <Tool icon={Bold} label="Negrita" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()} />
      <Tool icon={Italic} label="Cursiva" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()} />
      <Tool icon={List} label="Lista" active={state.list} onClick={() => editor.chain().focus().toggleBulletList().run()} />
      <Tool icon={Undo} label="Deshacer" disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()} />
      <Tool icon={Redo} label="Rehacer" disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()} />
    </div>
  );
}

/** Publicar o corregir una novedad. */
export function ChangelogForm({ item, onClose, onSaved }: { item: Changelog | null; onClose: () => void; onSaved: () => void }) {
  const [version, setVersion] = useState(item?.version ?? process.env.NEXT_PUBLIC_APP_VERSION ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [html, setHtml] = useState<string | null>(null);
  const [keepImage, setKeepImage] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit],
    content: item?.content ?? "",
    editorProps: { attributes: { class: cn(changelogProse, "min-h-40 px-3 py-3 outline-none"), "aria-label": "Contenido", role: "textbox", "aria-multiline": "true" } },
  });

  const save = async () => {
    setSaving(true);
    const failed = await send(item ? `/api/changelog/${item.id}` : "/api/changelog", item ? "PUT" : "POST", {
      version,
      title,
      content: html ?? editor?.getHTML() ?? "",
      ...(item?.image_url && !keepImage ? { image_url: null } : {}),
    });
    setSaving(false);
    if (failed) setError(failed);
    else onSaved();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      {/* Un clic afuera no cierra: se perdería lo escrito. */}
      <DialogContent className={cn(dialogClass, "sm:max-w-xl")} onInteractOutside={(e) => e.preventDefault()}>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{item ? "Editar novedad" : "Publicar novedad"}</DialogTitle>
            <DialogDescription>{item ? "Quienes ya la vieron no la vuelven a ver." : "Cada persona la ve una vez, la próxima vez que entre."}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 sm:grid-cols-[1fr_120px]">
            <Field label="Título"><input required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} /></Field>
            <Field label="Versión"><input required maxLength={20} value={version} onChange={(e) => setVersion(e.target.value)} className={fieldClass} /></Field>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Contenido</span>
              <Button
                type="button"
                variant="ghost"
                className="h-10 cursor-pointer rounded-xl text-muted-foreground"
                onClick={() => {
                  if (html === null) setHtml(editor?.getHTML() ?? "");
                  else {
                    editor?.commands.setContent(html);
                    setHtml(null);
                  }
                }}
              >
                {html === null ? "Editar como HTML" : "Volver al editor"}
              </Button>
            </div>
            {html === null ? (
              <div className="overflow-hidden rounded-xl border border-input bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                {editor && <Toolbar editor={editor} />}
                <EditorContent editor={editor} />
              </div>
            ) : (
              <textarea aria-label="Contenido en HTML" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className={cn(fieldClass, "h-auto py-3 font-mono text-xs")} />
            )}
          </div>
          {item?.image_url && <SwitchRow label="Mostrar la imagen" hint="Si la apagas, se quita al guardar." checked={keepImage} onChange={setKeepImage} />}
          <FormError>{error}</FormError>
          <DialogFooter>
            <QuietButton type="button" onClick={onClose} disabled={saving}>Cancelar</QuietButton>
            <BrandButton type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" aria-hidden />} {item ? "Guardar" : "Publicar"}</BrandButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
