-- =============================================================================
-- TRADELAB · Fase 2: journal (motor de cálculo) (generado con npm run db:bundle)
-- Pegar TODO este archivo en Supabase → SQL Editor → New query → Run.
-- Se ejecuta una sola vez, después de fase-1.sql.
-- Incluye: 20261211000100_journal_engine.sql
-- =============================================================================

begin;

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

commit;
