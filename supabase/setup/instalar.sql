-- =============================================================================
-- TRADELAB · Instalación completa (todas las fases) (generado con npm run db:bundle)
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Solo en un proyecto nuevo y vacío. Si ya aplicaste archivos fase-N, usá los que falten.
-- Incluye: 20261210000100_base_identity.sql, 20261210000200_catalog_accounts.sql, 20261210000300_journal.sql, 20261210000400_storage_grants.sql, 20261210000500_reference_data.sql, 20261211000100_journal_engine.sql, 20261211000200_session_refresh.sql
-- =============================================================================

begin;

-- >>> 20261210000100_base_identity.sql
-- =============================================================================
-- TRADELAB · 0100 · Base: tipos, utilidades, perfiles, invitaciones
-- =============================================================================
-- Reglas generales del esquema:
--   * Todas las fechas/horas se guardan como timestamptz (UTC internamente).
--   * Todo importe monetario es numeric (nunca float).
--   * Lectura compartida: cualquier miembro ACTIVO lee los datos del grupo.
--   * Escritura: solo el dueño del registro o un admin activo.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'member');
create type public.user_status as enum ('pending', 'active', 'disabled');

-- -----------------------------------------------------------------------------
-- Utilidad: updated_at automático
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Utilidad: validar zona horaria IANA
-- -----------------------------------------------------------------------------
create or replace function public.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select tz is not null and exists (
    select 1 from pg_catalog.pg_timezone_names where name = tz
  );
$$;

-- -----------------------------------------------------------------------------
-- Perfiles (1:1 con auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null check (char_length(btrim(full_name)) between 2 and 80),
  username      text not null check (username ~ '^[a-z0-9_]{3,24}$'),
  email         text not null,
  avatar_path   text,
  role          public.user_role   not null default 'member',
  status        public.user_status not null default 'pending',
  timezone      text not null default 'America/Montevideo',
  base_currency char(3) not null default 'USD' check (base_currency ~ '^[A-Z]{3}$'),
  preferences   jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  joined_at     timestamptz not null default now(),
  approved_at   timestamptz,
  approved_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index profiles_username_key on public.profiles (username);
create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_status_idx on public.profiles (status);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Funciones de autorización (usadas por todas las políticas RLS)
-- security definer para poder leer profiles sin recursión de RLS.
-- -----------------------------------------------------------------------------
create or replace function public.is_active_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'active' and p.role = 'admin'
  );
$$;

-- -----------------------------------------------------------------------------
-- Invitaciones / pre-aprobaciones
-- Registro abierto: quien se registra queda "pending" hasta que un admin lo
-- aprueba. Si su email está pre-aprobado acá, queda activo al confirmar el email.
-- -----------------------------------------------------------------------------
create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        public.user_role not null default 'member',
  invited_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at  timestamptz
);

create unique index invitations_open_email_key
  on public.invitations (lower(email))
  where accepted_at is null and revoked_at is null;

