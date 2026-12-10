-- =============================================================================
-- TRADELAB · 0300 · Journal: importaciones, operaciones, ejecuciones, review,
--                   etiquetas e imágenes
-- =============================================================================
-- Modelo:
--   trade      = una operación (de posición plana a posición plana) en UNA cuenta
--                y UN instrumento.
--   execution  = cada fill (compra o venta) dentro de la operación. Una operación
--                tiene 1..N entradas y 1..N salidas.
--   Los campos de resumen de trades (precio promedio, P&L, R, resultado…) se
--   derivan SIEMPRE de las ejecuciones. El motor de cálculo se agrega en la Fase 2.
-- =============================================================================

create type public.trade_direction as enum ('long', 'short');
create type public.execution_side as enum ('buy', 'sell');
create type public.trade_status as enum ('open', 'closed');
create type public.trade_outcome as enum ('win', 'loss', 'breakeven');
create type public.trade_source as enum ('manual', 'import', 'api');
create type public.emotion_state as enum (
  'calm', 'focused', 'confident', 'neutral', 'anxious', 'fearful',
  'impatient', 'frustrated', 'greedy', 'euphoric', 'bored', 'tired'
);
create type public.import_status as enum ('draft', 'completed', 'reverted', 'failed');
create type public.import_row_status as enum ('pending', 'valid', 'error', 'duplicate', 'imported', 'skipped');

-- -----------------------------------------------------------------------------
-- Importaciones (historial + reversión)
-- -----------------------------------------------------------------------------
create table public.imports (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete restrict,
  account_id     uuid not null references public.trading_accounts (id) on delete restrict,
  adapter        text not null check (char_length(adapter) between 2 and 40),
  file_name      text not null check (char_length(file_name) between 1 and 255),
  file_sha256    text not null check (file_sha256 ~ '^[a-f0-9]{64}$'),
  source_timezone text not null default 'UTC',
  column_mapping jsonb not null default '{}'::jsonb,
  status         public.import_status not null default 'draft',
  total_rows     integer not null default 0 check (total_rows >= 0),
  imported_rows  integer not null default 0 check (imported_rows >= 0),
  duplicate_rows integer not null default 0 check (duplicate_rows >= 0),
  error_rows     integer not null default 0 check (error_rows >= 0),
  created_at     timestamptz not null default now(),
  completed_at   timestamptz,
  reverted_at    timestamptz,
  reverted_by    uuid references public.profiles (id) on delete set null
);

create index imports_user_idx on public.imports (user_id, created_at desc);
-- El mismo archivo no se importa dos veces en la misma cuenta
create unique index imports_account_file_key
  on public.imports (account_id, file_sha256)
  where status = 'completed';

-- -----------------------------------------------------------------------------
-- Operaciones
-- -----------------------------------------------------------------------------
create table public.trades (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete restrict,
  account_id        uuid not null references public.trading_accounts (id) on delete restrict,
  instrument_id     uuid not null references public.instruments (id) on delete restrict,
  contract_code     text check (contract_code is null or contract_code ~ '^[A-Z0-9]{1,12}$'),
  direction         public.trade_direction not null,

  strategy_id       uuid references public.strategies (id) on delete set null,
  setup_id          uuid references public.setups (id) on delete set null,
  session_id        uuid references public.trading_sessions (id) on delete set null,
  session_is_manual boolean not null default false,
  timeframe         text check (timeframe is null or char_length(timeframe) between 1 and 10),

  -- Plan
  planned_stop      numeric(18, 8) check (planned_stop is null or planned_stop > 0),
  planned_target    numeric(18, 8) check (planned_target is null or planned_target > 0),
  initial_risk      numeric(20, 6) check (initial_risk is null or initial_risk > 0),  -- USD, carga manual
  slippage          numeric(20, 6),  -- informativo: ya está incluido en los precios de ejecución

  -- Origen
  source            public.trade_source not null default 'manual',
  import_id         uuid references public.imports (id) on delete set null,
  external_id       text check (external_id is null or char_length(external_id) <= 120),

  -- Derivados de executions (los mantiene la base, nunca el cliente)
  status            public.trade_status not null default 'open',
  opened_at         timestamptz,
  closed_at         timestamptz,
  trading_day       date,  -- día de trading CME (cierra 17:00 NY, abre 18:00 NY)
  entry_qty         integer not null default 0 check (entry_qty >= 0),
  exit_qty          integer not null default 0 check (exit_qty >= 0),
  max_position      integer not null default 0 check (max_position >= 0),
  avg_entry_price   numeric(24, 10),
  avg_exit_price    numeric(24, 10),
  points            numeric(24, 10),
  ticks             numeric(24, 6),
  gross_pnl         numeric(20, 6),
  commissions       numeric(20, 6) not null default 0,
  fees              numeric(20, 6) not null default 0,
  net_pnl           numeric(20, 6),
  risk_amount       numeric(20, 6),
  r_multiple        numeric(14, 6),
  outcome           public.trade_outcome,
  duration_seconds  integer check (duration_seconds is null or duration_seconds >= 0),

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),

  constraint trades_closed_has_results check (
    status = 'open' or (closed_at is not null and net_pnl is not null and outcome is not null)
  ),
  constraint trades_import_source check (import_id is null or source = 'import')
);

