import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import Decimal from "decimal.js";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { byId, loadCatalog } from "@/lib/journal/catalog";
import { Avatar, Badge, EmptyState, PageHeader, PageSkeleton, Panel } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button-link";
import { JournalFilters, type JournalFilterValues } from "@/components/journal/filters";
import {
  DIRECTION_LABEL,
  OUTCOME_LABEL,
  OUTCOME_TONE,
  formatDuration,
  formatPnl,
  formatPrice,
  formatR,
  pnlClass,
} from "@/lib/journal/labels";
import { formatDate } from "@/lib/format";
import { formatTimeIn } from "@/lib/time";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Journal" };

const PAGE_SIZE = 50;

const SORTS = {
  fecha: "opened_at",
  neto: "net_pnl",
  bruto: "gross_pnl",
  r: "r_multiple",
  duracion: "duration_seconds",
  contratos: "entry_qty",
} as const;
type SortKey = keyof typeof SORTS;

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseSearch(sp: Search) {
  const uuid = (k: string) => {
    const v = one(sp[k]);
    return v && UUID.test(v) ? v : undefined;
  };
  const date = (k: string) => {
    const v = one(sp[k]);
    return v && DATE.test(v) ? v : undefined;
  };
  const dir = one(sp.direccion);
  const res = one(sp.resultado);
  const sort = one(sp.orden) as SortKey | undefined;
  const page = Math.max(1, Number.parseInt(one(sp.pagina) ?? "1", 10) || 1);
  const filters: JournalFilterValues = {
    trader: uuid("trader"),
    cuenta: uuid("cuenta"),
    instrumento: uuid("instrumento"),
    estrategia: uuid("estrategia"),
    direccion: dir === "long" || dir === "short" ? dir : undefined,
    resultado: res && ["win", "loss", "breakeven", "abierta"].includes(res) ? res : undefined,
    desde: date("desde"),
    hasta: date("hasta"),
    q: one(sp.q)?.trim().slice(0, 60) || undefined,
  };
  return {
    filters,
    sort: sort && sort in SORTS ? sort : ("fecha" as SortKey),
    asc: one(sp.dir) === "asc",
    page,
  };
}

function SortHeader({
  href,
  active,
  asc,
  className,
  children,
}: {
  href: string;
  active: boolean;
  asc: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <th
      scope="col"
      className={cn("px-3 py-2.5 font-normal", className)}
      aria-sort={active ? (asc ? "ascending" : "descending") : undefined}
    >
      <Link href={href} className="inline-flex items-center gap-1 hover:text-chalk">
        {children}
        {active && (asc ? <ArrowUp className="size-3" aria-hidden="true" /> : <ArrowDown className="size-3" aria-hidden="true" />)}
      </Link>
    </th>
  );
}

