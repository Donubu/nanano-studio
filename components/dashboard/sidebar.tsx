"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  Calculator,
  ChevronDown,
  Cloud,
  Cpu,
  ExternalLink,
  FileStack,
  FolderKanban,
  LayoutDashboard,
  MessageSquare,
  ScrollText,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface MenuItem {
  title: string;
  href: string;
  icon: LucideIcon;
  external?: boolean;
}

const GROUPS: { title: string | null; items: MenuItem[] }[] = [
  { title: null, items: [{ title: "Resumen", href: "/dashboard", icon: LayoutDashboard }] },
  {
    title: "Gestión",
    items: [
      { title: "Proyectos", href: "/dashboard/projects", icon: FolderKanban },
      { title: "Clientes", href: "/dashboard/clients", icon: Building2 },
      { title: "Usuarios", href: "/dashboard/users", icon: Users },
      { title: "Modelos", href: "/dashboard/models", icon: Cpu },
    ],
  },
  {
    title: "Uso",
    items: [
      { title: "Estadísticas", href: "/dashboard/analytics", icon: BarChart3 },
      { title: "Semanal por cliente", href: "/dashboard/analytics/weekly", icon: TrendingUp },
      { title: "Generaciones", href: "/dashboard/generations", icon: FileStack },
      { title: "Conversaciones", href: "/dashboard/conversations", icon: MessageSquare },
    ],
  },
  {
    title: "Finanzas",
    items: [
      { title: "Costos de Google", href: "/dashboard/billing", icon: Cloud },
      { title: "Calculadora IA", href: "/dashboard/calculadora", icon: Calculator },
      { title: "Ajustes financieros", href: "/dashboard/settings/finance", icon: Wallet },
      {
        title: "Consola de Google",
        href: "https://console.cloud.google.com/billing/011AA4-02B727-A9BC2E/reports;credits=NONE?invt=AcGE5w&organizationId=282755889495&project=puerto-ia",
        icon: ExternalLink,
        external: true,
      },
    ],
  },
  {
    title: "Sistema",
    items: [
      { title: "Workers", href: "/dashboard/workers", icon: Activity },
      { title: "Registros", href: "/dashboard/logs", icon: ScrollText },
      { title: "Novedades", href: "/dashboard/changelog", icon: Sparkles },
    ],
  },
];

/** La sección cuya ruta calza mejor: la más larga (Semanal por cliente gana a Estadísticas). */
function useActiveItem() {
  const pathname = usePathname();
  return GROUPS.flatMap((g) => g.items)
    .filter((i) => pathname === i.href || (i.href !== "/dashboard" && pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

const linkProps = (item: MenuItem) => (item.external ? { target: "_blank", rel: "noopener noreferrer" } : {});

export function Sidebar() {
  const active = useActiveItem();
  return (
    <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-60 shrink-0 flex-col overflow-y-auto border-r [scrollbar-gutter:auto] [scrollbar-width:none] lg:flex">
      <nav aria-label="Administración" className="flex-1 space-y-5 px-3 py-5">
        {GROUPS.map((group) => (
          <div key={group.title ?? "resumen"}>
            {group.title && <h2 className="mb-1 px-3 text-[13px] text-muted-foreground">{group.title}</h2>}
            {group.items.map((item) => {
              const current = item === active;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  {...linkProps(item)}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors",
                    current ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" aria-hidden />
                  {item.title}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="px-6 pb-4 text-xs text-muted-foreground">v{process.env.NEXT_PUBLIC_APP_VERSION || "0.0.0"}</div>
    </aside>
  );
}

/** En pantallas angostas el menú lateral pasa a ser un desplegable bajo el encabezado. */
export function MobileSections() {
  const active = useActiveItem();
  return (
    <div className="border-b px-4 py-2 sm:px-6 lg:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger className="flex h-11 w-full cursor-pointer items-center justify-between rounded-xl bg-card px-4 text-[15px] font-semibold">
          {active?.title ?? "Secciones"}
          <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[70dvh] w-[calc(100vw-2rem)] max-w-sm overflow-y-auto rounded-2xl p-2">
          {GROUPS.map((group) => (
            <DropdownMenuGroup key={group.title ?? "resumen"}>
              {group.title && <DropdownMenuLabel className="text-[13px] font-normal text-muted-foreground">{group.title}</DropdownMenuLabel>}
              {group.items.map((item) => (
                <DropdownMenuItem key={item.href} asChild className={cn("min-h-11 cursor-pointer rounded-xl", item === active && "bg-accent")}>
                  <Link href={item.href} {...linkProps(item)}>
                    <item.icon aria-hidden /> {item.title}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
