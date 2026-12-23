"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AccountMenu } from "@/components/studio/account-menu";

export function Header() {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background px-4 sm:px-6">
      <Link
        href="/"
        aria-label="Puerto Studio, inicio"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-[15px] font-extrabold text-brand-foreground"
      >
        PS
      </Link>
      <Link href="/dashboard" className="px-1 text-[15px] font-semibold">
        Administración
      </Link>
      <div className="ml-auto flex items-center gap-2">
        <Link
          href="/"
          className="flex h-11 items-center gap-2 rounded-xl px-3 text-[15px] font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Volver al estudio</span>
          <span className="sm:hidden">Estudio</span>
        </Link>
        <AccountMenu />
      </div>
    </header>
  );
}