function hrefWith(filters: JournalFilterValues, extra: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filters, ...extra })) {
    if (v !== undefined && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `/journal?${qs}` : "/journal";
}

export default function JournalPage(props: PageProps<"/journal">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Journal"
        description="Todas las operaciones del grupo. Los resultados los calcula la base a partir de cada ejecución."
        actions={
          <ButtonLink href="/journal/nueva" variant="primary">
            <Plus className="size-4" aria-hidden="true" /> Nueva operación
          </ButtonLink>
        }
      />
      <Suspense fallback={<PageSkeleton rows={8} />}>
        <Journal searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Journal({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireMember();
  const { filters, sort, asc, page } = parseSearch(await searchParams);
  const catalog = await loadCatalog();
  const supabase = await createClient();

  let query = supabase.from("trades").select("*", { count: "exact" });
  if (filters.trader) query = query.eq("user_id", filters.trader);
  if (filters.cuenta) query = query.eq("account_id", filters.cuenta);
  if (filters.instrumento) query = query.eq("instrument_id", filters.instrumento);
  if (filters.estrategia) query = query.eq("strategy_id", filters.estrategia);
  if (filters.direccion) query = query.eq("direction", filters.direccion as "long" | "short");
  if (filters.resultado === "abierta") query = query.eq("status", "open");
  else if (filters.resultado) query = query.eq("outcome", filters.resultado as "win" | "loss" | "breakeven");
  if (filters.desde) query = query.gte("trading_day", filters.desde);
  if (filters.hasta) query = query.lte("trading_day", filters.hasta);

  // Búsqueda libre: trader, instrumento, estrategia, setup o código de contrato
  if (filters.q) {
    const needle = filters.q.toLowerCase();
    const match = (s: string | null | undefined) => Boolean(s?.toLowerCase().includes(needle));
    const users = catalog.members.filter((m) => match(m.full_name) || match(m.username)).map((m) => m.id);
    const instruments = catalog.instruments.filter((i) => match(i.symbol) || match(i.name)).map((i) => i.id);
    const strategies = catalog.strategies.filter((s) => match(s.name)).map((s) => s.id);
    const setups = catalog.setups.filter((s) => match(s.name)).map((s) => s.id);
    const ors = [`contract_code.ilike.%${filters.q.replace(/[%,()*]/g, "")}%`];
    if (users.length) ors.push(`user_id.in.(${users.join(",")})`);
    if (instruments.length) ors.push(`instrument_id.in.(${instruments.join(",")})`);
    if (strategies.length) ors.push(`strategy_id.in.(${strategies.join(",")})`);
    if (setups.length) ors.push(`setup_id.in.(${setups.join(",")})`);
    query = query.or(ors.join(","));
  }

  const from = (page - 1) * PAGE_SIZE;
  const { data: trades, count, error } = await query
    .order(SORTS[sort], { ascending: asc, nullsFirst: false })
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (error) return <p className="text-loss">No se pudieron cargar las operaciones. Recargá la página.</p>;

  const members = byId(catalog.members);
  const instruments = byId(catalog.instruments);
  const strategies = byId(catalog.strategies);
  const sessions = byId(catalog.sessions);
  const accounts = byId(catalog.accounts);
  const hasFilters = Object.values(filters).some(Boolean);
  const myAccounts = catalog.accounts.filter((a) => a.owner_id === me.id && a.is_active).length;
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const sortProps = (k: SortKey) => ({
    href: hrefWith(filters, { orden: k, dir: sort === k && !asc ? "asc" : undefined }),
    active: sort === k,
    asc,
  });

  return (
    <div className="flex flex-col gap-4">
      <JournalFilters
        values={filters}
        members={catalog.members.filter((m) => m.status === "active").map((m) => ({ id: m.id, label: m.full_name }))}
        accounts={catalog.accounts.map((a) => ({
          id: a.id,
          label: `${a.name}${a.owner_id !== me.id ? ` · ${members.get(a.owner_id)?.full_name ?? ""}` : ""}`,
        }))}
        instruments={catalog.instruments.map((i) => ({ id: i.id, label: i.symbol }))}
        strategies={catalog.strategies.map((s) => ({ id: s.id, label: s.name }))}
      />

      <Panel className="overflow-hidden">
        {!trades?.length ? (
          hasFilters ? (
            <EmptyState title="Ninguna operación coincide con los filtros" action={<ButtonLink href="/journal">Limpiar filtros</ButtonLink>} />
          ) : myAccounts === 0 ? (
            <EmptyState
              title="Primero creá una cuenta de trading"
              action={<ButtonLink href="/configuracion/cuentas" variant="primary">Ir a Cuentas</ButtonLink>}
            >
              Cada operación queda asociada a una cuenta (propia, evaluación de prop firm, demo…), con su capital y su broker.
            </EmptyState>
          ) : (
            <EmptyState
              title="Todavía no hay operaciones"
              action={<ButtonLink href="/journal/nueva" variant="primary">Cargar la primera</ButtonLink>}
            >
              Cargá cada operación con sus ejecuciones (entradas y salidas parciales incluidas). El P&amp;L, las comisiones y
              el R se calculan solos.
            </EmptyState>
          )
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="wdth-condensed w-full min-w-[1500px] text-left text-sm">
                <thead className="border-b border-line text-faint">
                  <tr>
                    <SortHeader {...sortProps("fecha")}>Fecha</SortHeader>
                    <th scope="col" className="px-3 py-2.5 font-normal">Trader</th>
                    <th scope="col" className="px-3 py-2.5 font-normal">Instrumento</th>
                    <th scope="col" className="px-3 py-2.5 font-normal">Dirección</th>
                    <th scope="col" className="px-3 py-2.5 font-normal">Estrategia</th>
                    <th scope="col" className="px-3 py-2.5 font-normal">Sesión</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Entrada</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Salida</th>
                    <SortHeader {...sortProps("contratos")} className="text-right">Contr.</SortHeader>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Prom. entrada</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Prom. salida</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">SL</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">TP</th>
                    <SortHeader {...sortProps("bruto")} className="text-right">Bruto</SortHeader>
                    <th scope="col" className="px-3 py-2.5 text-right font-normal">Costos</th>
                    <SortHeader {...sortProps("neto")} className="text-right">Neto</SortHeader>
                    <SortHeader {...sortProps("r")} className="text-right">R</SortHeader>
                    <SortHeader {...sortProps("duracion")} className="text-right">Duración</SortHeader>
                    <th scope="col" className="px-3 py-2.5 font-normal">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {trades.map((t) => {
                    const trader = members.get(t.user_id);
                    const inst = instruments.get(t.instrument_id);
                    const strategy = t.strategy_id ? strategies.get(t.strategy_id) : undefined;
                    const session = t.session_id ? sessions.get(t.session_id) : undefined;
                    const costs = new Decimal(t.commissions).plus(t.fees);
                    return (
                      <tr key={t.id} className="relative hover:bg-hover/60">
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <Link
                            href={`/journal/${t.id}`}
                            className="font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-1 focus-visible:after:ring-chalk"
                          >
                            {t.trading_day ? formatDate(`${t.trading_day}T12:00:00Z`, "UTC") : "—"}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <Avatar name={trader?.full_name ?? "?"} path={trader?.avatar_path} size={20} />
                            <span className="truncate">{trader?.full_name ?? "—"}</span>
                          </span>
                          <span className="block pl-7 text-2xs text-faint">{accounts.get(t.account_id)?.name}</span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-semibold">{inst?.symbol ?? "—"}</span>
                          {t.contract_code && <span className="ml-1 text-faint">{t.contract_code}</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone="outline">{DIRECTION_LABEL[t.direction]}</Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted">{strategy?.name ?? "—"}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted">
                          {session ? (
                            <span className="flex items-center gap-1.5">
                              <span className="size-1.5 rounded-full" style={{ background: session.color ?? "#5d6673" }} aria-hidden="true" />
                              {session.name}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right num text-muted">
                          {t.opened_at ? formatTimeIn(new Date(t.opened_at), me.timezone) : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right num text-muted">
                          {t.closed_at ? formatTimeIn(new Date(t.closed_at), me.timezone) : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right num">{t.entry_qty}</td>
                        <td className="px-3 py-2.5 text-right num">{formatPrice(t.avg_entry_price)}</td>
                        <td className="px-3 py-2.5 text-right num">{formatPrice(t.avg_exit_price)}</td>
                        <td className="px-3 py-2.5 text-right num text-muted">{formatPrice(t.planned_stop)}</td>
                        <td className="px-3 py-2.5 text-right num text-muted">{formatPrice(t.planned_target)}</td>
                        <td className={cn("px-3 py-2.5 text-right num", pnlClass(t.gross_pnl))}>{formatPnl(t.gross_pnl)}</td>
                        <td className="px-3 py-2.5 text-right num text-muted">{costs.isZero() ? "—" : formatPnl(costs.neg().toString())}</td>
                        <td className={cn("px-3 py-2.5 text-right font-semibold num", pnlClass(t.net_pnl))}>{formatPnl(t.net_pnl)}</td>
                        <td className={cn("px-3 py-2.5 text-right num", pnlClass(t.r_multiple))}>{formatR(t.r_multiple)}</td>
                        <td className="px-3 py-2.5 text-right num text-muted">{formatDuration(t.duration_seconds)}</td>
                        <td className="px-3 py-2.5">
                          {t.outcome ? (
                            <Badge tone={OUTCOME_TONE[t.outcome]}>{OUTCOME_LABEL[t.outcome]}</Badge>
                          ) : (
                            <Badge tone="caution">Abierta</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm text-muted">
              <span className="num">
                {total} {total === 1 ? "operación" : "operaciones"}
                {pages > 1 && ` · página ${page} de ${pages}`}
              </span>
              {pages > 1 && (
                <div className="flex gap-1">
                  {page > 1 ? (
                    <ButtonLink size="sm" variant="ghost" href={hrefWith(filters, { orden: sort === "fecha" ? undefined : sort, dir: asc ? "asc" : undefined, pagina: page - 1 })} aria-label="Página anterior">
                      <ChevronLeft className="size-4" aria-hidden="true" />
                    </ButtonLink>
                  ) : null}
                  {page < pages ? (
                    <ButtonLink size="sm" variant="ghost" href={hrefWith(filters, { orden: sort === "fecha" ? undefined : sort, dir: asc ? "asc" : undefined, pagina: page + 1 })} aria-label="Página siguiente">
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </ButtonLink>
                  ) : null}
                </div>
              )}
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
