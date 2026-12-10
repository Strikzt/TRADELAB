/**
 * Espejo en TypeScript del motor de cálculo de la base
 * (supabase/migrations/20261211000100_journal_engine.sql, recalculate_trade).
 *
 * Se usa para la vista previa del formulario y para el P&L por ejecución de la
 * ficha. La fuente de verdad sigue siendo la base: lo que se guarda lo calcula
 * PostgreSQL. Los dos motores se prueban con los mismos casos
 * (tests/fixtures/trade-cases.ts).
 *
 * Todo con decimal.js: nunca `number` para precios ni importes.
 */
import DecimalBase from "decimal.js";
import { tzOffsetMinutes } from "@/lib/time";

/** Precisión amplia y redondeo "half up" (alejándose de cero), igual que numeric. */
const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
type Decimal = InstanceType<typeof Decimal>;

export type Direction = "long" | "short";
export type Side = "buy" | "sell";
export type Outcome = "win" | "loss" | "breakeven";

export type EngineExecution = {
  side: Side;
  /** Contratos (entero > 0). */
  quantity: number;
  price: string;
  /** Instante ISO (UTC). */
  executedAt: string;
  /** Comisión cobrada en este fill; vacía = tarifa por lado × contratos. */
  commission?: string | null;
  fees?: string | null;
};

export type EngineInput = {
  direction: Direction;
  tickSize: string;
  pointValue: string;
  plannedStop?: string | null;
  initialRisk?: string | null;
  /** Tarifa por lado y por contrato (cuenta → instrumento) para fills sin comisión. */
  commissionPerSide?: string | null;
  executions: EngineExecution[];
};

export type ExecutionResult = {
  /** Posición en el arreglo de entrada. */
  index: number;
  isEntry: boolean;
  commission: string;
  /** P&L bruto en USD de la parte que cerró posición (null en entradas). */
  realizedPnl: string | null;
  positionAfter: number;
};

export type EngineResult = {
  status: "open" | "closed";
  openedAt: string | null;
  closedAt: string | null;
  tradingDay: string | null;
  entryQty: number;
  exitQty: number;
  maxPosition: number;
  avgEntryPrice: string | null;
  avgExitPrice: string | null;
  points: string | null;
  ticks: string | null;
  grossPnl: string | null;
  commissions: string;
  fees: string;
  netPnl: string | null;
  riskAmount: string | null;
  rMultiple: string | null;
  outcome: Outcome | null;
  durationSeconds: number | null;
  executions: ExecutionResult[];
  /** Mismo mensaje que da la base cuando la secuencia de fills es inválida. */
  error: string | null;
};

/** Escalas de las columnas de trades: así el resultado coincide con lo guardado. */
const SCALE = { price: 10, points: 10, ticks: 6, money: 6, r: 6 } as const;

const fixed = (d: Decimal | null, scale: number) => (d === null ? null : d.toDecimalPlaces(scale).toFixed(scale));

export const entrySide = (direction: Direction): Side => (direction === "long" ? "buy" : "sell");

/** Día de trading CME: hora de Nueva York + 6 h (18:00 NY → día siguiente). */
export function cmeTradingDay(at: string | Date): string {
  const instant = typeof at === "string" ? new Date(at) : at;
  const offset = tzOffsetMinutes("America/New_York", instant);
  const nyWallClockAsUtc = instant.getTime() + offset * 60_000;
  return new Date(nyWallClockAsUtc + 6 * 3_600_000).toISOString().slice(0, 10);
}

/** Orden de proceso: hora, entradas antes que salidas, orden de carga. */
function ordered(input: EngineInput) {
  const entry = entrySide(input.direction);
  return input.executions
    .map((e, index) => ({ e, index, time: new Date(e.executedAt).getTime() }))
    .sort((a, b) => a.time - b.time || Number(b.e.side === entry) - Number(a.e.side === entry) || a.index - b.index);
}

/** Valida la secuencia igual que validate_trade_executions(). */
export function validateExecutions(input: EngineInput): string | null {
  const entry = entrySide(input.direction);
  let pos = 0;
  let flat = false;
  for (const { e } of ordered(input)) {
    if (flat) return "La posición ya había vuelto a cero: cargá los fills siguientes como otra operación";
    if (e.side === entry) {
      pos += e.quantity;
    } else {
      pos -= e.quantity;
      if (pos < 0) {
        const [from, to] = input.direction === "long" ? ["long", "short"] : ["short", "long"];
        return `Las salidas superan la posición abierta: una operación no puede dar vuelta de ${from} a ${to}`;
      }
      flat = pos === 0;
    }
  }
  return null;
}