-- Aplica una invitación abierta (si existe) a un usuario con email confirmado.
create or replace function public.apply_invitation(p_user_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.invitations%rowtype;
begin
  select * into v_invite
  from public.invitations
  where lower(email) = lower(p_email)
    and accepted_at is null
    and revoked_at is null
  for update;

  if not found then
    return;
  end if;

  update public.profiles
     set role = v_invite.role,
         status = 'active',
         approved_at = now(),
         approved_by = v_invite.invited_by
   where id = p_user_id
     and status = 'pending';

  update public.invitations
     set accepted_at = now(),
         accepted_by = p_user_id
   where id = v_invite.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Alta automática de perfil al registrarse
-- Nunca debe fallar (un error acá rompe el registro con un mensaje críptico),
-- por eso normaliza username/zona horaria en vez de lanzar errores.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_full_name text;
  v_base      text;
  v_username  text;
  v_tz        text;
  v_try       int := 0;
begin
  v_full_name := nullif(btrim(v_meta ->> 'full_name'), '');
  if v_full_name is null or char_length(v_full_name) < 2 then
    v_full_name := split_part(new.email, '@', 1);
  end if;
  if char_length(v_full_name) < 2 then
    v_full_name := 'Trader';
  end if;
  v_full_name := left(v_full_name, 80);

  v_base := lower(coalesce(nullif(btrim(v_meta ->> 'username'), ''), split_part(new.email, '@', 1)));
  v_base := regexp_replace(v_base, '[^a-z0-9_]', '', 'g');
  if char_length(v_base) < 3 then
    v_base := rpad(v_base, 3, '_');
  end if;
  v_base := left(v_base, 19);
  v_username := v_base;

  -- Si el username está tomado, agrega un sufijo numérico (editable después).
  while exists (select 1 from public.profiles where username = v_username) loop
    v_try := v_try + 1;
    v_username := v_base || '_' || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when v_try > 20;
  end loop;

  v_tz := v_meta ->> 'timezone';
  if not public.is_valid_timezone(v_tz) then
    v_tz := 'America/Montevideo';
  end if;

  insert into public.profiles (id, full_name, username, email, timezone)
  values (new.id, v_full_name, v_username, new.email, v_tz);

  if new.email_confirmed_at is not null then
    perform public.apply_invitation(new.id, new.email);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Al confirmar el email (o al cambiarlo) se sincroniza el perfil y se aplican
-- las pre-aprobaciones.
create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;

  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform public.apply_invitation(new.id, new.email);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.handle_auth_user_updated();

-- -----------------------------------------------------------------------------
-- Protección de campos sensibles del perfil
--   * Solo un admin cambia role/status (un miembro no puede auto-promoverse).
--   * email, joined_at y la aprobación los maneja el sistema.
--   * Siempre debe quedar al menos un admin activo.
-- auth.uid() es null en llamadas del sistema (triggers de auth, service role).
-- -----------------------------------------------------------------------------
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if new.id is distinct from old.id then
    raise exception 'No se puede cambiar el id de un perfil' using errcode = '42501';
  end if;

  if v_actor is not null then
    if new.email is distinct from old.email
       or new.joined_at is distinct from old.joined_at
       or new.approved_at is distinct from old.approved_at
       or new.approved_by is distinct from old.approved_by then
      raise exception 'Ese campo lo administra el sistema' using errcode = '42501';
    end if;

    if (new.role is distinct from old.role or new.status is distinct from old.status)
       and not public.is_admin() then
      raise exception 'Solo un administrador puede cambiar roles o estados' using errcode = '42501';
    end if;
  end if;

  -- Registrar la aprobación
  if new.status = 'active' and old.status = 'pending' and new.approved_at is null then
    new.approved_at := now();
    new.approved_by := v_actor;
  end if;

  -- Nunca dejar el grupo sin admin activo
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active')
     and not exists (
       select 1 from public.profiles p
       where p.id <> old.id and p.role = 'admin' and p.status = 'active'
     ) then
    raise exception 'Tiene que quedar al menos un administrador activo' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

create or replace function public.validate_profile()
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

create trigger profiles_validate
  before insert or update of timezone on public.profiles
  for each row execute function public.validate_profile();

create or replace function public.guard_last_admin_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.status = 'active' and not exists (
    select 1 from public.profiles p
    where p.id <> old.id and p.role = 'admin' and p.status = 'active'
  ) then
    raise exception 'No se puede eliminar al último administrador activo' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger profiles_guard_delete
  before delete on public.profiles
  for each row execute function public.guard_last_admin_delete();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.invitations enable row level security;

-- Un pendiente solo se ve a sí mismo; un miembro activo ve a todo el grupo.
create policy "profiles: leer propio o grupo activo"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_active_member());

create policy "profiles: editar propio o admin"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

-- Altas: solo por trigger. Bajas: solo vía API de administración (service role).

create policy "invitations: solo admin"
  on public.invitations for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- >>> 20261210000200_catalog_accounts.sql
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

-- >>> 20261210000300_journal.sql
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

-- >>> 20261210000400_storage_grants.sql
-- =============================================================================
-- TRADELAB · 0400 · Storage (avatares y capturas) y permisos de roles
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Buckets
--   avatars      → público para lectura (rutas con UUID, no adivinables)
--   trade-images → privado; se sirven con URLs firmadas
-- Estructura de rutas: <user_id>/<archivo>  y  <user_id>/<trade_id>/<archivo>
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp']),
  ('trade-images', 'trade-images', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars: subir propio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_member()
  );

create policy "avatars: reemplazar propio" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: borrar propio" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: leer" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars');

create policy "trade-images: leer grupo" on storage.objects
  for select to authenticated
  using (bucket_id = 'trade-images' and public.is_active_member());

create policy "trade-images: subir propio" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'trade-images'
    and public.is_active_member()
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

create policy "trade-images: borrar propio o admin" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'trade-images'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

-- -----------------------------------------------------------------------------
-- Permisos de roles
-- Supabase da permisos amplios por defecto a anon/authenticated. Los cerramos:
--   * anon (no logueado) no toca ninguna tabla.
--   * authenticated opera sobre tablas, siempre filtrado por RLS.
--   * Las funciones internas (triggers, apply_invitation) NO son invocables por
--     RPC. IMPORTANTE: cada función nueva en migraciones futuras debe revocarse
--     igual que acá, porque Supabase las expone por defecto.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_active_member() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_valid_timezone(text) to authenticated;
grant execute on function public.can_write_account(uuid) to authenticated;
grant execute on function public.can_write_trade(uuid) to authenticated;

-- >>> 20261210000500_reference_data.sql
-- =============================================================================
-- TRADELAB · 0500 · Datos de referencia (configuración, NO datos de prueba)
-- Todo es editable por un admin desde Configuración.
-- =============================================================================

