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
