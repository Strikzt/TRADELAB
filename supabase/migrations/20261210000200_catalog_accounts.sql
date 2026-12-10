-- =============================================================================
-- TRADELAB · 0200 · Catálogos (instrumentos, estrategias, setups, sesiones,
--                   etiquetas) y cuentas de trading
-- =============================================================================

create type public.account_type as enum ('personal', 'prop_evaluation', 'prop_funded', 'demo', 'other');
create type public.account_tx_type as enum ('deposit', 'withdrawal', 'payout', 'fee', 'adjustment');
create type public.tag_kind as enum ('condition', 'mistake', 'general');

-- -----------------------------------------------------------------------------
-- Instrumentos
--   point_value = multiplicador: USD por 1 punto de precio por contrato.
--   tick_value  = tick_size × point_value (columna generada: no puede quedar
--                 inconsistente con los otros dos valores).
--   Comisión por defecto POR LADO y por contrato (un round-turn = 2 lados).
--   Cada cuenta puede sobrescribirla (account_commissions).
-- -----------------------------------------------------------------------------
create table public.instruments (
  id                          uuid primary key default gen_random_uuid(),
  symbol                      text not null check (symbol ~ '^[A-Z0-9]{1,10}$'),
  name                        text not null check (char_length(btrim(name)) between 2 and 80),
  exchange                    text not null check (char_length(btrim(exchange)) between 2 and 20),
  asset_class                 text not null default 'index'
                              check (asset_class in ('index', 'energy', 'metal', 'rates', 'currency', 'agriculture', 'crypto', 'other')),
  currency                    char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  tick_size                   numeric(18, 8) not null check (tick_size > 0),
  point_value                 numeric(18, 6) not null check (point_value > 0),
  tick_value                  numeric(24, 8) generated always as (tick_size * point_value) stored,
  contract_size               numeric(18, 4) check (contract_size is null or contract_size > 0),
  contract_unit               text,
  default_commission_per_side numeric(12, 4) not null default 0 check (default_commission_per_side >= 0),
  is_micro                    boolean not null default false,
  is_active                   boolean not null default true,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create unique index instruments_symbol_key on public.instruments (symbol);

create trigger instruments_set_updated_at
  before update on public.instruments
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Estrategias y setups (catálogo compartido del grupo)
-- -----------------------------------------------------------------------------
create table public.strategies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  description text check (description is null or char_length(description) <= 2000),
  color       text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  is_active   boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index strategies_name_key on public.strategies (lower(name));

create trigger strategies_set_updated_at
  before update on public.strategies
  for each row execute function public.set_updated_at();

create table public.setups (
  id          uuid primary key default gen_random_uuid(),
  strategy_id uuid references public.strategies (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  description text check (description is null or char_length(description) <= 2000),
  is_active   boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create unique index setups_strategy_name_key
  on public.setups (coalesce(strategy_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));
create index setups_strategy_idx on public.setups (strategy_id);

create trigger setups_set_updated_at
  before update on public.setups
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Sesiones de trading
-- Se definen en la zona horaria del mercado (por defecto Nueva York) para que
-- el cambio de horario de verano de EE.UU. no corra las estadísticas.
-- Si end_time <= start_time la sesión cruza la medianoche.
-- -----------------------------------------------------------------------------
create table public.trading_sessions (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  timezone   text not null default 'America/New_York',
  start_time time not null,
  end_time   time not null,
  color      text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (start_time <> end_time)
);

create unique index trading_sessions_name_key on public.trading_sessions (lower(name));

create trigger trading_sessions_set_updated_at
  before update on public.trading_sessions
  for each row execute function public.set_updated_at();

create or replace function public.validate_trading_session()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_valid_timezone(new.timezone) then
    raise exception 'Zona horaria inválida: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger trading_sessions_validate
  before insert or update of timezone on public.trading_sessions
  for each row execute function public.validate_trading_session();

-- -----------------------------------------------------------------------------
-- Etiquetas: condiciones del setup (MSS, FVG…), errores, generales
-- -----------------------------------------------------------------------------
create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  kind       public.tag_kind not null default 'general',
  color      text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  is_active  boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index tags_kind_name_key on public.tags (kind, lower(name));

-- -----------------------------------------------------------------------------
-- Cuentas de trading (un trader puede tener varias: propia, prop firm, demo…)
-- Balance = saldo inicial + P&L neto realizado + movimientos de la cuenta.
-- -----------------------------------------------------------------------------
create table public.trading_accounts (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  broker          text check (broker is null or char_length(broker) <= 60),
  platform        text check (platform is null or char_length(platform) <= 60),
  account_type    public.account_type not null default 'personal',
  currency        char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  initial_balance numeric(18, 2) not null default 0 check (initial_balance >= 0),
  is_active       boolean not null default true,
  opened_on       date,
  closed_on       date,
  notes           text check (notes is null or char_length(notes) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (closed_on is null or opened_on is null or closed_on >= opened_on)
);

create unique index trading_accounts_owner_name_key on public.trading_accounts (owner_id, lower(name));
create index trading_accounts_owner_idx on public.trading_accounts (owner_id);

create trigger trading_accounts_set_updated_at
  before update on public.trading_accounts
  for each row execute function public.set_updated_at();

-- El dueño de una cuenta no cambia: sus operaciones quedarían atribuidas a otro.
create or replace function public.guard_account_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'No se puede cambiar el dueño de una cuenta' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger trading_accounts_guard_owner
  before update of owner_id on public.trading_accounts
  for each row execute function public.guard_account_owner();

-- Comisión específica de una cuenta para un instrumento (sobrescribe la default)
create table public.account_commissions (
  account_id           uuid not null references public.trading_accounts (id) on delete cascade,
  instrument_id        uuid not null references public.instruments (id) on delete cascade,
  commission_per_side  numeric(12, 4) not null check (commission_per_side >= 0),
  updated_at           timestamptz not null default now(),
  primary key (account_id, instrument_id)
);

create trigger account_commissions_set_updated_at
  before update on public.account_commissions
  for each row execute function public.set_updated_at();

-- Depósitos, retiros, payouts, fees de plataforma, ajustes
create table public.account_transactions (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.trading_accounts (id) on delete cascade,
  type        public.account_tx_type not null,
  amount      numeric(18, 2) not null check (amount > 0),
  occurred_on date not null,
  note        text check (note is null or char_length(note) <= 500),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index account_transactions_account_idx on public.account_transactions (account_id, occurred_on);

-- Helper: ¿el usuario actual puede escribir en esta cuenta?
create or replace function public.can_write_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.trading_accounts a
    join public.profiles p on p.id = a.owner_id
    where a.id = p_account_id
      and a.owner_id = (select auth.uid())
      and p.status = 'active'
  );
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.instruments enable row level security;
alter table public.strategies enable row level security;
alter table public.setups enable row level security;
alter table public.trading_sessions enable row level security;
alter table public.tags enable row level security;
alter table public.trading_accounts enable row level security;
alter table public.account_commissions enable row level security;
alter table public.account_transactions enable row level security;

-- Instrumentos y sesiones: lectura para el grupo, escritura solo admin
create policy "instruments: leer grupo" on public.instruments
  for select to authenticated using (public.is_active_member());
create policy "instruments: admin escribe" on public.instruments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "trading_sessions: leer grupo" on public.trading_sessions
  for select to authenticated using (public.is_active_member());
create policy "trading_sessions: admin escribe" on public.trading_sessions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Estrategias, setups y etiquetas: cualquier miembro crea; edita el creador o un admin
create policy "strategies: leer grupo" on public.strategies
  for select to authenticated using (public.is_active_member());
create policy "strategies: miembro crea" on public.strategies
  for insert to authenticated
  with check (public.is_active_member() and created_by = (select auth.uid()));
create policy "strategies: creador o admin edita" on public.strategies
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));
create policy "strategies: creador o admin borra" on public.strategies
  for delete to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));

