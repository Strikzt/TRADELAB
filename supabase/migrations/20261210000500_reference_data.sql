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
