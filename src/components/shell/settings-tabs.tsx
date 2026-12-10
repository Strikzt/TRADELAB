"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/configuracion/perfil", label: "Perfil" },
  { href: "/configuracion/cuentas", label: "Cuentas" },
  { href: "/configuracion/instrumentos", label: "Instrumentos" },
  { href: "/configuracion/usuarios", label: "Usuarios", adminOnly: true },
];

export function SettingsTabs({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Configuración" className="-mb-px flex gap-1 overflow-x-auto">
      {TABS.filter((t) => !t.adminOnly || isAdmin).map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 pt-1 pb-2.5 text-base whitespace-nowrap transition-colors",
              active ? "border-chalk text-chalk" : "border-transparent text-muted hover:text-chalk",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
