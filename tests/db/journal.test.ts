/**
 * Motor de cálculo del journal en PostgreSQL (migración 1100): resultados de
 * los casos compartidos, validación de la secuencia de fills, comisiones,
 * recálculos y permisos.
 *
 *   npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { startDb, type Q, type TestDb } from "./harness";
import {
  INVALID_CASES,
  SCALES,
  TRADE_CASES,
  TRADING_DAY_CASES,
  type CaseExecution,
  type Symbol,
} from "../fixtures/trade-cases";

let tdb: TestDb;
const q: Q = (sql, params) => tdb.q(sql, params);

const ids = {
  admin: "10000000-0000-4000-8000-000000000001",
  bob: "10000000-0000-4000-8000-000000000002",
  carol: "10000000-0000-4000-8000-000000000003",
};

let bobAccount: string;
let bobArchived: string;
const instrument: Record<string, string> = {};

const num = (v: unknown, scale: number) => (v === null || v === undefined ? null : new Decimal(String(v)).toFixed(scale));

function toPayloadExecutions(executions: CaseExecution[]) {
  return executions.map((e) => ({
    side: e.side,
    quantity: e.quantity,
    price: e.price,
    executed_at: e.at,
    commission: e.commission ?? null,
    fees: e.fees ?? null,
  }));
}

async function saveTrade(uid: string, payload: Record<string, unknown>): Promise<string> {
  return tdb.as(uid, async (q) => {
    const { rows } = await q("select public.save_trade($1::jsonb) as id", [JSON.stringify(payload)]);
    return rows[0].id as string;
  });
}

async function trade(id: string) {
  const { rows } = await q("select * from public.trades where id = $1", [id]);
  return rows[0]!;
}

async function setRate(symbol: Symbol, rate: string | undefined) {
  await q("delete from public.account_commissions where account_id = $1 and instrument_id = $2", [
    bobAccount,
    instrument[symbol],
  ]);
  if (rate !== undefined) {
    await q(
      "insert into public.account_commissions (account_id, instrument_id, commission_per_side) values ($1, $2, $3)",
      [bobAccount, instrument[symbol], rate],
    );
  }
}

beforeAll(async () => {
  tdb = await startDb();
  await q("insert into public.invitations (email, role) values ('admin@tradelab.test', 'admin'), ('bob@tradelab.test', 'member'), ('carol@tradelab.test', 'member')");
  await tdb.signUp(ids.admin, "admin@tradelab.test", { full_name: "Admin", username: "admin" });
  await tdb.signUp(ids.bob, "bob@tradelab.test", { full_name: "Bob", username: "bob" });
  await tdb.signUp(ids.carol, "carol@tradelab.test", { full_name: "Carol", username: "carol" });

  const { rows: inst } = await q("select id, symbol from public.instruments");
  for (const r of inst) instrument[r.symbol as string] = r.id as string;

  bobAccount = await tdb.as(ids.bob, async (q) => {
    const { rows } = await q("insert into public.trading_accounts (owner_id, name) values ($1, 'Cuenta Bob') returning id", [ids.bob]);
    return rows[0].id as string;
  });
  bobArchived = await tdb.as(ids.bob, async (q) => {
    const { rows } = await q(
      "insert into public.trading_accounts (owner_id, name, is_active) values ($1, 'Vieja', false) returning id",
      [ids.bob],
    );
    return rows[0].id as string;
  });
}, 120_000);

afterAll(async () => {
  await tdb?.stop();
});

describe("motor de cálculo: casos compartidos con el espejo TypeScript", () => {
  for (const c of TRADE_CASES) {
    it(c.name, async () => {
      await setRate(c.symbol, c.commissionPerSide);
      const id = await saveTrade(ids.bob, {
        account_id: bobAccount,
        instrument_id: instrument[c.symbol],
        direction: c.direction,
        planned_stop: c.plannedStop ?? null,
        initial_risk: c.initialRisk ?? null,
        executions: toPayloadExecutions(c.executions),
      });
      const t = await trade(id);
      const e = c.expected;

      expect({
        status: t.status,
        entryQty: t.entry_qty,
        exitQty: t.exit_qty,
        maxPosition: t.max_position,
        avgEntryPrice: num(t.avg_entry_price, SCALES.avgEntryPrice),
        avgExitPrice: num(t.avg_exit_price, SCALES.avgExitPrice),
        points: num(t.points, SCALES.points),
        ticks: num(t.ticks, SCALES.ticks),
        grossPnl: num(t.gross_pnl, SCALES.grossPnl),
        commissions: num(t.commissions, SCALES.commissions),
        fees: num(t.fees, SCALES.fees),
        netPnl: num(t.net_pnl, SCALES.netPnl),
        riskAmount: num(t.risk_amount, SCALES.riskAmount),
        rMultiple: num(t.r_multiple, SCALES.rMultiple),
        outcome: t.outcome,
        tradingDay: t.trading_day ? (t.trading_day as Date).toISOString().slice(0, 10) : null,
        durationSeconds: t.duration_seconds,
      }).toEqual({
        status: e.status,
        entryQty: e.entryQty,
        exitQty: e.exitQty,
        maxPosition: e.maxPosition,
        avgEntryPrice: num(e.avgEntryPrice, SCALES.avgEntryPrice),
        avgExitPrice: num(e.avgExitPrice, SCALES.avgExitPrice),
        points: num(e.points, SCALES.points),
        ticks: num(e.ticks, SCALES.ticks),
        grossPnl: num(e.grossPnl, SCALES.grossPnl),
        commissions: num(e.commissions, SCALES.commissions),
        fees: num(e.fees, SCALES.fees),
        netPnl: num(e.netPnl, SCALES.netPnl),
        riskAmount: num(e.riskAmount, SCALES.riskAmount),
        rMultiple: num(e.rMultiple, SCALES.rMultiple),
        outcome: e.outcome,
        tradingDay: e.tradingDay,
        durationSeconds: e.durationSeconds,
      });

      // Coherencia de fechas
      expect((t.opened_at as Date).toISOString()).toBe(new Date(c.executions[0]!.at).toISOString());
      if (e.status === "closed") {
        expect((t.closed_at as Date).toISOString()).toBe(new Date(c.executions.at(-1)!.at).toISOString());
      } else {
        expect(t.closed_at).toBeNull();
      }
    });
  }
});

describe("validación de la secuencia de fills", () => {
  for (const c of INVALID_CASES) {
    it(`rechaza: ${c.name}`, async () => {
      await expect(
        saveTrade(ids.bob, {
          account_id: bobAccount,
          instrument_id: instrument[c.symbol],
          direction: c.direction,
          executions: toPayloadExecutions(c.executions),
        }),
      ).rejects.toThrow(c.error);
    });
  }

  it("también rechaza la secuencia inválida cargada fill por fill (al confirmar la transacción)", async () => {
    await expect(
      tdb.as(ids.bob, async (q) => {
        const { rows } = await q(
          "insert into public.trades (user_id, account_id, instrument_id, direction) values ($1, $2, $3, 'long') returning id",
          [ids.bob, bobAccount, instrument.NQ],
        );
        await q(
          "insert into public.executions (trade_id, side, quantity, price, executed_at) values ($1, 'buy', 1, 21000, '2026-03-10T14:00:00Z'), ($1, 'sell', 3, 21010, '2026-03-10T14:05:00Z')",
          [rows[0].id],
        );
      }),
    ).rejects.toThrow(/superan la posición abierta/);
  });

  it("exige al menos una ejecución", async () => {
    await expect(
      saveTrade(ids.bob, { account_id: bobAccount, instrument_id: instrument.NQ, direction: "long", executions: [] }),
    ).rejects.toThrow(/al menos una ejecución/);
  });

  it("a igual hora, la entrada va antes que la salida", async () => {
    const id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-03-10T14:00:00Z" },
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-03-10T14:00:00Z" },
      ],
    });
    expect(num((await trade(id)).net_pnl, 2)).toBe("200.00");
  });
});

describe("día de trading y sesión", () => {
  for (const c of TRADING_DAY_CASES) {
    it(`${c.at} → ${c.day} (${c.why})`, async () => {
      const { rows } = await q("select public.cme_trading_day($1)::text as day", [c.at]);
      expect(rows[0].day).toBe(c.day);
    });
  }

  it("asigna la sesión por la hora de entrada en Nueva York, también con horario de verano", async () => {
    const cases: [string, string][] = [
      ["2026-01-15T14:30:00Z", "New York AM"], // 09:30 EST
      ["2026-07-15T13:30:00Z", "New York AM"], // 09:30 EDT
      ["2026-01-15T03:00:00Z", "Asia"], // 22:00 EST (cruza la medianoche)
      ["2026-01-15T07:30:00Z", "Londres"], // 02:30 EST
      ["2026-01-15T19:00:00Z", "New York PM"], // 14:00 EST
    ];
    for (const [at, name] of cases) {
      const { rows } = await q(
        "select s.name from public.trading_sessions s where s.id = public.session_for($1)",
        [at],
      );
      expect(rows[0]?.name, at).toBe(name);
    }
  });

  it("la sesión elegida a mano no se pisa", async () => {
    const { rows } = await q("select id from public.trading_sessions where name = 'Londres'");
    const id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      session_id: rows[0].id,
      session_is_manual: true,
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-01-15T14:30:00Z" },
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-01-15T14:40:00Z" },
      ],
    });
    expect((await trade(id)).session_id).toBe(rows[0].id);
  });

  it("al editar las sesiones se reasignan las automáticas, no las manuales", async () => {
    const { rows: s } = await q("select id, name from public.trading_sessions");
    const byName = Object.fromEntries(s.map((r) => [r.name, r.id as string]));
    const auto = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-02-10T14:30:00Z" }, // 09:30 NY
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-02-10T14:40:00Z" },
      ],
    });
    const manual = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      session_id: byName["Londres"],
      session_is_manual: true,
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-02-10T14:31:00Z" },
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-02-10T14:41:00Z" },
      ],
    });
    expect((await trade(auto)).session_id).toBe(byName["New York AM"]);

    // Un admin crea una kill zone 09:30–10:00 que va antes en el orden
    const created = await tdb.as(ids.admin, async (q) => {
      const { rows } = await q(
        "insert into public.trading_sessions (name, start_time, end_time, sort_order) values ('NY Open', '09:30', '10:00', -1) returning id",
      );
      return rows[0].id as string;
    }, true);
    expect((await trade(auto)).session_id).toBe(created);
    expect((await trade(manual)).session_id).toBe(byName["Londres"]);

    // Desactivarla vuelve a la sesión anterior; borrarla también
    await tdb.as(ids.admin, (q) => q("update public.trading_sessions set is_active = false where id = $1", [created]), true);
    expect((await trade(auto)).session_id).toBe(byName["New York AM"]);
    await tdb.as(ids.admin, (q) => q("update public.trading_sessions set is_active = true where id = $1", [created]), true);
    await tdb.as(ids.admin, (q) => q("delete from public.trading_sessions where id = $1", [created]), true);
    expect((await trade(auto)).session_id).toBe(byName["New York AM"]);
    expect((await trade(auto)).net_pnl).not.toBeNull();
  });

  it("un miembro no puede editar las sesiones", async () => {
    await expect(
      tdb.as(ids.bob, (q) => q("insert into public.trading_sessions (name, start_time, end_time) values ('X', '09:00', '10:00')")),
    ).rejects.toThrow();
  });
});

describe("edición y recálculo", () => {
  let id: string;

  it("editar un fill recalcula; borrarlo también", async () => {
    await setRate("NQ", undefined);
    id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "buy", quantity: 2, price: "21000", executed_at: "2026-03-13T14:00:00Z" },
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-03-13T14:05:00Z" },
        { side: "sell", quantity: 1, price: "21020", executed_at: "2026-03-13T14:10:00Z" },
      ],
    });
    expect(num((await trade(id)).gross_pnl, 2)).toBe("600.00");

    const { rows: fills } = await q(
      "select id, side, quantity, price::text, executed_at from public.executions where trade_id = $1 order by executed_at",
      [id],
    );
    // Se corrige el precio de la última salida y se quita la del medio
    await saveTrade(ids.bob, {
      id,
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { id: fills[0]!.id, side: "buy", quantity: 2, price: "21000", executed_at: "2026-03-13T14:00:00Z" },
        { id: fills[2]!.id, side: "sell", quantity: 2, price: "21030", executed_at: "2026-03-13T14:10:00Z" },
      ],
    });
    const t = await trade(id);
    expect(num(t.gross_pnl, 2)).toBe("1200.00");
    expect(t.exit_qty).toBe(2);
    const { rows: after } = await q("select count(*)::int as n from public.executions where trade_id = $1", [id]);
    expect(after[0].n).toBe(2);
  });

  it("cambiar la dirección a una inválida se rechaza", async () => {
    await expect(tdb.as(ids.bob, (q) => q("update public.trades set direction = 'short' where id = $1", [id]))).rejects.toThrow(
      /superan la posición abierta/,
    );
  });

  it("el stop recalcula riesgo y R", async () => {
    await tdb.as(ids.bob, (q) => q("update public.trades set planned_stop = 20990 where id = $1", [id]));
    const t = await trade(id);
    expect(num(t.risk_amount, 2)).toBe("400.00"); // 10 puntos × 20 × 2
    expect(num(t.r_multiple, 2)).toBe("3.00");
  });

  it("si un admin corrige el multiplicador, se recalculan las operaciones del instrumento", async () => {
    await tdb.as(ids.admin, (q) => q("update public.instruments set point_value = 10 where symbol = 'NQ'"));
    expect(num((await trade(id)).gross_pnl, 2)).toBe("600.00");
    await tdb.as(ids.admin, (q) => q("update public.instruments set point_value = 20 where symbol = 'NQ'"));
    expect(num((await trade(id)).gross_pnl, 2)).toBe("1200.00");
  });
});

describe("comisiones", () => {
  it("prioridad: fill → cuenta → instrumento, y se guarda de dónde salió", async () => {
    await tdb.as(ids.admin, (q) => q("update public.instruments set default_commission_per_side = 0.50 where symbol = 'ES'"));
    await setRate("ES", undefined);
    const id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.ES,
      direction: "long",
      executions: [
        { side: "buy", quantity: 2, price: "5000", executed_at: "2026-03-16T14:00:00Z" },
        { side: "sell", quantity: 2, price: "5001", executed_at: "2026-03-16T14:01:00Z", commission: "3.00" },
      ],
    });
    const { rows } = await q(
      "select commission::text, commission_source from public.executions where trade_id = $1 order by executed_at",
      [id],
    );
    expect(rows.map((r) => [num(r.commission, 2), r.commission_source])).toEqual([
      ["1.00", "instrument"],
      ["3.00", "fill"],
    ]);
    expect(num((await trade(id)).commissions, 2)).toBe("4.00");
  });

  it("cambiar la tarifa no reescribe operaciones viejas hasta reaplicarla", async () => {
    await setRate("ES", "1.00");
    const id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.ES,
      direction: "long",
      executions: [
        { side: "buy", quantity: 1, price: "5000", executed_at: "2026-03-17T14:00:00Z" },
        { side: "sell", quantity: 1, price: "5002", executed_at: "2026-03-17T14:01:00Z" },
      ],
    });
    expect(num((await trade(id)).commissions, 2)).toBe("2.00");

    await setRate("ES", "2.00");
    expect(num((await trade(id)).commissions, 2)).toBe("2.00");

    const updated = await tdb.as(ids.bob, async (q) => {
      const { rows } = await q("select public.reapply_commissions($1) as n", [bobAccount]);
      return rows[0].n as number;
    });
    expect(updated).toBeGreaterThan(0);
    expect(num((await trade(id)).commissions, 2)).toBe("4.00");
  });

  it("al editar la cantidad de un fill automático se mantiene la tarifa guardada", async () => {
    await setRate("NQ", "1.00");
    const id = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-03-18T14:00:00Z" },
        { side: "sell", quantity: 1, price: "21001", executed_at: "2026-03-18T14:01:00Z" },
      ],
    });
    await setRate("NQ", "5.00"); // la tarifa nueva no se aplica sola
    await tdb.as(ids.bob, (q) => q("update public.executions set quantity = 3 where trade_id = $1", [id]));
    expect(num((await trade(id)).commissions, 2)).toBe("6.00");
  });
});

describe("permisos del journal", () => {
  let bobTrade: string;

  beforeAll(async () => {
    bobTrade = await saveTrade(ids.bob, {
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-03-19T14:00:00Z" },
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-03-19T14:01:00Z" },
      ],
      review: { followed_plan: true, fomo: false, emotion_before: "calm", confidence: 7, lessons: "Esperar el retesteo" },
      tag_ids: [],
    });
  });

  it("nadie escribe los campos derivados a mano", async () => {
    await expect(
      tdb.as(ids.bob, (q) => q("update public.trades set net_pnl = 999999 where id = $1", [bobTrade])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      tdb.as(ids.admin, (q) => q("update public.trades set outcome = 'win', status = 'closed' where id = $1", [bobTrade])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      tdb.as(ids.bob, (q) =>
        q(
          "insert into public.trades (user_id, account_id, instrument_id, direction, net_pnl) values ($1, $2, $3, 'long', 5)",
          [ids.bob, bobAccount, instrument.NQ],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("guarda review y psicología, con 'sin responder' distinto de 'no'", async () => {
    const { rows } = await q("select * from public.trade_reviews where trade_id = $1", [bobTrade]);
    expect(rows[0]).toMatchObject({
      followed_plan: true,
      fomo: false,
      moved_stop: null,
      emotion_before: "calm",
      confidence: 7,
      lessons: "Esperar el retesteo",
    });
  });

  it("guarda etiquetas y las reemplaza al editar", async () => {
    const { rows: tags } = await q("select id from public.tags order by name limit 2");
    const base = {
      id: bobTrade,
      account_id: bobAccount,
      instrument_id: instrument.NQ,
      direction: "long",
      executions: [
        { side: "buy", quantity: 1, price: "21000", executed_at: "2026-03-19T14:00:00Z" },
        { side: "sell", quantity: 1, price: "21010", executed_at: "2026-03-19T14:01:00Z" },
      ],
    };
    await saveTrade(ids.bob, { ...base, tag_ids: [tags[0]!.id, tags[1]!.id] });
    await saveTrade(ids.bob, { ...base, tag_ids: [tags[1]!.id] });
    const { rows } = await q("select tag_id from public.trade_tags where trade_id = $1", [bobTrade]);
    expect(rows).toEqual([{ tag_id: tags[1]!.id }]);
  });

  it("otro miembro no edita la operación ni carga en la cuenta ajena", async () => {
    await expect(
      saveTrade(ids.carol, {
        id: bobTrade,
        account_id: bobAccount,
        instrument_id: instrument.NQ,
        direction: "long",
        executions: [{ side: "buy", quantity: 1, price: "1", executed_at: "2026-03-19T14:00:00Z" }],
      }),
    ).rejects.toThrow(/No tenés permiso|row-level security/);
    await expect(
      saveTrade(ids.carol, {
        account_id: bobAccount,
        instrument_id: instrument.NQ,
        direction: "long",
        executions: [{ side: "buy", quantity: 1, price: "1", executed_at: "2026-03-19T14:00:00Z" }],
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it("un admin carga una operación en la cuenta de otro y queda a nombre del dueño", async () => {
    const id = await saveTrade(ids.admin, {
      account_id: bobAccount,
      instrument_id: instrument.ES,
      direction: "short",
      executions: [
        { side: "sell", quantity: 1, price: "5000", executed_at: "2026-03-20T14:00:00Z" },
        { side: "buy", quantity: 1, price: "4999", executed_at: "2026-03-20T14:01:00Z" },
      ],
    });
    expect((await trade(id)).user_id).toBe(ids.bob);
  });

  it("no se cargan operaciones nuevas en una cuenta archivada", async () => {
    await expect(
      saveTrade(ids.bob, {
        account_id: bobArchived,
        instrument_id: instrument.NQ,
        direction: "long",
        executions: [{ side: "buy", quantity: 1, price: "21000", executed_at: "2026-03-19T14:00:00Z" }],
      }),
    ).rejects.toThrow(/archivada/);
  });

  it("las funciones internas del motor no se pueden invocar por RPC", async () => {
    for (const sql of [
      "select public.recalculate_trade($1)",
      "select public.validate_trade_executions($1)",
    ]) {
      await expect(tdb.as(ids.bob, (q) => q(sql, [bobTrade]))).rejects.toThrow(/permission denied/);
    }
    await expect(tdb.as(ids.bob, (q) => q("select public.cme_trading_day(now())"))).rejects.toThrow(/permission denied/);
    await expect(
      tdb.as(null, (q) => q("select public.save_trade('{}'::jsonb)")),
    ).rejects.toThrow(/permission denied/);
  });
});
