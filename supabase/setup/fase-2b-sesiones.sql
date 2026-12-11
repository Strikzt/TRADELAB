-- =============================================================================
-- TRADELAB · Fase 2b: sesiones editables (generado con npm run db:bundle)
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Se ejecuta una sola vez, después de fase-2.sql.
-- Incluye: 20261211000200_session_refresh.sql
-- =============================================================================

begin;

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
