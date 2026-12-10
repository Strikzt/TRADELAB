/**
 * Espejo TypeScript del motor de cálculo: mismos casos que la base
 * (tests/db/journal.test.ts). Si este test y el de la base no coinciden, los
 * dos motores divergieron.
 */
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { calculateTrade, cmeTradingDay, type EngineInput } from "@/lib/journal/engine";
import {
  INVALID_CASES,
  SCALES,
  SPECS,
  TRADE_CASES,
  TRADING_DAY_CASES,
  type TradeCase,
} from "../fixtures/trade-cases";

const num = (v: string | null | undefined, scale: number) => (v === null || v === undefined ? null : new Decimal(v).toFixed(scale));

function input(c: Pick<TradeCase, "symbol" | "direction" | "executions"> & Partial<TradeCase>): EngineInput {
  return {
    direction: c.direction,
    ...SPECS[c.symbol],
    plannedStop: c.plannedStop ?? null,
    initialRisk: c.initialRisk ?? null,
    commissionPerSide: c.commissionPerSide ?? null,
    executions: c.executions.map((e) => ({
      side: e.side,
      quantity: e.quantity,
      price: e.price,
      executedAt: e.at,
      commission: e.commission ?? null,
      fees: e.fees ?? null,
    })),
  };
}

describe("motor TS: casos compartidos con la base", () => {
  for (const c of TRADE_CASES) {
    it(c.name, () => {
      const r = calculateTrade(input(c));
      const e = c.expected;
      expect(r.error).toBeNull();
      expect({
        status: r.status,
        entryQty: r.entryQty,
        exitQty: r.exitQty,
        maxPosition: r.maxPosition,
        avgEntryPrice: num(r.avgEntryPrice, SCALES.avgEntryPrice),
        avgExitPrice: num(r.avgExitPrice, SCALES.avgExitPrice),
        points: num(r.points, SCALES.points),
        ticks: num(r.ticks, SCALES.ticks),
        grossPnl: num(r.grossPnl, SCALES.grossPnl),
        commissions: num(r.commissions, SCALES.commissions),
        fees: num(r.fees, SCALES.fees),
        netPnl: num(r.netPnl, SCALES.netPnl),
        riskAmount: num(r.riskAmount, SCALES.riskAmount),
        rMultiple: num(r.rMultiple, SCALES.rMultiple),
        outcome: r.outcome,
        tradingDay: r.tradingDay,
        durationSeconds: r.durationSeconds,
        perExecution: r.executions.map((x) => num(x.realizedPnl, SCALES.perExecution)),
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
        perExecution: e.perExecution.map((v) => num(v, SCALES.perExecution)),
      });
    });
  }

  it("el P&L de cada salida suma el bruto total", () => {
    for (const c of TRADE_CASES.filter((x) => x.expected.status === "closed")) {
      const r = calculateTrade(input(c));
      const sum = r.executions.reduce((acc, x) => acc.plus(x.realizedPnl ?? 0), new Decimal(0));
      expect(sum.toDecimalPlaces(4).toString(), c.name).toBe(new Decimal(r.grossPnl!).toDecimalPlaces(4).toString());
    }
  });

  it("no pierde precisión con decimales que un float redondea mal", () => {
    // 0.1 + 0.2 en float da 0.30000000000000004
    const r = calculateTrade({
      direction: "long",
      tickSize: "0.1",
      pointValue: "100",
      executions: [
        { side: "buy", quantity: 1, price: "0.1", executedAt: "2026-01-15T15:00:00Z", commission: "0.1" },
        { side: "sell", quantity: 1, price: "0.4", executedAt: "2026-01-15T15:01:00Z", commission: "0.2" },
      ],
    });
    expect(r.commissions).toBe("0.300000");
    expect(r.grossPnl).toBe("30.000000");
    expect(r.netPnl).toBe("29.700000");
  });
});

describe("motor TS: secuencias inválidas", () => {
  for (const c of INVALID_CASES) {
    it(`rechaza: ${c.name}`, () => {
      expect(calculateTrade(input(c)).error).toMatch(c.error);
    });
  }
});

describe("motor TS: día de trading CME", () => {
  for (const c of TRADING_DAY_CASES) {
    it(`${c.at} → ${c.day} (${c.why})`, () => {
      expect(cmeTradingDay(c.at)).toBe(c.day);
    });
  }
});