export function calculateTrade(input: EngineInput): EngineResult {
  const entry = entrySide(input.direction);
  const sign = new Decimal(input.direction === "long" ? 1 : -1);
  const point = new Decimal(input.pointValue);
  const tick = new Decimal(input.tickSize);
  const rate = new Decimal(input.commissionPerSide || 0);

  let pos = 0;
  let maxPos = 0;
  let entryQty = 0;
  let exitQty = 0;
  let closedQty = 0;
  let entryVal = new Decimal(0);
  let exitVal = new Decimal(0);
  let avgCost: Decimal | null = null;
  let realized = new Decimal(0);
  let commissions = new Decimal(0);
  let fees = new Decimal(0);
  let firstAt: string | null = null;
  let lastAt: string | null = null;
  const perExecution: ExecutionResult[] = [];

  for (const { e, index } of ordered(input)) {
    const qty = e.quantity;
    const price = new Decimal(e.price);
    const commission = e.commission ? new Decimal(e.commission) : rate.times(qty);
    firstAt ??= e.executedAt;
    lastAt = e.executedAt;
    commissions = commissions.plus(commission);
    fees = fees.plus(new Decimal(e.fees || 0));

    let realizedHere: Decimal | null = null;
    const isEntry = e.side === entry;
    if (isEntry) {
      avgCost =
        pos <= 0 || avgCost === null ? price : avgCost.times(pos).plus(price.times(qty)).dividedBy(pos + qty);
      pos += qty;
      entryQty += qty;
      entryVal = entryVal.plus(price.times(qty));
      maxPos = Math.max(maxPos, pos);
    } else {
      const closeQty = Math.min(qty, Math.max(pos, 0));
      if (closeQty > 0 && avgCost !== null) {
        const pts = price.minus(avgCost).times(closeQty).times(sign);
        realized = realized.plus(pts);
        realizedHere = pts.times(point);
        closedQty += closeQty;
      } else {
        realizedHere = new Decimal(0);
      }
      pos -= qty;
      exitQty += qty;
      exitVal = exitVal.plus(price.times(qty));
    }
    perExecution.push({
      index,
      isEntry,
      commission: fixed(commission, SCALE.money)!,
      realizedPnl: isEntry ? null : fixed(realizedHere, SCALE.money),
      positionAfter: pos,
    });
  }

  const closed = entryQty > 0 && pos === 0 && closedQty === exitQty;
  if (closed) realized = exitVal.minus(entryVal).times(sign);

  const avgEntry = entryQty > 0 ? entryVal.dividedBy(entryQty) : null;
  const avgExit = exitQty > 0 ? exitVal.dividedBy(exitQty) : null;

  let gross: Decimal | null = null;
  let points: Decimal | null = null;
  let net: Decimal | null = null;
  if (closedQty > 0) {
    gross = realized.times(point);
    points = realized.dividedBy(closedQty);
    net = gross.minus(commissions).minus(fees);
  }

  let risk: Decimal | null = input.initialRisk
    ? new Decimal(input.initialRisk)
    : input.plannedStop && avgEntry
      ? avgEntry.minus(new Decimal(input.plannedStop)).abs().times(point).times(maxPos)
      : null;
  if (risk?.isZero()) risk = null;
  const r = closed && risk && net ? net.dividedBy(risk) : null;

  const outcome: Outcome | null = !closed || !net ? null : net.gt(0) ? "win" : net.lt(0) ? "loss" : "breakeven";

  return {
    status: closed ? "closed" : "open",
    openedAt: firstAt,
    closedAt: closed ? lastAt : null,
    tradingDay: closed && lastAt ? cmeTradingDay(lastAt) : firstAt ? cmeTradingDay(firstAt) : null,
    entryQty,
    exitQty,
    maxPosition: maxPos,
    avgEntryPrice: fixed(avgEntry, SCALE.price),
    avgExitPrice: fixed(avgExit, SCALE.price),
    points: fixed(points, SCALE.points),
    ticks: points ? fixed(points.dividedBy(tick), SCALE.ticks) : null,
    grossPnl: fixed(gross, SCALE.money),
    commissions: fixed(commissions, SCALE.money)!,
    fees: fixed(fees, SCALE.money)!,
    netPnl: fixed(net, SCALE.money),
    riskAmount: fixed(risk, SCALE.money),
    rMultiple: fixed(r, SCALE.r),
    outcome,
    durationSeconds:
      closed && firstAt && lastAt ? Math.round((new Date(lastAt).getTime() - new Date(firstAt).getTime()) / 1000) : null,
    executions: perExecution.sort((a, b) => a.index - b.index),
    error: validateExecutions(input),
  };
}
