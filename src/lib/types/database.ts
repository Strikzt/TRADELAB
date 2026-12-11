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

export type SetupRow = {
  id: string;
  strategy_id: string | null;
  name: string;
  description: string | null;
  is_active: boolean;
  created_by: string | null;
} & Timestamps;

export type TagKind = "condition" | "mistake" | "general";

export type TagRow = {
  id: string;
  name: string;
  kind: TagKind;
  color: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
};

export type AccountCommissionRow = {
  account_id: string;
  instrument_id: string;
  commission_per_side: string;
  updated_at: string;
};

export type TradeDirection = "long" | "short";
export type ExecutionSide = "buy" | "sell";
export type TradeStatus = "open" | "closed";
export type TradeOutcome = "win" | "loss" | "breakeven";
export type TradeSource = "manual" | "import" | "api";
export type CommissionSource = "fill" | "account" | "instrument";
export type EmotionState =
  | "calm"
  | "focused"
  | "confident"
  | "neutral"
  | "anxious"
  | "fearful"
  | "impatient"
  | "frustrated"
  | "greedy"
  | "euphoric"
  | "bored"
  | "tired";

/** numeric → string para no perder precisión. Los derivados los calcula la base. */
export type TradeRow = {
  id: string;
  user_id: string;
  account_id: string;
  instrument_id: string;
  contract_code: string | null;
  direction: TradeDirection;
  strategy_id: string | null;
  setup_id: string | null;
  session_id: string | null;
  session_is_manual: boolean;
  timeframe: string | null;
  planned_stop: string | null;
  planned_target: string | null;
  initial_risk: string | null;
  slippage: string | null;
  source: TradeSource;
  import_id: string | null;
  external_id: string | null;
  status: TradeStatus;
  opened_at: string | null;
  closed_at: string | null;
  trading_day: string | null;
  entry_qty: number;
  exit_qty: number;
  max_position: number;
  avg_entry_price: string | null;
  avg_exit_price: string | null;
  points: string | null;
  ticks: string | null;
  gross_pnl: string | null;
  commissions: string;
  fees: string;
  net_pnl: string | null;
  risk_amount: string | null;
  r_multiple: string | null;
  outcome: TradeOutcome | null;
  duration_seconds: number | null;
} & Timestamps;

export type ExecutionRow = {
  id: string;
  trade_id: string;
  account_id: string;
  side: ExecutionSide;
  quantity: number;
  price: string;
  executed_at: string;
  commission: string;
  commission_source: CommissionSource;
  fees: string;
  external_id: string | null;
  import_id: string | null;
  created_at: string;
};

export type TradeReviewRow = {
  trade_id: string;
  emotion_before: EmotionState | null;
  emotion_during: EmotionState | null;
  emotion_after: EmotionState | null;
  confidence: number | null;
  followed_plan: boolean | null;
  moved_stop: boolean | null;
  closed_early: boolean | null;
  fomo: boolean | null;
  revenge_trade: boolean | null;
  entry_reason: string | null;
  setup_rationale: string | null;
  exit_reason: string | null;
  mistakes: string | null;
  lessons: string | null;
  notes: string | null;
  updated_at: string;
};

export type TradeTagRow = { trade_id: string; tag_id: string };

export type TradeImageRow = {
  id: string;
  trade_id: string;
  storage_path: string;
  caption: string | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
};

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
      instruments: Table<
        InstrumentRow,
        "symbol" | "name" | "exchange" | "tick_size" | "point_value",
        "asset_class" | "contract_size" | "contract_unit" | "default_commission_per_side" | "is_micro" | "is_active"
      >;
      trading_sessions: Table<
        TradingSessionRow,
        "name" | "start_time" | "end_time",
        "timezone" | "color" | "sort_order" | "is_active"
      >;
      strategies: Table<StrategyRow, "name", "description" | "color" | "created_by">;
      setups: Table<SetupRow, "name", "strategy_id" | "description" | "created_by">;
      tags: Table<TagRow, "name", "kind" | "color" | "created_by">;
      account_commissions: Table<AccountCommissionRow, "account_id" | "instrument_id" | "commission_per_side">;
      // Las operaciones se escriben con la función save_trade (los derivados los calcula la base)
      trades: Table<TradeRow, "user_id" | "account_id" | "instrument_id" | "direction">;
      executions: Table<ExecutionRow, "trade_id" | "side" | "quantity" | "price" | "executed_at">;
      trade_reviews: Table<TradeReviewRow, "trade_id">;
      trade_tags: Table<TradeTagRow, "trade_id" | "tag_id">;
      trade_images: Table<TradeImageRow, "trade_id" | "storage_path", "caption" | "sort_order" | "created_by">;
    };
    Views: { [_ in never]: never };
    Functions: {
      is_active_member: { Args: Record<string, never>; Returns: boolean };
      is_admin: { Args: Record<string, never>; Returns: boolean };
      save_trade: { Args: { p: Json }; Returns: string };
      reapply_commissions: { Args: { p_account_id: string }; Returns: number };
    };
    Enums: {
      user_role: UserRole;
      user_status: UserStatus;
      account_type: AccountType;
      trade_direction: TradeDirection;
      execution_side: ExecutionSide;
      trade_status: TradeStatus;
      trade_outcome: TradeOutcome;
      emotion_state: EmotionState;
      commission_source: CommissionSource;
      tag_kind: TagKind;
    };
    CompositeTypes: { [_ in never]: never };
  };
};