create index trades_user_closed_idx on public.trades (user_id, closed_at desc);
create index trades_account_idx on public.trades (account_id);
create index trades_instrument_idx on public.trades (instrument_id);
create index trades_strategy_idx on public.trades (strategy_id);
create index trades_trading_day_idx on public.trades (trading_day);
create index trades_import_idx on public.trades (import_id) where import_id is not null;
create unique index trades_account_external_key
  on public.trades (account_id, external_id)
  where external_id is not null;

create trigger trades_set_updated_at
  before update on public.trades
  for each row execute function public.set_updated_at();

-- La operación pertenece al dueño de la cuenta (también si la carga un admin)
create or replace function public.validate_trade_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.trading_accounts where id = new.account_id;
  if v_owner is null then
    raise exception 'La cuenta no existe' using errcode = '23503';
  end if;
  if new.user_id is distinct from v_owner then
    raise exception 'La operación debe pertenecer al dueño de la cuenta' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger trades_validate_owner
  before insert or update of user_id, account_id on public.trades
  for each row execute function public.validate_trade_owner();

-- Helper: ¿el usuario actual puede escribir en esta operación?
create or replace function public.can_write_trade(p_trade_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.trades t
    join public.profiles p on p.id = t.user_id
    where t.id = p_trade_id
      and t.user_id = (select auth.uid())
      and p.status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- Ejecuciones (fills)
-- -----------------------------------------------------------------------------
create table public.executions (
  id          uuid primary key default gen_random_uuid(),
  trade_id    uuid not null references public.trades (id) on delete cascade,
  account_id  uuid not null references public.trading_accounts (id) on delete restrict,  -- copiado del trade
  side        public.execution_side not null,
  quantity    integer not null check (quantity > 0),
  price       numeric(18, 8) not null check (price > 0),
  executed_at timestamptz not null,
  commission  numeric(20, 6) not null default 0 check (commission >= 0),  -- total cobrado por este fill
  fees        numeric(20, 6) not null default 0 check (fees >= 0),        -- exchange / NFA / otros
  external_id text check (external_id is null or char_length(external_id) <= 120),
  import_id   uuid references public.imports (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index executions_trade_idx on public.executions (trade_id, executed_at);
create unique index executions_account_external_key
  on public.executions (account_id, external_id)
  where external_id is not null;

-- account_id siempre igual al del trade (permite deduplicar fills por cuenta)
create or replace function public.sync_execution_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select account_id into new.account_id from public.trades where id = new.trade_id;
  if new.account_id is null then
    raise exception 'La operación no existe' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger executions_sync_account
  before insert or update of trade_id, account_id on public.executions
  for each row execute function public.sync_execution_account();

create or replace function public.propagate_trade_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.account_id is distinct from old.account_id then
    update public.executions set account_id = new.account_id where trade_id = new.id;
  end if;
  return new;
end;
$$;

create trigger trades_propagate_account
  after update of account_id on public.trades
  for each row execute function public.propagate_trade_account();

-- -----------------------------------------------------------------------------
-- Review y psicología (1:1 con trade). Los booleanos admiten null = sin responder,
-- para no confundir "no respondió" con "no".
-- -----------------------------------------------------------------------------
create table public.trade_reviews (
  trade_id        uuid primary key references public.trades (id) on delete cascade,
  emotion_before  public.emotion_state,
  emotion_during  public.emotion_state,
  emotion_after   public.emotion_state,
  confidence      smallint check (confidence is null or confidence between 1 and 10),
  followed_plan   boolean,
  moved_stop      boolean,
  closed_early    boolean,
  fomo            boolean,
  revenge_trade   boolean,
  entry_reason    text check (entry_reason is null or char_length(entry_reason) <= 5000),
  setup_rationale text check (setup_rationale is null or char_length(setup_rationale) <= 5000),
  exit_reason     text check (exit_reason is null or char_length(exit_reason) <= 5000),
  mistakes        text check (mistakes is null or char_length(mistakes) <= 5000),
  lessons         text check (lessons is null or char_length(lessons) <= 5000),
  notes           text check (notes is null or char_length(notes) <= 5000),
  updated_at      timestamptz not null default now()
);

create trigger trade_reviews_set_updated_at
  before update on public.trade_reviews
  for each row execute function public.set_updated_at();

create table public.trade_tags (
  trade_id uuid not null references public.trades (id) on delete cascade,
  tag_id   uuid not null references public.tags (id) on delete cascade,
  primary key (trade_id, tag_id)
);

create index trade_tags_tag_idx on public.trade_tags (tag_id);

-- Capturas (archivo en Supabase Storage, bucket trade-images)
create table public.trade_images (
  id           uuid primary key default gen_random_uuid(),
  trade_id     uuid not null references public.trades (id) on delete cascade,
  storage_path text not null unique,
  caption      text check (caption is null or char_length(caption) <= 300),
  sort_order   integer not null default 0,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create index trade_images_trade_idx on public.trade_images (trade_id, sort_order);

-- -----------------------------------------------------------------------------
-- Filas de importación (vista previa, errores, duplicados)
-- -----------------------------------------------------------------------------
create table public.import_rows (
  id           uuid primary key default gen_random_uuid(),
  import_id    uuid not null references public.imports (id) on delete cascade,
  row_number   integer not null check (row_number > 0),
  raw          jsonb not null,
  normalized   jsonb,
  status       public.import_row_status not null default 'pending',
  errors       text[] not null default '{}',
  execution_id uuid references public.executions (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (import_id, row_number)
);

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.imports enable row level security;
alter table public.import_rows enable row level security;
alter table public.trades enable row level security;
alter table public.executions enable row level security;
alter table public.trade_reviews enable row level security;
alter table public.trade_tags enable row level security;
alter table public.trade_images enable row level security;

-- Operaciones: todo el grupo lee; el dueño (activo) o un admin escribe
create policy "trades: leer grupo" on public.trades
  for select to authenticated using (public.is_active_member());
create policy "trades: dueño crea" on public.trades
  for insert to authenticated
  with check (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())));
create policy "trades: dueño o admin edita" on public.trades
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())));
create policy "trades: dueño o admin borra" on public.trades
  for delete to authenticated
  using (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())));

