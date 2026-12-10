"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { NAV, SETTINGS_ITEM, type NavItem } from "./nav-config";

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Marca el link activo. Es la única parte de la navegación que lee la URL:
 * va dentro de <Suspense> para que el resto entre en el shell estático
 * (Cache Components). El link se estiliza con `has-data-active:`.
 */
function ActiveFlag({ href }: { href: string }) {
  const pathname = usePathname();
  if (!isActive(pathname, href)) return null;
  return (
    <span
      data-active=""
      hidden
      ref={(el) => {
        const link = el?.closest("a");
        link?.setAttribute("aria-current", "page");
        return () => link?.removeAttribute("aria-current");
      }}
    />
  );
}

/** Cierra el panel móvil al navegar. */
function CloseOnNavigate({ drawer }: { drawer: RefObject<HTMLDialogElement | null> }) {
  const pathname = usePathname();
  useEffect(() => {
    drawer.current?.close();
  }, [pathname, drawer]);
  return null;
}

function NavLink({ item, trailing }: { item: NavItem; trailing?: ReactNode }) {
  const Icon = item.icon;
  const base = "group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-base";

  if (item.phase) {
    return (
      <span
        className={cn(base, "cursor-default text-faint")}
        aria-disabled="true"
        title={`Disponible en la Fase ${item.phase}`}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate">{item.label}</span>
        <span className="text-2xs text-faint num">F{item.phase}</span>
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      className={cn(
        base,
        "text-muted transition-colors hover:bg-hover hover:text-chalk",
        "has-data-active:bg-raised has-data-active:text-chalk",
      )}
    >
      <Icon
        className="size-4 shrink-0 text-faint group-hover:text-muted group-has-data-active:text-chalk"
        aria-hidden="true"
      />
      <span className="flex-1 truncate">{item.label}</span>
      {trailing}
      <Suspense fallback={null}>
        <ActiveFlag href={item.href} />
      </Suspense>
    </Link>
  );
}

function NavContent({ user, settingsBadge }: { user: ReactNode; settingsBadge: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <nav aria-label="Principal" className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pt-2">
        {NAV.map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <p className="px-2.5 pb-1 text-xs text-faint">{group.label}</p>
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} />
            ))}
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-2 border-t border-line px-3 py-3">
        <NavLink item={SETTINGS_ITEM} trailing={settingsBadge} />
        {user}
      </div>
    </div>
  );
}

/**
 * Navegación lateral fija en escritorio; barra superior + panel deslizable en
 * móvil y tablet.
 */
export function Sidebar({ user, settingsBadge }: { user: ReactNode; settingsBadge: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null);

  return (
    <>
      <Suspense fallback={null}>
        <CloseOnNavigate drawer={drawer} />
      </Suspense>

      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col lg:flex">
        <div className="flex h-14 items-center px-5">
          <Link href="/" className="rounded-sm">
            <Logo />
          </Link>
        </div>
        <NavContent user={user} settingsBadge={settingsBadge} />
      </aside>

      <div className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <Link href="/" className="rounded-sm">
          <Logo />
        </Link>
        <button
          type="button"
          onClick={() => drawer.current?.showModal()}
          className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-chalk"
          aria-label="Abrir menú"
        >
          <Menu className="size-5" />
        </button>
      </div>

      <dialog
        ref={drawer}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-line bg-canvas p-0 text-chalk backdrop:bg-black/70 open:animate-rise"
        aria-label="Menú"
      >
        <div className="flex h-12 items-center justify-between px-4">
          <Logo />
          <button
            type="button"
            onClick={() => drawer.current?.close()}
            className="inline-flex size-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-chalk"
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="h-[calc(100dvh-3rem)]">
          <NavContent user={user} settingsBadge={settingsBadge} />
        </div>
      </dialog>
    </>
  );
}
