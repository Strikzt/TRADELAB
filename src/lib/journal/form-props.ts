import "server-only";
import type { ProfileRow } from "@/lib/types/database";
import type { Catalog } from "./catalog";
import type { AccountOption, InstrumentOption } from "@/components/journal/trade-form";

/**
 * Opciones del formulario de operación. Un miembro carga en sus cuentas
 * activas; un admin, en las de cualquiera. `keep` mantiene visibles la cuenta,
 * instrumento, etc. ya elegidos aunque hoy estén archivados o inactivos.
 */
export function tradeFormOptions(
  catalog: Catalog,
  me: ProfileRow,
  keep: { accountId?: string; instrumentId?: string; strategyId?: string | null; setupId?: string | null } = {},
) {
  const isAdmin = me.role === "admin";
  const names = new Map(catalog.members.map((m) => [m.id, m.full_name]));

  const accounts: AccountOption[] = catalog.accounts
    .filter((a) => (a.is_active && (isAdmin || a.owner_id === me.id)) || a.id === keep.accountId)
    .map((a) => ({ id: a.id, name: a.name, ownerId: a.owner_id, ownerName: names.get(a.owner_id) ?? "—" }))
    .sort((a, b) => Number(b.ownerId === me.id) - Number(a.ownerId === me.id) || a.ownerName.localeCompare(b.ownerName));

  const instruments: InstrumentOption[] = catalog.instruments
    .filter((i) => i.is_active || i.id === keep.instrumentId)
    .map((i) => ({
      id: i.id,
      symbol: i.symbol,
      name: i.name,
      tickSize: i.tick_size,
      pointValue: i.point_value,
      defaultCommission: i.default_commission_per_side,
    }));

  return {
    accounts,
    instruments,
    commissions: catalog.commissions,
    strategies: catalog.strategies
      .filter((s) => s.is_active || s.id === keep.strategyId)
      .map((s) => ({ id: s.id, name: s.name })),
    setups: catalog.setups
      .filter((s) => s.is_active || s.id === keep.setupId)
      .map((s) => ({ id: s.id, name: s.name, strategyId: s.strategy_id })),
    sessions: catalog.sessions.filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name })),
    tags: catalog.tags.filter((t) => t.is_active).map((t) => ({ id: t.id, name: t.name, kind: t.kind })),
    showOwner: isAdmin,
  };
}
