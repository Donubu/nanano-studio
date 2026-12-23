"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, Loader2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  BrandButton,
  EmptyRow,
  Field,
  FilterTabs,
  FormError,
  PageHeader,
  PageLoading,
  QuietButton,
  RowMenu,
  SearchField,
  StatusTag,
  SwitchRow,
  dialogClass,
  fieldClass,
} from "@/components/dashboard/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDateLocal } from "@/lib/utils";

interface User {
  id: number;
  email: string;
  name: string | null;
  image: string | null;
  role: string;
  cargo: string;
  ai_calculator_access: number;
  can_create_projects: number;
  can_use_openrouter: number;
  can_view_usage: number;
  has_personal_space: number;
  blocked_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

interface ProjectAssignment {
  id: number;
  project_id: number;
  project_title: string;
  client_name: string | null;
  role: string;
  max_monthly_generations: number;
}

interface UserDetail extends User {
  projects: ProjectAssignment[];
}

const CARGOS = [
  "Sin definir",
  "Director de arte",
  "Director de cuentas",
  "Productor",
  "Redactor",
  "Director creativo",
  "Gerente general",
  "Director general creativo",
  "Creador de contenidos",
  "Ejecutivo de cuentas",
];

/** Permisos extra: todos ven todos los proyectos; esto es lo que se da persona por persona. */
const PERMISSIONS = [
  { key: "can_use_openrouter", label: "Modelos de OpenRouter", short: "OpenRouter", hint: "Modelos pagados: Seedance y HappyWan" },
  { key: "can_create_projects", label: "Crear proyectos", short: "Crear proyectos", hint: undefined },
  { key: "ai_calculator_access", label: "Calculadora IA", short: "Calculadora", hint: undefined },
  { key: "can_view_usage", label: "Uso y costos de todos", short: "Uso y costos", hint: "Consultarlos desde Claude" },
  { key: "has_personal_space", label: "Espacio personal", short: "Espacio personal", hint: undefined },
] as const;

type Filter = "active" | "blocked" | "deleted";
const stateOf = (u: User): Filter => (u.deleted_at ? "deleted" : u.blocked_at ? "blocked" : "active");
const STATE = {
  active: { label: "Activo", tone: "ok" },
  blocked: { label: "Bloqueado", tone: "warn" },
  deleted: { label: "Eliminado", tone: "bad" },
} as const;
const roleLabel = (role: string) => (role === "admin" ? "Administrador" : "Usuario");
/** Un administrador ve uso y costos aunque no tenga la marca. */
const hasPermission = (u: User, key: (typeof PERMISSIONS)[number]["key"]) => !!u[key] || (key === "can_view_usage" && u.role === "admin");
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [formData, setFormData] = useState({
    email: "",
    name: "",
    role: "user",
    cargo: "Sin definir",
    ai_calculator_access: false,
    can_create_projects: false,
    can_use_openrouter: false,
    can_view_usage: false,
    has_personal_space: false,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [isDetailDialogOpen, setIsDetailDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserDetail | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const [loadingDetail, setLoadingDetail] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/users");
      if (res.ok) {
        const data = await res.json();
        setUsers(data);
      }
    } catch (err) {
      console.error("Error fetching users:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openCreateDialog = () => {
    setEditingUser(null);
    setFormData({ email: "", name: "", role: "user", cargo: "Sin definir", ai_calculator_access: false, can_create_projects: false, can_use_openrouter: false, can_view_usage: false, has_personal_space: false });
    setError("");
    setIsDialogOpen(true);
  };

  const openEditDialog = (user: User) => {
    setEditingUser(user);
    setFormData({
      email: user.email,
      name: user.name || "",
      role: user.role,
      cargo: user.cargo || "Sin definir",
      ai_calculator_access: !!user.ai_calculator_access,
      can_create_projects: !!user.can_create_projects,
      can_use_openrouter: !!user.can_use_openrouter,
      can_view_usage: !!user.can_view_usage,
      has_personal_space: !!user.has_personal_space,
    });
    setError("");
    setIsDialogOpen(true);
  };

  const openDeleteDialog = (user: User) => {
    setDeletingUser(user);
    setError("");
    setIsDeleteDialogOpen(true);
  };

  const openDetailDialog = async (user: User) => {
    setSelectedUser(null);
    setLoadingDetail(true);
    setIsDetailDialogOpen(true);

    try {
      const res = await fetch(`/api/users/${user.id}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedUser(data);
      }
    } catch (err) {
      console.error("Error fetching user:", err);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleBlockToggle = async (user: User) => {
    const action = user.blocked_at ? "unblock" : "block";

    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      if (res.ok) {
        fetchUsers();
        if (selectedUser?.id === user.id) {
          setSelectedUser({
            ...selectedUser,
            blocked_at: action === "block" ? new Date().toISOString() : null,
          });
        }
      }
    } catch (err) {
      console.error("Error:", err);
    }
  };

  const handleRestore = async (user: User) => {
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore" }),
      });

      if (res.ok) {
        fetchUsers();
      }
    } catch (err) {
      console.error("Error:", err);
    }
  };

  const getInitials = (name: string | null) => {
    if (!name) return "U";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
      const method = editingUser ? "PUT" : "POST";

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
      fetchUsers();
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingUser) return;
    setSaving(true);

    try {
      const res = await fetch(`/api/users/${deletingUser.id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setIsDeleteDialogOpen(false);
        fetchUsers();
      } else {
        const data = await res.json();
        setError(data.error || "No se pudo eliminar");
      }
    } catch (err) {
      console.error("Error:", err);
      setError("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoading />;

  const matching = users.filter((u) => plain(`${u.name ?? ""} ${u.email} ${u.cargo ?? ""}`).includes(plain(query.trim())));
  const rows = matching.filter((u) => stateOf(u) === filter);
  const total = (id: Filter) => matching.filter((u) => stateOf(u) === id).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Usuarios" description="Quién puede entrar y qué puede usar">
        <BrandButton onClick={openCreateDialog}>
          <Plus aria-hidden /> Agregar usuario
        </BrandButton>
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          label="Filtrar por estado"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "active", label: "Activos", count: total("active") },
            { id: "blocked", label: "Bloqueados", count: total("blocked") },
            { id: "deleted", label: "Eliminados", count: total("deleted") },
          ]}
        />
        <SearchField value={query} onChange={setQuery} label="Buscar por nombre, email o cargo" />
      </div>

      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Usuario</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>Cargo</TableHead>
            <TableHead>Permisos extra</TableHead>
            <TableHead>Desde</TableHead>
            <TableHead className="w-14"><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && <EmptyRow colSpan={6}>{query ? "Ningún usuario coincide." : "No hay usuarios en este estado."}</EmptyRow>}
          {rows.map((user) => {
            const extras = PERMISSIONS.filter((p) => hasPermission(user, p.key)).map((p) => p.short);
            return (
              <TableRow key={user.id} onClick={() => openDetailDialog(user)} className="cursor-pointer">
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={user.image || undefined} alt="" />
                      <AvatarFallback className="bg-accent text-xs font-bold">{getInitials(user.name)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <button type="button" onClick={(e) => { e.stopPropagation(); openDetailDialog(user); }} className="cursor-pointer font-semibold hover:underline">
                        {user.name || user.email}
                      </button>
                      {user.name && <div className="text-[13px] text-muted-foreground">{user.email}</div>}
                    </div>
                  </div>
                </TableCell>
                <TableCell className={cn(user.role === "admin" ? "font-semibold" : "text-muted-foreground")}>{roleLabel(user.role)}</TableCell>
                <TableCell className="text-muted-foreground">{user.cargo || "Sin definir"}</TableCell>
                <TableCell className="min-w-56 whitespace-normal text-[13px] text-muted-foreground">{extras.length ? extras.join(", ") : "Ninguno"}</TableCell>
                <TableCell className="text-muted-foreground">{formatDateLocal(user.created_at)}</TableCell>
                <TableCell onClick={(e) => e.stopPropagation()} className="cursor-default text-right">
                  <RowMenu label={`Acciones de ${user.name || user.email}`}>
                    {user.deleted_at ? (
                      <DropdownMenuItem onClick={() => handleRestore(user)}><RotateCcw aria-hidden /> Restaurar</DropdownMenuItem>
                    ) : (
                      <>
                        <DropdownMenuItem onClick={() => openEditDialog(user)}><Pencil aria-hidden /> Editar</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleBlockToggle(user)}>
                          {user.blocked_at ? <RotateCcw aria-hidden /> : <Ban aria-hidden />}
                          {user.blocked_at ? "Desbloquear" : "Bloquear"}
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => openDeleteDialog(user)}><Trash2 aria-hidden /> Eliminar</DropdownMenuItem>
                      </>
                    )}
                  </RowMenu>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>{editingUser ? "Editar usuario" : "Agregar usuario"}</DialogTitle>
            <DialogDescription>Entra con la cuenta de Google de este email.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-5">
            <FormError>{error}</FormError>
            <Field label="Email">
              <input type="email" required placeholder="usuario@ejemplo.com" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className={fieldClass} />
            </Field>
            <Field label="Nombre (opcional)">
              <input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={fieldClass} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Rol">
                <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className={fieldClass}>
                  <option value="user">Usuario</option>
                  <option value="admin">Administrador</option>
                </select>
              </Field>
              <Field label="Cargo">
                <select value={formData.cargo} onChange={(e) => setFormData({ ...formData, cargo: e.target.value })} className={fieldClass}>
                  {/* Un cargo antiguo fuera de la lista se conserva */}
                  {[...new Set([...CARGOS, formData.cargo])].map((cargo) => (
                    <option key={cargo} value={cargo}>{cargo}</option>
                  ))}
                </select>
              </Field>
            </div>
            <fieldset>
              <legend className="mb-1 text-sm text-muted-foreground">Permisos extra</legend>
              {PERMISSIONS.map((p) => (
                <SwitchRow key={p.key} label={p.label} hint={p.hint} checked={formData[p.key]} onChange={(on) => setFormData({ ...formData, [p.key]: on })} />
              ))}
            </fieldset>
            <DialogFooter>
              <QuietButton type="button" onClick={() => setIsDialogOpen(false)}>Cancelar</QuietButton>
              <BrandButton type="submit" disabled={saving}>
                {saving && <Loader2 className="animate-spin" aria-hidden />}
                {editingUser ? "Guardar" : "Agregar usuario"}
              </BrandButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>¿Eliminar a {deletingUser?.name || deletingUser?.email}?</DialogTitle>
            <DialogDescription>Ya no podrá entrar. Puedes restaurarlo después desde “Eliminados”.</DialogDescription>
          </DialogHeader>
          <FormError>{error}</FormError>
          <DialogFooter>
            <QuietButton onClick={() => setIsDeleteDialogOpen(false)}>Cancelar</QuietButton>
            <Button variant="destructive" onClick={handleDelete} disabled={saving} className="h-11 rounded-xl px-4 font-semibold">
              {saving && <Loader2 className="animate-spin" aria-hidden />}
              Eliminar usuario
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDetailDialogOpen} onOpenChange={setIsDetailDialogOpen}>
        <DialogContent className={dialogClass}>
          <DialogHeader>
            <DialogTitle>{selectedUser ? selectedUser.name || selectedUser.email : "Usuario"}</DialogTitle>
            <DialogDescription>{selectedUser?.email ?? "Detalle del usuario"}</DialogDescription>
          </DialogHeader>
          {loadingDetail ? (
            <PageLoading />
          ) : selectedUser ? (
            <div className="space-y-6">
              <dl>
                {[
                  ["Estado", <StatusTag key="estado" tone={STATE[stateOf(selectedUser)].tone}>{STATE[stateOf(selectedUser)].label}</StatusTag>],
                  ["Rol", roleLabel(selectedUser.role)],
                  ["Cargo", selectedUser.cargo || "Sin definir"],
                  ["Registro", formatDateLocal(selectedUser.created_at, { year: "numeric", month: "long", day: "numeric" })],
                  ...PERMISSIONS.map((p) => [p.label, hasPermission(selectedUser, p.key) ? "Sí" : <span key={p.key} className="font-normal text-muted-foreground">No</span>]),
                ].map(([label, value]) => (
                  <div key={String(label)} className="flex min-h-10 items-center justify-between gap-4 border-b py-1.5 text-sm">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="text-right font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
              {selectedUser.projects.length > 0 && (
                <div>
                  <h3 className="mb-1 text-sm font-semibold">Proyectos asignados</h3>
                  <ul className="max-h-48 overflow-y-auto text-sm">
                    {selectedUser.projects.map((project) => (
                      <li key={project.id} className="flex min-h-10 items-center justify-between gap-4 border-b py-1.5">
                        <span className="truncate">{project.project_title}</span>
                        <span className="shrink-0 text-muted-foreground">{project.client_name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="py-6 text-muted-foreground">No se pudo cargar el detalle. Vuelve a intentarlo.</p>
          )}
          {selectedUser && !selectedUser.deleted_at && (
            <DialogFooter>
              <QuietButton onClick={() => { setIsDetailDialogOpen(false); openEditDialog(selectedUser); }}>
                <Pencil aria-hidden /> Editar
              </QuietButton>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
