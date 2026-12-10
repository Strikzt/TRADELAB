import { z } from "zod";

/**
 * Validación del formulario de operaciones. Los números viajan como strings
 * (nunca float): se normaliza la coma decimal y se valida el formato.
 */

const normalize = (s: string) => s.replace(/\s/g, "").replace(/,/g, ".");
const DECIMAL = /^-?\d{1,12}(\.\d{1,8})?$/;
const FORMAT_ERROR = "Usá un número con punto o coma decimal, sin separador de miles.";

const decimal = (opts: { positive?: boolean; nonNegative?: boolean; label: string }) =>
  z
    .string({ error: `Ingresá ${opts.label}.` })
    .transform(normalize)
    .refine((s) => DECIMAL.test(s), { error: FORMAT_ERROR })
    .refine((s) => !opts.positive || Number(s) > 0, { error: "Tiene que ser mayor que 0." })
    .refine((s) => !opts.nonNegative || !s.startsWith("-"), { error: "No puede ser negativo." });

const optionalDecimal = (opts: { positive?: boolean; nonNegative?: boolean; label: string }) =>
  z
    .string()
    .optional()
    .transform((s) => (s && s.trim() !== "" ? normalize(s) : undefined))
    .refine((s) => s === undefined || DECIMAL.test(s), { error: FORMAT_ERROR })
    .refine((s) => s === undefined || !opts.positive || Number(s) > 0, { error: "Tiene que ser mayor que 0." })
    .refine((s) => s === undefined || !opts.nonNegative || !s.startsWith("-"), { error: "No puede ser negativo." });

const optionalUuid = z
  .string()
  .optional()
  .transform((s) => (s && s !== "" ? s : undefined))
  .pipe(z.uuid().optional());

export const EMOTIONS = [
  "calm",
  "focused",
  "confident",
  "neutral",
  "anxious",
  "fearful",
  "impatient",
  "frustrated",
  "greedy",
  "euphoric",
  "bored",
  "tired",
] as const;

export const executionSchema = z.object({
  id: optionalUuid,
  side: z.enum(["buy", "sell"], { error: "Elegí compra o venta." }),
  quantity: z.coerce
    .number({ error: "Ingresá los contratos." })
    .int({ error: "Los contratos son un número entero." })
    .min(1, { error: "Al menos 1 contrato." })
    .max(10_000, { error: "Demasiados contratos." }),
  price: decimal({ positive: true, label: "el precio" }),
  date: z.iso.date({ error: "Fecha inválida." }),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, { error: "Hora inválida (HH:MM o HH:MM:SS)." }),
  commission: optionalDecimal({ nonNegative: true, label: "la comisión" }),
  fees: optionalDecimal({ nonNegative: true, label: "los fees" }),
});

/** null = sin responder (no es lo mismo que "no"). */
const triState = z.enum(["yes", "no", ""]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));
const optionalEmotion = z
  .union([z.enum(EMOTIONS), z.literal("")])
  .optional()
  .transform((v) => (v ? v : null));
const longText = z
  .string()
  .max(5000, { error: "Hasta 5000 caracteres." })
  .optional()
  .transform((s) => (s && s.trim() !== "" ? s.trim() : null));

export const reviewSchema = z.object({
  emotion_before: optionalEmotion,
  emotion_during: optionalEmotion,
  emotion_after: optionalEmotion,
  confidence: z
    .string()
    .optional()
    .transform((s) => (s && s !== "" ? Number(s) : null))
    .refine((n) => n === null || (Number.isInteger(n) && n >= 1 && n <= 10), { error: "Entre 1 y 10." }),
  followed_plan: triState,
  moved_stop: triState,
  closed_early: triState,
  fomo: triState,
  revenge_trade: triState,
  entry_reason: longText,
  setup_rationale: longText,
  exit_reason: longText,
  mistakes: longText,
  lessons: longText,
  notes: longText,
});

export const tradeSchema = z.object({
  id: optionalUuid,
  account_id: z.uuid({ error: "Elegí la cuenta." }),
  instrument_id: z.uuid({ error: "Elegí el instrumento." }),
  direction: z.enum(["long", "short"], { error: "Elegí long o short." }),
  contract_code: z
    .string()
    .optional()
    .transform((s) => (s && s.trim() !== "" ? s.trim().toUpperCase() : undefined))
    .refine((s) => s === undefined || /^[A-Z0-9]{1,12}$/.test(s), { error: "Solo letras y números, ej.: NQH7." }),
  strategy_id: optionalUuid,
  setup_id: optionalUuid,
  session_id: optionalUuid,
  timeframe: z
    .string()
    .max(10, { error: "Hasta 10 caracteres." })
    .optional()
    .transform((s) => (s && s.trim() !== "" ? s.trim() : undefined)),
  planned_stop: optionalDecimal({ positive: true, label: "el stop" }),
  planned_target: optionalDecimal({ positive: true, label: "el objetivo" }),
  initial_risk: optionalDecimal({ positive: true, label: "el riesgo" }),
  slippage: optionalDecimal({ label: "el slippage" }),
  executions: z.array(executionSchema).min(1, { error: "Cargá al menos una ejecución." }).max(200),
  review: reviewSchema,
  tag_ids: z.array(z.uuid()).max(50).default([]),
});

export type TradeFormInput = z.input<typeof tradeSchema>;
export type TradeFormData = z.output<typeof tradeSchema>;
