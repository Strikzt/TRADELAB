/**
 * Tipos de la base de datos (subconjunto usado por la app).
 *
 * Mantener en sincronía con supabase/migrations. Cuando el proyecto tenga el
 * CLI de Supabase vinculado, se pueden regenerar con:
 *   npx supabase gen types typescript --project-id <id> > src/lib/types/database.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type UserRole = "admin" | "member";
export type UserStatus = "pending" | "active" | "disabled";
export type AccountType = "personal" | "prop_evaluation" | "prop_funded" | "demo" | "other";

type Timestamps = { created_at: string; updated_at: string };

export type ProfileRow = {
  id: string;
  full_name: string;
  username: string;
  email: string;
  avatar_path: string | null;
  role: UserRole;
  status: UserStatus;
  timezone: string;
  base_currency: string;
  preferences: Json;
  joined_at: string;
  approved_at: string | null;
  approved_by: string | null;
} & Timestamps;

export type InvitationRow = {
  id: string;
  email: string;
  role: UserRole;
  invited_by: string | null;
  created_at: string;
  accepted_at: string | null;
  accepted_by: string | null;
  revoked_at: string | null;
};

export type TradingAccountRow = {
  id: string;
  owner_id: string;
  name: string;
  broker: string | null;
  platform: string | null;
  account_type: AccountType;
  currency: string;
  initial_balance: string; // numeric → string para no perder precisión
  is_active: boolean;
  opened_on: string | null;
  closed_on: string | null;
  notes: string | null;
} & Timestamps;

export type InstrumentRow = {
  id: string;
  symbol: string;
  name: string;
  exchange: string;
  asset_class: string;
  currency: string;
  tick_size: string;
  point_value: string;
  tick_value: string;
  contract_size: string | null;
  contract_unit: string | null;
  default_commission_per_side: string;
  is_micro: boolean;
  is_active: boolean;
} & Timestamps;

export type TradingSessionRow = {
  id: string;
  name: string;
  timezone: string;
  start_time: string;
  end_time: string;
  color: string | null;
  sort_order: number;
  is_active: boolean;
} & Timestamps;

export type StrategyRow = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  is_active: boolean;
  created_by: string | null;
} & Timestamps;

export type TradeRow = {
  id: string;
  user_id: string;
  account_id: string;
  instrument_id: string;
  status: "open" | "closed";
  closed_at: string | null;
  net_pnl: string | null;
} & Timestamps;

type Table<Row, Required extends keyof Row, Optional extends keyof Row = never> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Pick<Row, Optional>>;
  Update: Partial<Row>;
  Relationships: {
    foreignKeyName: string;
    columns: string[];
    isOneToOne: boolean;
    referencedRelation: string;
    referencedColumns: string[];
  }[];
};

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13" };
  public: {
    Tables: {
      profiles: Table<
        ProfileRow,
        "id" | "full_name" | "username" | "email",
        "avatar_path" | "timezone" | "base_currency" | "preferences"
      >;
      invitations: Table<InvitationRow, "email", "role" | "invited_by">;
      trading_accounts: Table<
        TradingAccountRow,
        "owner_id" | "name",
        | "broker"
        | "platform"
        | "account_type"
        | "currency"
        | "initial_balance"
        | "is_active"
        | "opened_on"
        | "closed_on"
        | "notes"
      >;
      instruments: Table<InstrumentRow, "symbol" | "name" | "exchange" | "tick_size" | "point_value">;
      trading_sessions: Table<TradingSessionRow, "name" | "start_time" | "end_time">;
      strategies: Table<StrategyRow, "name", "description" | "color" | "created_by">;
      trades: Table<TradeRow, "user_id" | "account_id" | "instrument_id">;
    };
    Views: { [_ in never]: never };
    Functions: {
      is_active_member: { Args: Record<string, never>; Returns: boolean };
      is_admin: { Args: Record<string, never>; Returns: boolean };
    };
    Enums: {
      user_role: UserRole;
      user_status: UserStatus;
      account_type: AccountType;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