create policy "executions: leer grupo" on public.executions
  for select to authenticated using (public.is_active_member());
create policy "executions: dueño o admin escribe" on public.executions
  for all to authenticated
  using (public.can_write_trade(trade_id))
  with check (public.can_write_trade(trade_id));

create policy "trade_reviews: leer grupo" on public.trade_reviews
  for select to authenticated using (public.is_active_member());
create policy "trade_reviews: dueño o admin escribe" on public.trade_reviews
  for all to authenticated
  using (public.can_write_trade(trade_id))
  with check (public.can_write_trade(trade_id));

create policy "trade_tags: leer grupo" on public.trade_tags
  for select to authenticated using (public.is_active_member());
create policy "trade_tags: dueño o admin escribe" on public.trade_tags
  for all to authenticated
  using (public.can_write_trade(trade_id))
  with check (public.can_write_trade(trade_id));

create policy "trade_images: leer grupo" on public.trade_images
  for select to authenticated using (public.is_active_member());
create policy "trade_images: dueño o admin escribe" on public.trade_images
  for all to authenticated
  using (public.can_write_trade(trade_id))
  with check (public.can_write_trade(trade_id));

-- Importaciones: las ve y gestiona su dueño o un admin
create policy "imports: dueño o admin" on public.imports
  for select to authenticated
  using (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())));
create policy "imports: dueño crea" on public.imports
  for insert to authenticated
  with check (public.is_active_member() and user_id = (select auth.uid()) and public.can_write_account(account_id));
create policy "imports: dueño o admin edita" on public.imports
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and user_id = (select auth.uid())));

create policy "import_rows: dueño o admin" on public.import_rows
  for all to authenticated
  using (exists (
    select 1 from public.imports i
    where i.id = import_id
      and (public.is_admin() or (public.is_active_member() and i.user_id = (select auth.uid())))
  ))
  with check (exists (
    select 1 from public.imports i
    where i.id = import_id
      and (public.is_admin() or (public.is_active_member() and i.user_id = (select auth.uid())))
  ));
