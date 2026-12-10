import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  AccountCommissionRow,
  InstrumentRow,
  ProfileRow,
  SetupRow,
  StrategyRow,
  TagRow,
  TradingAccountRow,
  TradingSessionRow,
} from "@/lib/types/database";

export type Catalog = {
  members: Pick<ProfileRow, "id" | "full_name" | "username" | "avatar_path" | "status">[];
  accounts: Pick<TradingAccountRow, "id" | "owner_id" | "name" | "is_active">[];
  instruments: InstrumentRow[];
  strategies: Pick<StrategyRow, "id" | "name" | "color" | "is_active">[];
  setups: Pick<SetupRow, "id" | "strategy_id" | "name" | "is_active">[];
  sessions: Pick<TradingSessionRow, "id" | "name" | "color" | "sort_order" | "is_active">[];
  tags: Pick<TagRow, "id" | "name" | "kind" | "color" | "is_active">[];
  commissions: Pick<AccountCommissionRow, "account_id" | "instrument_id" | "commission_per_side">[];
};

/** Catálogos del grupo (pocos registros: 5–10 traders). Todo pasa por RLS. */
export async function loadCatalog(): Promise<Catalog> {
  const supabase = await createClient();
  const [members, accounts, instruments, strategies, setups, sessions, tags, commissions] = await Promise.all([
    supabase.from("profiles").select("id, full_name, username, avatar_path, status").order("full_name"),
    supabase.from("trading_accounts").select("id, owner_id, name, is_active").order("name"),
    supabase.from("instruments").select("*").order("symbol"),
    supabase.from("strategies").select("id, name, color, is_active").order("name"),
    supabase.from("setups").select("id, strategy_id, name, is_active").order("name"),
    supabase.from("trading_sessions").select("id, name, color, sort_order, is_active").order("sort_order"),
    supabase.from("tags").select("id, name, kind, color, is_active").order("name"),
    supabase.from("account_commissions").select("account_id, instrument_id, commission_per_side"),
  ]);
  const error = [members, accounts, instruments, strategies, setups, sessions, tags, commissions].find((r) => r.error);
  if (error?.error) throw new Error(`No se pudieron cargar los catálogos: ${error.error.message}`);

  return {
    members: members.data ?? [],
    accounts: accounts.data ?? [],
    instruments: instruments.data ?? [],
    strategies: strategies.data ?? [],
    setups: setups.data ?? [],
    sessions: sessions.data ?? [],
    tags: tags.data ?? [],
    commissions: commissions.data ?? [],
  };
}

export function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((r) => [r.id, r]));
}
