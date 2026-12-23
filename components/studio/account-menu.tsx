"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { useTheme } from "next-themes";
import { Calculator, FolderKanban, LogOut, Monitor, Moon, Plug, Settings, Sparkles, Sun } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const THEMES = [
  { id: "light", label: "Claro", icon: Sun },
  { id: "dark", label: "Oscuro", icon: Moon },
  { id: "system", label: "Auto", icon: Monitor },
];

/** Menú de la cuenta: el mismo en el estudio y en Administración. */
export function AccountMenu({ hasCalculator = false }: { hasCalculator?: boolean }) {
  const { data: session } = useSession();
  const { theme, setTheme } = useTheme();
  const isAdmin = session?.user?.role === "admin";
  const name = session?.user?.name || session?.user?.email || "";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Tu cuenta" className="cursor-pointer rounded-full">
          <Avatar className="h-10 w-10">
            <AvatarImage src={session?.user?.image || undefined} alt="" />
            <AvatarFallback className="bg-muted font-bold">{name.charAt(0).toUpperCase() || "U"}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-2xl p-2 [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-xl">
        <div className="px-2 pb-2 pt-1">
          <div className="truncate text-sm font-semibold">{name}</div>
          <div className="text-xs text-muted-foreground">Puerto Studio v{process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0"}</div>
        </div>
        {isAdmin && (
          <>
            <DropdownMenuItem asChild>
              <Link href="/dashboard"><Settings aria-hidden /> Administración</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard/projects"><FolderKanban aria-hidden /> Administrar proyectos</Link>
            </DropdownMenuItem>
          </>
        )}
        {hasCalculator && (
          <DropdownMenuItem asChild>
            <Link href="/calculadora"><Calculator aria-hidden /> Calculadora IA</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/conectar"><Plug aria-hidden /> Conectar con Claude</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="https://aistudio.google.com/status" target="_blank" rel="noopener noreferrer">
            <Sparkles aria-hidden /> Estado de los modelos de Google
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div role="group" aria-label="Tema" className="flex gap-1 py-1">
          {THEMES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTheme(id)}
              aria-pressed={theme === id}
              className={cn(
                "flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-medium",
                theme === id ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
            </button>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
          <LogOut aria-hidden /> Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