-- Especificaciones de contrato CME Group. Comisión por defecto = 0 a propósito:
-- cada broker cobra distinto, hay que configurarla por instrumento o por cuenta.
insert into public.instruments
  (symbol, name, exchange, asset_class, tick_size, point_value, contract_size, contract_unit, is_micro)
values
  ('ES',  'E-mini S&P 500',          'CME',   'index',  0.25,  50,    50,    'USD × índice', false),
  ('MES', 'Micro E-mini S&P 500',    'CME',   'index',  0.25,  5,     5,     'USD × índice', true),
  ('NQ',  'E-mini Nasdaq-100',       'CME',   'index',  0.25,  20,    20,    'USD × índice', false),
  ('MNQ', 'Micro E-mini Nasdaq-100', 'CME',   'index',  0.25,  2,     2,     'USD × índice', true),
  ('YM',  'E-mini Dow ($5)',         'CBOT',  'index',  1,     5,     5,     'USD × índice', false),
  ('MYM', 'Micro E-mini Dow',        'CBOT',  'index',  1,     0.5,   0.5,   'USD × índice', true),
  ('RTY', 'E-mini Russell 2000',     'CME',   'index',  0.1,   50,    50,    'USD × índice', false),
  ('M2K', 'Micro E-mini Russell 2000','CME',  'index',  0.1,   5,     5,     'USD × índice', true),
  ('CL',  'Crude Oil (WTI)',         'NYMEX', 'energy', 0.01,  1000,  1000,  'barriles',     false),
  ('GC',  'Gold',                    'COMEX', 'metal',  0.1,   100,   100,   'onzas troy',   false)
on conflict do nothing;

-- Sesiones en hora de Nueva York (se ajustan solas al horario de verano de EE.UU.).
-- Cubren el día de trading completo; 17:00–18:00 NY es la pausa diaria de CME.
insert into public.trading_sessions (name, timezone, start_time, end_time, color, sort_order)
values
  ('Asia',        'America/New_York', '18:00', '02:00', '#8B7CF6', 1),
  ('Londres',     'America/New_York', '02:00', '08:00', '#38BDF8', 2),
  ('New York AM', 'America/New_York', '08:00', '12:00', '#F5B544', 3),
  ('New York PM', 'America/New_York', '12:00', '17:00', '#F472B6', 4)
on conflict do nothing;

-- Estrategias sugeridas en el documento de requerimientos
insert into public.strategies (name, color)
values
  ('ICT',             '#F5B544'),
  ('SMC',             '#38BDF8'),
  ('FVG',             '#8B7CF6'),
  ('IFVG',            '#A78BFA'),
  ('Liquidity Sweep', '#F472B6'),
  ('Breakout',        '#34D399'),
  ('Momentum',        '#22D3EE'),
  ('Reversal',        '#FB923C')
on conflict do nothing;

-- Condiciones de setup para comparar resultados (presente / ausente)
insert into public.tags (name, kind)
values
  ('Liquidity Sweep',   'condition'),
  ('MSS',               'condition'),
  ('FVG',               'condition'),
  ('IFVG',              'condition'),
  ('Premium / Discount','condition'),
  ('HTF Bias alineado', 'condition'),
  ('PDH / PDL',         'condition'),
  ('EQH / EQL',         'condition'),
  ('Asia High / Low',   'condition'),
  ('NY Session',        'condition')
on conflict do nothing;

-- >>> 20261211000100_journal_engine.sql
-- =============================================================================
-- TRADELAB · 1100 · Motor de cálculo del journal (Fase 2)
-- =============================================================================
-- Reglas: docs/ARQUITECTURA.md §4 y decisiones D14–D20.
--
--   * Los campos de resumen de trades se derivan SIEMPRE de sus ejecuciones,
--     con numeric de PostgreSQL. Los recalcula recalculate_trade() desde
--     triggers; el cliente no puede escribirlos (permisos por columna).
--   * Comisiones: se resuelven al cargar el fill (la del broker → la de la cuenta
--     para ese instrumento → la default del instrumento) y quedan guardadas en
--     el fill. Cambiar la tarifa después no reescribe la historia (D14);
--     reapply_commissions() las vuelve a aplicar a pedido.
--   * Una operación va de posición plana a posición plana: una salida no puede
--     superar la posición abierta (no se da vuelta de long a short) y, una vez
--     plana, no admite más fills. Se valida al final de la transacción, así se
--     pueden editar varios fills a la vez.
--   * El espejo en TypeScript (src/lib/journal/engine.ts) implementa lo mismo y
--     los dos se prueban con los mismos casos (tests/fixtures/trade-cases.ts).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Origen de la comisión de cada fill
-- -----------------------------------------------------------------------------
create type public.commission_source as enum ('fill', 'account', 'instrument');

