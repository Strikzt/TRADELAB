/**
 * Casos de cálculo compartidos por los dos motores:
 *   - el de PostgreSQL (tests/db/journal.test.ts) y
 *   - el espejo en TypeScript (tests/unit/engine.test.ts).
 * Si un motor cambia y el otro no, alguno de los dos tests falla.
 *
 * Los valores esperados están en las unidades que guarda la base. Se comparan
 * redondeados a la escala de cada columna (ver SCALES).
 */

export type Symbol = "NQ" | "MNQ" | "ES" | "CL" | "GC";

/** Especificaciones (iguales a los datos de referencia de la migración 0500). */
export const SPECS: Record<Symbol, { tickSize: string; pointValue: string }> = {
  NQ: { tickSize: "0.25", pointValue: "20" },
  MNQ: { tickSize: "0.25", pointValue: "2" },
  ES: { tickSize: "0.25", pointValue: "50" },
  CL: { tickSize: "0.01", pointValue: "1000" },
  GC: { tickSize: "0.1", pointValue: "100" },
};

export type CaseExecution = {
  side: "buy" | "sell";
  quantity: number;
  price: string;
  at: string; // ISO UTC
  /** Comisión cobrada por el broker en este fill (si falta, se aplica la tarifa). */
  commission?: string;
  fees?: string;
};

export type Expected = {
  status: "open" | "closed";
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
  outcome: "win" | "loss" | "breakeven" | null;
  tradingDay: string | null;
  durationSeconds: number | null;
  /** P&L bruto en USD de cada fill, en el orden cargado (null en las entradas). */
  perExecution: (string | null)[];
};

export type TradeCase = {
  name: string;
  symbol: Symbol;
  direction: "long" | "short";
  /** Tarifa por lado y por contrato configurada para la cuenta. */
  commissionPerSide?: string;
  plannedStop?: string;
  initialRisk?: string;
  executions: CaseExecution[];
  expected: Expected;
};

/** Escala (decimales) con que la base guarda cada valor. */
export const SCALES = {
  avgEntryPrice: 10,
  avgExitPrice: 10,
  points: 10,
  ticks: 6,
  grossPnl: 6,
  commissions: 6,
  fees: 6,
  netPnl: 6,
  riskAmount: 6,
  rMultiple: 6,
  perExecution: 6,
} as const;

