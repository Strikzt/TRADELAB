import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { Avatar, Badge, PageSkeleton, Panel, PanelHeader } from "@/components/ui/misc";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Inicio" };

export default function HomePage() {
  return (
    <Suspense fallback={<PageSkeleton rows={6} />}>
      <Home />
    </Suspense>
  );
}

const PHASES = [
  { n: 1, name: "Fundación", detail: "Acceso, usuarios, cuentas y base de datos" },
  { n: 2, name: "Journal", detail: "Operaciones con ejecuciones parciales, cálculos y capturas" },
  { n: 3, name: "Importaciones", detail: "CSV por broker, duplicados y reversión" },
  { n: 4, name: "Dashboard y analytics", detail: "Equity curve, calendario, métricas y filtros" },
  { n: 5, name: "Portafolio", detail: "Acciones y cripto: composición y rendimiento en %, conexión con IB, eToro y Binance" },
  { n: 6, name: "Comunidad", detail: "Feed, comentarios, reacciones y rankings" },
  { n: 7, name: "Backtesting", detail: "Estrategias y operaciones simuladas, separadas de las reales" },
  { n: 8, name: "Analista IA", detail: "Preguntas sobre los datos reales y reportes" },
  { n: 9, name: "Publicación", detail: "Revisión de seguridad y pruebas completas" },
];
const CURRENT_PHASE = 2;

async function Home() {
  const me = await requireMember();
  const supabase = await createClient();

  const [{ data: members }, { data: accounts }, pending, myTrades] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, username, avatar_path, role")
      .eq("status", "active")
      .order("joined_at"),
    supabase.from("trading_accounts").select("id, owner_id, is_active"),
    me.role === "admin"
      ? supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending")
      : Promise.resolve({ count: 0 }),
    supabase.from("trades").select("id", { count: "exact", head: true }).eq("user_id", me.id),
  ]);

  const accountsByOwner = new Map<string, number>();
  for (const a of accounts ?? []) {
    if (a.is_active) accountsByOwner.set(a.owner_id, (accountsByOwner.get(a.owner_id) ?? 0) + 1);
  }
  const myAccounts = accountsByOwner.get(me.id) ?? 0;
  const pendingCount = pending.count ?? 0;

  const steps = [
    {
      done: Boolean(me.avatar_path),
      title: "Completá tu perfil",
      detail: "Foto y zona horaria, para que el grupo te reconozca y los horarios cuadren.",
      href: "/configuracion/perfil",
    },
    {
      done: myAccounts > 0,
      title: "Creá tu cuenta de trading",
      detail: "Cada operación va a quedar asociada a una cuenta, con su capital y su broker.",
      href: "/configuracion/cuentas",
    },
    {
      done: (myTrades.count ?? 0) > 0,
      title: "Cargá tu primera operación",
      detail: "Con cada entrada y salida: el P&L, las comisiones y el R se calculan solos.",
      href: "/journal/nueva",
    },
    ...(me.role === "admin"
      ? [
          {
            done: pendingCount === 0,
            title: pendingCount ? `Aprobá ${pendingCount} ${pendingCount === 1 ? "usuario" : "usuarios"}` : "Sin usuarios pendientes",
            detail: "Quien se registra no ve nada hasta que un admin lo aprueba.",
            href: "/configuracion/usuarios",
          },
        ]
      : []),
  ];

  const firstName = me.full_name.split(" ")[0];

  return (
    <div className="flex flex-col gap-8">
      <header className="border-b border-line pb-5">
        <h1 className="wdth-wide text-2xl font-[650] tracking-[-0.015em]">Hola, {firstName}</h1>
        <p className="mt-1 text-muted">
          El journal ya está abierto: cargá tus operaciones con cada ejecución y el resultado se calcula solo. El dashboard
          con métricas llega en la Fase 4.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <PanelHeader title="Para empezar" />
            <ul className="divide-y divide-line">
              {steps.map((step) => (
                <li key={step.href}>
                  <Link
                    href={step.href}
                    className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-hover"
                  >
                    <span
                      className={cn(
                        "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border",
                        step.done ? "border-profit bg-profit text-black" : "border-line-strong",
                      )}
                      aria-hidden="true"
                    >
                      {step.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block font-medium", step.done && "text-muted line-through decoration-faint")}>
                        {step.title}
                      </span>
                      <span className="block text-sm text-muted">{step.detail}</span>
                    </span>
                    <span className="sr-only">{step.done ? "(hecho)" : "(pendiente)"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel>
            <PanelHeader title="Plan de construcción" description="Cada fase se prueba antes de pasar a la siguiente." />
            <ol className="divide-y divide-line">
              {PHASES.map((phase) => {
                const state = phase.n < CURRENT_PHASE ? "done" : phase.n === CURRENT_PHASE ? "now" : "next";
                return (
                  <li key={phase.n} className="flex items-baseline gap-4 px-4 py-3">
                    <span className="wdth-wide w-5 shrink-0 text-right font-semibold text-faint num">{phase.n}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("font-medium", state === "next" && "text-muted")}>{phase.name}</span>
                      <span className="block text-sm text-muted">{phase.detail}</span>
                    </span>
                    {state === "now" && <Badge tone="profit">En uso</Badge>}
                  </li>
                );
              })}
            </ol>
          </Panel>
        </div>

        <Panel className="self-start">
          <PanelHeader
            title="El grupo"
            description={`${members?.length ?? 0} ${members?.length === 1 ? "miembro activo" : "miembros activos"}`}
            actions={
              <Link href="/grupo" className="text-sm text-muted underline-offset-4 hover:text-chalk hover:underline">
                Ver todos
              </Link>
            }
          />
          <ul className="flex flex-col py-1.5">
            {(members ?? []).slice(0, 10).map((m) => {
              const count = accountsByOwner.get(m.id) ?? 0;
              return (
                <li key={m.id} className="flex items-center gap-3 px-4 py-2">
                  <Avatar name={m.full_name} path={m.avatar_path} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {m.full_name}
                      {m.id === me.id && <span className="text-faint"> (vos)</span>}
                    </span>
                    <span className="block truncate text-sm text-faint">@{m.username}</span>
                  </span>
                  <span className="text-sm text-muted num">
                    {count} {count === 1 ? "cuenta" : "cuentas"}
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