alter table public.executions
  add column commission_source public.commission_source not null default 'fill';

-- Sin default: commission null al cargar = "resolvela vos". El NOT NULL se
-- verifica después del trigger BEFORE, que la completa.
alter table public.executions alter column commission drop default;

-- Tarifa por lado y por contrato que corresponde a una operación
create or replace function public.commission_rate_for_trade(p_trade_id uuid)
returns table (rate numeric, source public.commission_source)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(ac.commission_per_side, i.default_commission_per_side),
         case when ac.commission_per_side is not null then 'account' else 'instrument' end::public.commission_source
  from public.trades t
  join public.instruments i on i.id = t.instrument_id
  left join public.account_commissions ac
    on ac.account_id = t.account_id and ac.instrument_id = t.instrument_id
  where t.id = p_trade_id;
$$;

create or replace function public.resolve_execution_commission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rate numeric;
  v_source public.commission_source;
begin
  if tg_op = 'UPDATE' and new.commission is not null then
    if new.commission is distinct from old.commission then
      -- El usuario (o el broker) cargó un valor: manda ese
      new.commission_source := 'fill';
      return new;
    end if;
    if old.commission_source = 'fill' then
      new.commission_source := 'fill';
      return new;
    end if;
    -- Comisión automática sin cambios explícitos: se re-resuelve si cambió la
    -- cuenta; si solo cambió la cantidad, se mantiene la tarifa guardada.
    if new.account_id is distinct from old.account_id then
      new.commission := null;
    elsif new.quantity is distinct from old.quantity then
      new.commission := round(old.commission / old.quantity * new.quantity, 6);
      new.commission_source := old.commission_source;
      return new;
    else
      new.commission_source := old.commission_source;
      return new;
    end if;
  end if;

  if new.commission is null then
    select r.rate, r.source into v_rate, v_source from public.commission_rate_for_trade(new.trade_id) r;
    new.commission := coalesce(v_rate, 0) * new.quantity;
    new.commission_source := coalesce(v_source, 'instrument');
  else
    new.commission_source := 'fill';
  end if;
  return new;
end;
$$;

create trigger executions_resolve_commission
  before insert or update on public.executions
  for each row execute function public.resolve_execution_commission();