export const TRADE_CASES: TradeCase[] = [
  {
    name: "long simple (NQ, 1 contrato)",
    symbol: "NQ",
    direction: "long",
    executions: [
      { side: "buy", quantity: 1, price: "21000", at: "2026-03-10T14:30:00Z" },
      { side: "sell", quantity: 1, price: "21050", at: "2026-03-10T14:45:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 1,
      exitQty: 1,
      maxPosition: 1,
      avgEntryPrice: "21000",
      avgExitPrice: "21050",
      points: "50",
      ticks: "200",
      grossPnl: "1000",
      commissions: "0",
      fees: "0",
      netPnl: "1000",
      riskAmount: null,
      rMultiple: null,
      outcome: "win",
      tradingDay: "2026-03-10",
      durationSeconds: 900,
      perExecution: [null, "1000"],
    },
  },
  {
    name: "short con stop y comisión de la cuenta (ES, 2 contratos)",
    symbol: "ES",
    direction: "short",
    commissionPerSide: "1.50",
    plannedStop: "5005",
    executions: [
      { side: "sell", quantity: 2, price: "5000", at: "2026-01-15T15:00:00Z" },
      { side: "buy", quantity: 2, price: "4990", at: "2026-01-15T15:20:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 2,
      exitQty: 2,
      maxPosition: 2,
      avgEntryPrice: "5000",
      avgExitPrice: "4990",
      points: "10",
      ticks: "40",
      grossPnl: "1000",
      commissions: "6",
      fees: "0",
      netPnl: "994",
      riskAmount: "500",
      rMultiple: "1.988",
      outcome: "win",
      tradingDay: "2026-01-15",
      durationSeconds: 1200,
      perExecution: [null, "1000"],
    },
  },
  {
    name: "ejecuciones parciales del documento de requerimientos (NQ)",
    symbol: "NQ",
    direction: "long",
    plannedStop: "20990",
    executions: [
      { side: "buy", quantity: 1, price: "21000", at: "2026-03-10T13:35:00Z" },
      { side: "buy", quantity: 1, price: "21010", at: "2026-03-10T13:40:00Z" },
      { side: "sell", quantity: 1, price: "21050", at: "2026-03-10T14:00:00Z" },
      { side: "sell", quantity: 1, price: "21070", at: "2026-03-10T14:10:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 2,
      exitQty: 2,
      maxPosition: 2,
      avgEntryPrice: "21005",
      avgExitPrice: "21060",
      points: "55",
      ticks: "220",
      grossPnl: "2200",
      commissions: "0",
      fees: "0",
      netPnl: "2200",
      riskAmount: "600",
      rMultiple: "3.666667",
      outcome: "win",
      tradingDay: "2026-03-10",
      durationSeconds: 2100,
      perExecution: [null, null, "900", "1300"],
    },
  },
  {
    name: "scale in / scale out con costo promedio (MNQ)",
    symbol: "MNQ",
    direction: "long",
    commissionPerSide: "0.25",
    executions: [
      { side: "buy", quantity: 2, price: "21000", at: "2026-03-11T14:00:00Z" },
      { side: "sell", quantity: 1, price: "21010", at: "2026-03-11T14:05:00Z" },
      { side: "buy", quantity: 1, price: "21004", at: "2026-03-11T14:10:00Z" },
      { side: "sell", quantity: 2, price: "21008", at: "2026-03-11T14:20:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 3,
      exitQty: 3,
      maxPosition: 2,
      avgEntryPrice: "21001.3333333333",
      avgExitPrice: "21008.6666666667",
      points: "7.3333333333",
      ticks: "29.333333",
      grossPnl: "44",
      commissions: "1.5",
      fees: "0",
      netPnl: "42.5",
      riskAmount: null,
      rMultiple: null,
      outcome: "win",
      tradingDay: "2026-03-11",
      durationSeconds: 1200,
      perExecution: [null, "20", null, "24"],
    },
  },
  {
    name: "la comisión del fill manda sobre la de la cuenta; bruto 0 con comisiones = loss (CL)",
    symbol: "CL",
    direction: "long",
    commissionPerSide: "9.99",
    executions: [
      { side: "buy", quantity: 1, price: "70.00", at: "2026-01-15T16:00:00Z", commission: "2.10" },
      { side: "sell", quantity: 1, price: "70.00", at: "2026-01-15T16:30:00Z", commission: "2.10" },
    ],
    expected: {
      status: "closed",
      entryQty: 1,
      exitQty: 1,
      maxPosition: 1,
      avgEntryPrice: "70",
      avgExitPrice: "70",
      points: "0",
      ticks: "0",
      grossPnl: "0",
      commissions: "4.2",
      fees: "0",
      netPnl: "-4.2",
      riskAmount: null,
      rMultiple: null,
      outcome: "loss",
      tradingDay: "2026-01-15",
      durationSeconds: 1800,
      perExecution: [null, "0"],
    },
  },
  {
    name: "neto exactamente 0 = breakeven (GC)",
    symbol: "GC",
    direction: "long",
    executions: [
      { side: "buy", quantity: 1, price: "2000", at: "2026-01-16T15:00:00Z" },
      { side: "sell", quantity: 1, price: "2000", at: "2026-01-16T15:05:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 1,
      exitQty: 1,
      maxPosition: 1,
      avgEntryPrice: "2000",
      avgExitPrice: "2000",
      points: "0",
      ticks: "0",
      grossPnl: "0",
      commissions: "0",
      fees: "0",
      netPnl: "0",
      riskAmount: null,
      rMultiple: null,
      outcome: "breakeven",
      tradingDay: "2026-01-16",
      durationSeconds: 300,
      perExecution: [null, "0"],
    },
  },
  {
    name: "short con fees por fill y ticks de 0,01 (CL, 3 contratos)",
    symbol: "CL",
    direction: "short",
    executions: [
      { side: "sell", quantity: 3, price: "70.25", at: "2026-01-20T14:00:00Z", fees: "1.50" },
      { side: "buy", quantity: 3, price: "70.10", at: "2026-01-20T14:45:00Z", fees: "1.50" },
    ],
    expected: {
      status: "closed",
      entryQty: 3,
      exitQty: 3,
      maxPosition: 3,
      avgEntryPrice: "70.25",
      avgExitPrice: "70.1",
      points: "0.15",
      ticks: "15",
      grossPnl: "450",
      commissions: "0",
      fees: "3",
      netPnl: "447",
      riskAmount: null,
      rMultiple: null,
      outcome: "win",
      tradingDay: "2026-01-20",
      durationSeconds: 2700,
      perExecution: [null, "450"],
    },
  },
  {
    name: "operación abierta con una salida parcial (NQ)",
    symbol: "NQ",
    direction: "long",
    commissionPerSide: "0.62",
    plannedStop: "20980",
    executions: [
      { side: "buy", quantity: 2, price: "21000", at: "2026-03-12T13:30:00Z" },
      { side: "sell", quantity: 1, price: "21020", at: "2026-03-12T13:45:00Z" },
    ],
    expected: {
      status: "open",
      entryQty: 2,
      exitQty: 1,
      maxPosition: 2,
      avgEntryPrice: "21000",
      avgExitPrice: "21020",
      points: "20",
      ticks: "80",
      grossPnl: "400",
      commissions: "1.86",
      fees: "0",
      netPnl: "398.14",
      riskAmount: "800",
      rMultiple: null,
      outcome: null,
      tradingDay: "2026-03-12",
      durationSeconds: null,
      perExecution: [null, "400"],
    },
  },
  {
    name: "el riesgo cargado a mano manda sobre el stop; R negativo (ES)",
    symbol: "ES",
    direction: "long",
    plannedStop: "4990",
    initialRisk: "300",
    executions: [
      { side: "buy", quantity: 1, price: "5000", at: "2026-01-22T15:00:00Z" },
      { side: "sell", quantity: 1, price: "4995", at: "2026-01-22T15:10:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 1,
      exitQty: 1,
      maxPosition: 1,
      avgEntryPrice: "5000",
      avgExitPrice: "4995",
      points: "-5",
      ticks: "-20",
      grossPnl: "-250",
      commissions: "0",
      fees: "0",
      netPnl: "-250",
      riskAmount: "300",
      rMultiple: "-0.833333",
      outcome: "loss",
      tradingDay: "2026-01-22",
      durationSeconds: 600,
      perExecution: [null, "-250"],
    },
  },
  {
    name: "cerrada después de las 18:00 de NY cuenta para el día siguiente (NQ)",
    symbol: "NQ",
    direction: "long",
    executions: [
      { side: "buy", quantity: 1, price: "21000", at: "2026-01-15T23:30:00Z" },
      { side: "sell", quantity: 1, price: "21010", at: "2026-01-16T00:30:00Z" },
    ],
    expected: {
      status: "closed",
      entryQty: 1,
      exitQty: 1,
      maxPosition: 1,
      avgEntryPrice: "21000",
      avgExitPrice: "21010",
      points: "10",
      ticks: "40",
      grossPnl: "200",
      commissions: "0",
      fees: "0",
      netPnl: "200",
      riskAmount: null,
      rMultiple: null,
      outcome: "win",
      tradingDay: "2026-01-16",
      durationSeconds: 3600,
      perExecution: [null, "200"],
    },
  },
];

/** Secuencias que ningún motor acepta. `error` es un fragmento del mensaje. */
export const INVALID_CASES: {
  name: string;
  symbol: Symbol;
  direction: "long" | "short";
  executions: CaseExecution[];
  error: RegExp;
}[] = [
  {
    name: "la salida da vuelta la posición (long → short)",
    symbol: "NQ",
    direction: "long",
    executions: [
      { side: "buy", quantity: 1, price: "21000", at: "2026-03-10T14:00:00Z" },
      { side: "sell", quantity: 2, price: "21010", at: "2026-03-10T14:05:00Z" },
    ],
    error: /superan la posición abierta/,
  },
  {
    name: "una salida antes de cualquier entrada",
    symbol: "ES",
    direction: "short",
    executions: [
      { side: "buy", quantity: 1, price: "5000", at: "2026-03-10T14:00:00Z" },
      { side: "sell", quantity: 1, price: "5010", at: "2026-03-10T14:05:00Z" },
    ],
    error: /superan la posición abierta/,
  },
  {
    name: "fills después de volver a posición plana",
    symbol: "NQ",
    direction: "long",
    executions: [
      { side: "buy", quantity: 1, price: "21000", at: "2026-03-10T14:00:00Z" },
      { side: "sell", quantity: 1, price: "21010", at: "2026-03-10T14:05:00Z" },
      { side: "buy", quantity: 1, price: "21005", at: "2026-03-10T14:10:00Z" },
    ],
    error: /ya había vuelto a cero/,
  },
];

/** Día de trading CME (cierra 17:00 y reabre 18:00 hora de Nueva York). */
export const TRADING_DAY_CASES: { at: string; day: string; why: string }[] = [
  { at: "2026-01-15T22:59:00Z", day: "2026-01-15", why: "17:59 EST, jueves: todavía es jueves" },
  { at: "2026-01-15T23:00:00Z", day: "2026-01-16", why: "18:00 EST, jueves: ya es viernes" },
  { at: "2026-01-16T21:59:00Z", day: "2026-01-16", why: "16:59 EST del viernes" },
  { at: "2026-03-08T22:00:00Z", day: "2026-03-09", why: "18:00 EDT del domingo: abre el lunes" },
  { at: "2026-03-10T20:59:00Z", day: "2026-03-10", why: "16:59 EDT (horario de verano)" },
  { at: "2026-03-10T21:30:00Z", day: "2026-03-10", why: "17:30 EDT, pausa diaria: cuenta para el mismo día" },
  { at: "2026-03-10T22:00:00Z", day: "2026-03-11", why: "18:00 EDT: día siguiente" },
];