create policy "setups: leer grupo" on public.setups
  for select to authenticated using (public.is_active_member());
create policy "setups: miembro crea" on public.setups
  for insert to authenticated
  with check (public.is_active_member() and created_by = (select auth.uid()));
create policy "setups: creador o admin edita" on public.setups
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));
create policy "setups: creador o admin borra" on public.setups
  for delete to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));

create policy "tags: leer grupo" on public.tags
  for select to authenticated using (public.is_active_member());
create policy "tags: miembro crea" on public.tags
  for insert to authenticated
  with check (public.is_active_member() and created_by = (select auth.uid()));
create policy "tags: creador o admin edita" on public.tags
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));
create policy "tags: creador o admin borra" on public.tags
  for delete to authenticated
  using (public.is_admin() or (public.is_active_member() and created_by = (select auth.uid())));

-- Cuentas: el grupo las ve; el dueño (activo) o un admin las modifica
create policy "trading_accounts: leer grupo" on public.trading_accounts
  for select to authenticated using (public.is_active_member());
create policy "trading_accounts: dueño crea" on public.trading_accounts
  for insert to authenticated
  with check (
    public.is_admin()
    or (public.is_active_member() and owner_id = (select auth.uid()))
  );
create policy "trading_accounts: dueño o admin edita" on public.trading_accounts
  for update to authenticated
  using (public.is_admin() or (public.is_active_member() and owner_id = (select auth.uid())))
  with check (public.is_admin() or (public.is_active_member() and owner_id = (select auth.uid())));
create policy "trading_accounts: dueño o admin borra" on public.trading_accounts
  for delete to authenticated
  using (public.is_admin() or (public.is_active_member() and owner_id = (select auth.uid())));

create policy "account_commissions: leer grupo" on public.account_commissions
  for select to authenticated using (public.is_active_member());
create policy "account_commissions: dueño o admin escribe" on public.account_commissions
  for all to authenticated
  using (public.can_write_account(account_id))
  with check (public.can_write_account(account_id));

create policy "account_transactions: leer grupo" on public.account_transactions
  for select to authenticated using (public.is_active_member());
create policy "account_transactions: dueño o admin escribe" on public.account_transactions
  for all to authenticated
  using (public.can_write_account(account_id))
  with check (public.can_write_account(account_id));