-- -----------------------------------------------------------------------------
-- Día de trading CME y sesión
-- -----------------------------------------------------------------------------
-- CME cierra 17:00 y reabre 18:00 hora de NY: lo operado desde las 18:00
-- cuenta para el día siguiente (domingo 18:00 → lunes). Sumar 6 horas a la
-- hora de NY y tomar la fecha da exactamente eso. Sin feriados.
create or replace function public.cme_trading_day(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select ((p_at at time zone 'America/New_York') + interval '6 hours')::date;
$$;

-- Sesión activa que contiene un instante (en la zona de cada sesión)
create or replace function public.session_for(p_at timestamptz)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.trading_sessions s
  cross join lateral (select (p_at at time zone s.timezone)::time as t) lt
  where s.is_active
    and case
          when s.start_time < s.end_time then lt.t >= s.start_time and lt.t < s.end_time
          else lt.t >= s.start_time or lt.t < s.end_time
        end
  order by s.sort_order, s.name
  limit 1;
$$;

-- -----------------------------------------------------------------------------
-- Recálculo de una operación
-- -----------------------------------------------------------------------------
create or replace function public.recalculate_trade(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t            public.trades%rowtype;
  v_tick       numeric;
  v_point      numeric;
  v_entry_side public.execution_side;
  v_sign       numeric;
  e            record;
  v_pos        integer := 0;
  v_max_pos    integer := 0;
  v_entry_qty  integer := 0;
  v_exit_qty   integer := 0;
  v_entry_val  numeric := 0;
  v_exit_val   numeric := 0;
  v_avg_cost   numeric;           -- precio promedio de la posición abierta
  v_realized   numeric := 0;      -- puntos × contratos realizados (costo promedio)
  v_closed_qty integer := 0;      -- contratos efectivamente cerrados
  v_comm       numeric := 0;
  v_fees       numeric := 0;
  v_first_at   timestamptz;
  v_last_at    timestamptz;
  v_closed     boolean;
  v_avg_entry  numeric;
  v_avg_exit   numeric;
  v_gross      numeric;
  v_net        numeric;
  v_points     numeric;
  v_risk       numeric;
  v_r          numeric;
  v_close_qty  integer;
begin
  select * into t from public.trades where id = p_trade_id;
  if not found then
    return;  -- borrada en cascada
  end if;

  select tick_size, point_value into v_tick, v_point from public.instruments where id = t.instrument_id;
  v_entry_side := case t.direction when 'long' then 'buy' else 'sell' end;
  v_sign := case t.direction when 'long' then 1 else -1 end;

  for e in
    select side, quantity, price, executed_at, commission, fees
    from public.executions
    where trade_id = p_trade_id
    order by executed_at, (side = v_entry_side) desc, created_at, id
  loop
    v_first_at := coalesce(v_first_at, e.executed_at);
    v_last_at := e.executed_at;
    v_comm := v_comm + e.commission;
    v_fees := v_fees + e.fees;

    if e.side = v_entry_side then
      v_avg_cost := case
        when v_pos <= 0 or v_avg_cost is null then e.price
        else (v_avg_cost * v_pos + e.price * e.quantity) / (v_pos + e.quantity)
      end;
      v_pos := v_pos + e.quantity;
      v_entry_qty := v_entry_qty + e.quantity;
      v_entry_val := v_entry_val + e.price * e.quantity;
      v_max_pos := greatest(v_max_pos, v_pos);
    else
      -- Solo la parte que cierra posición abierta genera P&L (lo inválido lo
      -- rechaza la validación al final de la transacción)
      v_close_qty := least(e.quantity, greatest(v_pos, 0));
      if v_close_qty > 0 then
        v_realized := v_realized + (e.price - v_avg_cost) * v_close_qty * v_sign;
        v_closed_qty := v_closed_qty + v_close_qty;
      end if;
      v_pos := v_pos - e.quantity;
      v_exit_qty := v_exit_qty + e.quantity;
      v_exit_val := v_exit_val + e.price * e.quantity;
    end if;
  end loop;

  -- Cerrada = volvió a plana y cada salida cerró posición abierta. Una secuencia
  -- inválida queda "abierta" un instante: la rechaza la validación diferida.
  v_closed := v_entry_qty > 0 and v_pos = 0 and v_closed_qty = v_exit_qty;

  -- Cerrada: fórmula exacta Σ(ventas) − Σ(compras), sin divisiones
  if v_closed then
    v_realized := (v_exit_val - v_entry_val) * v_sign;
  end if;

  v_avg_entry := case when v_entry_qty > 0 then v_entry_val / v_entry_qty end;
  v_avg_exit := case when v_exit_qty > 0 then v_exit_val / v_exit_qty end;

  if v_closed_qty > 0 then
    v_gross := v_realized * v_point;
    v_points := v_realized / v_closed_qty;  -- puntos por contrato
    v_net := v_gross - v_comm - v_fees;
  end if;

  -- Riesgo: el cargado a mano o |entrada − stop| × multiplicador × posición máxima
  v_risk := coalesce(
    t.initial_risk,
    case when t.planned_stop is not null and v_avg_entry is not null
         then abs(v_avg_entry - t.planned_stop) * v_point * v_max_pos end
  );
  if v_risk = 0 then
    v_risk := null;
  end if;
  if v_closed and v_risk is not null then
    v_r := v_net / v_risk;
  end if;

  update public.trades set
    status           = case when v_closed then 'closed' else 'open' end::public.trade_status,
    opened_at        = v_first_at,
    closed_at        = case when v_closed then v_last_at end,
    trading_day      = public.cme_trading_day(case when v_closed then v_last_at else v_first_at end),
    entry_qty        = v_entry_qty,
    exit_qty         = v_exit_qty,
    max_position     = v_max_pos,
    avg_entry_price  = v_avg_entry,
    avg_exit_price   = v_avg_exit,
    points           = v_points,
    ticks            = v_points / v_tick,
    gross_pnl        = v_gross,
    commissions      = v_comm,
    fees             = v_fees,
    net_pnl          = v_net,
    risk_amount      = v_risk,
    r_multiple       = v_r,
    outcome          = case
                         when not v_closed then null
                         when v_net > 0 then 'win'
                         when v_net < 0 then 'loss'
                         else 'breakeven'
                       end::public.trade_outcome,
    duration_seconds = case when v_closed then extract(epoch from (v_last_at - v_first_at))::integer end,
    session_id       = case when t.session_is_manual then t.session_id
                            when v_first_at is null then null
                            else public.session_for(v_first_at) end
  where id = p_trade_id;
end;
$$;

-- Recalcular cuando cambian los fills
create or replace function public.executions_recalculate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.recalculate_trade(old.trade_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.trade_id is distinct from old.trade_id) then
    perform public.recalculate_trade(new.trade_id);
  end if;
  return null;
end;
$$;

create trigger executions_recalculate
  after insert or update or delete on public.executions
  for each row execute function public.executions_recalculate();

-- Recalcular cuando cambia algo de la operación que entra en el cálculo
create or replace function public.trades_recalculate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.instrument_id is distinct from old.instrument_id then
    -- Las comisiones automáticas dependen del instrumento: se re-resuelven
    -- (cada fill dispara su propio recálculo)
    update public.executions set commission = null
    where trade_id = new.id and commission_source <> 'fill';
  end if;
  perform public.recalculate_trade(new.id);
  return null;
end;
$$;

create trigger trades_recalculate
  after update of direction, instrument_id, planned_stop, initial_risk, session_is_manual, session_id on public.trades
  for each row
  when (
    new.direction is distinct from old.direction
    or new.instrument_id is distinct from old.instrument_id
    or new.planned_stop is distinct from old.planned_stop
    or new.initial_risk is distinct from old.initial_risk
    or new.session_is_manual is distinct from old.session_is_manual
    or (not new.session_is_manual and new.session_id is distinct from old.session_id)
  )
  execute function public.trades_recalculate();

-- Si un admin corrige tick o multiplicador, se recalcula todo lo de ese instrumento (D15)
create or replace function public.instruments_recalculate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in select id from public.trades where instrument_id = new.id loop
    perform public.recalculate_trade(v_id);
  end loop;
  return null;
end;
$$;

create trigger instruments_recalculate
  after update of tick_size, point_value on public.instruments
  for each row
  when (new.tick_size is distinct from old.tick_size or new.point_value is distinct from old.point_value)
  execute function public.instruments_recalculate();

-- -----------------------------------------------------------------------------
-- Validación de la secuencia de fills (al final de la transacción)
-- -----------------------------------------------------------------------------
create or replace function public.validate_trade_executions(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_direction  public.trade_direction;
  v_entry_side public.execution_side;
  v_pos        integer := 0;
  v_flat       boolean := false;
  e            record;
begin
  select direction into v_direction from public.trades where id = p_trade_id;
  if not found then
    return;
  end if;
  v_entry_side := case v_direction when 'long' then 'buy' else 'sell' end;

  for e in
    select side, quantity from public.executions
    where trade_id = p_trade_id
    order by executed_at, (side = v_entry_side) desc, created_at, id
  loop
    if v_flat then
      raise exception 'La posición ya había vuelto a cero: cargá los fills siguientes como otra operación'
        using errcode = '23514';
    end if;
    if e.side = v_entry_side then
      v_pos := v_pos + e.quantity;
    else
      v_pos := v_pos - e.quantity;
      if v_pos < 0 then
        raise exception 'Las salidas superan la posición abierta: una operación no puede dar vuelta de % a %',
          case v_direction when 'long' then 'long' else 'short' end,
          case v_direction when 'long' then 'short' else 'long' end
          using errcode = '23514';
      end if;
      v_flat := v_pos = 0;
    end if;
  end loop;
end;
$$;

create or replace function public.executions_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.validate_trade_executions(old.trade_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.validate_trade_executions(new.trade_id);
  end if;
  return null;
end;
$$;

create constraint trigger executions_validate
  after insert or update or delete on public.executions
  deferrable initially deferred
  for each row execute function public.executions_validate();

create or replace function public.trades_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.validate_trade_executions(new.id);
  return null;
end;
$$;

create constraint trigger trades_validate
  after update of direction on public.trades
  deferrable initially deferred
  for each row execute function public.trades_validate();

-- -----------------------------------------------------------------------------
-- Los campos derivados no los escribe el cliente (permisos por columna)
-- -----------------------------------------------------------------------------
revoke insert, update on public.trades from authenticated;
grant insert (
  id, user_id, account_id, instrument_id, contract_code, direction,
  strategy_id, setup_id, session_id, session_is_manual, timeframe,
  planned_stop, planned_target, initial_risk, slippage,
  source, import_id, external_id
) on public.trades to authenticated;
grant update (
  user_id, account_id, instrument_id, contract_code, direction,
  strategy_id, setup_id, session_id, session_is_manual, timeframe,
  planned_stop, planned_target, initial_risk, slippage
) on public.trades to authenticated;

-- -----------------------------------------------------------------------------
-- Guardado atómico de una operación desde el formulario
-- -----------------------------------------------------------------------------
-- security invoker: corre con los permisos del usuario, así RLS y los permisos
-- por columna siguen aplicando. Todo (operación, fills, review, etiquetas) va
-- en una sola transacción.
--
-- p jsonb:
--   id?               uuid de la operación (editar) o null (crear)
--   account_id, instrument_id, direction, contract_code?, strategy_id?,
--   setup_id?, session_id?, session_is_manual, timeframe?, planned_stop?,
--   planned_target?, initial_risk?, slippage?
--   executions: [{ id?, side, quantity, price, executed_at, commission?, fees? }]
--               commission null = automática
--   review:     { emotion_before?, …, notes? } | null
--   tag_ids:    [uuid]
create or replace function public.save_trade(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id         uuid := nullif(p ->> 'id', '')::uuid;
  v_account    uuid := (p ->> 'account_id')::uuid;
  v_owner      uuid;
  v_active     boolean;
  v_exec       jsonb;
  v_exec_ids   uuid[] := '{}';
  v_exec_id    uuid;
  v_review     jsonb := p -> 'review';
begin
  if jsonb_typeof(p -> 'executions') is distinct from 'array' or jsonb_array_length(p -> 'executions') = 0 then
    raise exception 'Cargá al menos una ejecución' using errcode = '23514';
  end if;

  select owner_id, is_active into v_owner, v_active from public.trading_accounts where id = v_account;
  if v_owner is null then
    raise exception 'La cuenta no existe o no tenés acceso' using errcode = '23514';
  end if;

  if v_id is null then
    if not v_active then
      raise exception 'La cuenta está archivada: reactivala para cargar operaciones' using errcode = '23514';
    end if;
    insert into public.trades (
      user_id, account_id, instrument_id, contract_code, direction, strategy_id, setup_id,
      session_id, session_is_manual, timeframe, planned_stop, planned_target, initial_risk, slippage
    ) values (
      v_owner, v_account, (p ->> 'instrument_id')::uuid, nullif(p ->> 'contract_code', ''),
      (p ->> 'direction')::public.trade_direction,
      nullif(p ->> 'strategy_id', '')::uuid, nullif(p ->> 'setup_id', '')::uuid,
      nullif(p ->> 'session_id', '')::uuid, coalesce((p ->> 'session_is_manual')::boolean, false),
      nullif(p ->> 'timeframe', ''),
      nullif(p ->> 'planned_stop', '')::numeric, nullif(p ->> 'planned_target', '')::numeric,
      nullif(p ->> 'initial_risk', '')::numeric, nullif(p ->> 'slippage', '')::numeric
    )
    returning id into v_id;
  else
    update public.trades set
      user_id           = v_owner,
      account_id        = v_account,
      instrument_id     = (p ->> 'instrument_id')::uuid,
      contract_code     = nullif(p ->> 'contract_code', ''),
      direction         = (p ->> 'direction')::public.trade_direction,
      strategy_id       = nullif(p ->> 'strategy_id', '')::uuid,
      setup_id          = nullif(p ->> 'setup_id', '')::uuid,
      session_id        = nullif(p ->> 'session_id', '')::uuid,
      session_is_manual = coalesce((p ->> 'session_is_manual')::boolean, false),
      timeframe         = nullif(p ->> 'timeframe', ''),
      planned_stop      = nullif(p ->> 'planned_stop', '')::numeric,
      planned_target    = nullif(p ->> 'planned_target', '')::numeric,
      initial_risk      = nullif(p ->> 'initial_risk', '')::numeric,
      slippage          = nullif(p ->> 'slippage', '')::numeric
    where id = v_id;
    if not found then
      raise exception 'No tenés permiso para editar esta operación' using errcode = '42501';
    end if;
  end if;

  -- Fills: se actualizan los que vienen con id, se crean los nuevos y se
  -- borran los que ya no están
  for v_exec in select * from jsonb_array_elements(p -> 'executions') loop
    v_exec_id := nullif(v_exec ->> 'id', '')::uuid;
    if v_exec_id is not null then
      update public.executions x set
        side        = (v_exec ->> 'side')::public.execution_side,
        quantity    = (v_exec ->> 'quantity')::integer,
        price       = (v_exec ->> 'price')::numeric,
        executed_at = (v_exec ->> 'executed_at')::timestamptz,
        fees        = coalesce(nullif(v_exec ->> 'fees', '')::numeric, 0),
        -- Vacía: si era del broker se vuelve automática; si ya era automática,
        -- se conserva la tarifa guardada (el trigger la escala a la cantidad)
        commission  = case
                        when nullif(v_exec ->> 'commission', '') is not null then (v_exec ->> 'commission')::numeric
                        when x.commission_source = 'fill' then null
                        else x.commission
                      end
      where x.id = v_exec_id and x.trade_id = v_id;
      if not found then
        v_exec_id := null;
      end if;
    end if;
    if v_exec_id is null then
      insert into public.executions (trade_id, side, quantity, price, executed_at, commission, fees)
      values (
        v_id,
        (v_exec ->> 'side')::public.execution_side,
        (v_exec ->> 'quantity')::integer,
        (v_exec ->> 'price')::numeric,
        (v_exec ->> 'executed_at')::timestamptz,
        nullif(v_exec ->> 'commission', '')::numeric,
        coalesce(nullif(v_exec ->> 'fees', '')::numeric, 0)
      )
      returning id into v_exec_id;
    end if;
    v_exec_ids := v_exec_ids || v_exec_id;
  end loop;

  delete from public.executions where trade_id = v_id and id <> all (v_exec_ids);

  -- Review y psicología
  if v_review is not null and jsonb_typeof(v_review) = 'object' then
    insert into public.trade_reviews (
      trade_id, emotion_before, emotion_during, emotion_after, confidence,
      followed_plan, moved_stop, closed_early, fomo, revenge_trade,
      entry_reason, setup_rationale, exit_reason, mistakes, lessons, notes
    ) values (
      v_id,
      nullif(v_review ->> 'emotion_before', '')::public.emotion_state,
      nullif(v_review ->> 'emotion_during', '')::public.emotion_state,
      nullif(v_review ->> 'emotion_after', '')::public.emotion_state,
      nullif(v_review ->> 'confidence', '')::smallint,
      (v_review ->> 'followed_plan')::boolean,
      (v_review ->> 'moved_stop')::boolean,
      (v_review ->> 'closed_early')::boolean,
      (v_review ->> 'fomo')::boolean,
      (v_review ->> 'revenge_trade')::boolean,
      nullif(v_review ->> 'entry_reason', ''),
      nullif(v_review ->> 'setup_rationale', ''),
      nullif(v_review ->> 'exit_reason', ''),
      nullif(v_review ->> 'mistakes', ''),
      nullif(v_review ->> 'lessons', ''),
      nullif(v_review ->> 'notes', '')
    )
    on conflict (trade_id) do update set
      emotion_before  = excluded.emotion_before,
      emotion_during  = excluded.emotion_during,
      emotion_after   = excluded.emotion_after,
      confidence      = excluded.confidence,
      followed_plan   = excluded.followed_plan,
      moved_stop      = excluded.moved_stop,
      closed_early    = excluded.closed_early,
      fomo            = excluded.fomo,
      revenge_trade   = excluded.revenge_trade,
      entry_reason    = excluded.entry_reason,
      setup_rationale = excluded.setup_rationale,
      exit_reason     = excluded.exit_reason,
      mistakes        = excluded.mistakes,
      lessons         = excluded.lessons,
      notes           = excluded.notes;
  end if;

  -- Etiquetas
  if jsonb_typeof(p -> 'tag_ids') = 'array' then
    delete from public.trade_tags
    where trade_id = v_id
      and tag_id not in (select (jsonb_array_elements_text(p -> 'tag_ids'))::uuid);
    insert into public.trade_tags (trade_id, tag_id)
    select v_id, (x)::uuid from jsonb_array_elements_text(p -> 'tag_ids') x
    on conflict do nothing;
  end if;

  return v_id;
end;
$$;

-- Vuelve a aplicar la tarifa vigente a los fills con comisión automática de
-- una cuenta (después de cargar o corregir las comisiones de la cuenta).
-- security invoker: solo toca lo que RLS deja tocar.
create or replace function public.reapply_commissions(p_account_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.executions set commission = null
  where account_id = p_account_id and commission_source <> 'fill';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Permisos de funciones: internas revocadas; invocables solo por authenticated
-- -----------------------------------------------------------------------------
revoke execute on function public.commission_rate_for_trade(uuid) from public, anon, authenticated;
revoke execute on function public.resolve_execution_commission() from public, anon, authenticated;
revoke execute on function public.cme_trading_day(timestamptz) from public, anon, authenticated;
revoke execute on function public.session_for(timestamptz) from public, anon, authenticated;
revoke execute on function public.recalculate_trade(uuid) from public, anon, authenticated;
revoke execute on function public.executions_recalculate() from public, anon, authenticated;
revoke execute on function public.trades_recalculate() from public, anon, authenticated;
revoke execute on function public.instruments_recalculate() from public, anon, authenticated;
revoke execute on function public.validate_trade_executions(uuid) from public, anon, authenticated;
revoke execute on function public.executions_validate() from public, anon, authenticated;
revoke execute on function public.trades_validate() from public, anon, authenticated;
revoke execute on function public.save_trade(jsonb) from public, anon, authenticated;
revoke execute on function public.reapply_commissions(uuid) from public, anon, authenticated;
grant execute on function public.save_trade(jsonb) to authenticated;
grant execute on function public.reapply_commissions(uuid) to authenticated;

-- >>> 20261211000200_session_refresh.sql
-- =============================================================================
-- TRADELAB · Fase 2: sesiones editables
--
-- Cuando un admin crea, edita, desactiva o borra una sesión, las operaciones
-- con sesión automática se reasignan según la hora de su primera entrada.
-- Las elegidas a mano (session_is_manual) no se tocan; si se borra su sesión
-- quedan sin sesión (on delete set null) y siguen marcadas como manuales.
-- =============================================================================

create or replace function public.refresh_auto_sessions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.trades t
  set session_id = s.new_id
  from (
    select id, public.session_for(opened_at) as new_id
    from public.trades
    where not session_is_manual and opened_at is not null
  ) s
  where t.id = s.id
    and t.session_id is distinct from s.new_id;
  return null;
end;
$$;

create trigger trading_sessions_refresh_trades
  after insert or update or delete on public.trading_sessions
  for each statement execute function public.refresh_auto_sessions();

revoke execute on function public.refresh_auto_sessions() from public, anon, authenticated;

commit;
