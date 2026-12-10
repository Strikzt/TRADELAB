/** Etiquetas y formatos del journal (presentación; nunca para cálculos). */
import type { EmotionState, TradeDirection, TradeOutcome } from "@/lib/types/database";

export const DIRECTION_LABEL: Record<TradeDirection, string> = { long: "Long", short: "Short" };

export const OUTCOME_LABEL: Record<TradeOutcome, string> = { win: "Win", loss: "Loss", breakeven: "BE" };

export const OUTCOME_TONE: Record<TradeOutcome, "profit" | "loss" | "neutral"> = {
  win: "profit",
  loss: "loss",
  breakeven: "neutral",
};

export const EMOTION_LABEL: Record<EmotionState, string> = {
  calm: "Tranquilo",
  focused: "Concentrado",
  confident: "Confiado",
  neutral: "Neutral",
  anxious: "Ansioso",
  fearful: "Con miedo",
  impatient: "Impaciente",
  frustrated: "Frustrado",
  greedy: "Codicioso",
  euphoric: "Eufórico",
  bored: "Aburrido",
  tired: "Cansado",
};

export const PSYCHOLOGY_QUESTIONS = [
  { key: "followed_plan", label: "¿Respetaste tu plan?" },
  { key: "moved_stop", label: "¿Moviste el stop loss?" },
  { key: "closed_early", label: "¿Cerraste antes de tiempo?" },
  { key: "fomo", label: "¿Entraste por FOMO?" },
  { key: "revenge_trade", label: "¿Fue revenge trading?" },
] as const;

export const REVIEW_TEXTS = [
  { key: "entry_reason", label: "Motivo de entrada" },
  { key: "setup_rationale", label: "Justificación del setup" },
  { key: "exit_reason", label: "Motivo de salida" },
  { key: "mistakes", label: "Errores cometidos" },
  { key: "lessons", label: "Lecciones aprendidas" },
  { key: "notes", label: "Comentarios" },
] as const;

export const TIMEFRAMES = ["1m", "2m", "3m", "5m", "15m", "30m", "1h", "4h", "D"] as const;

const LOCALE = "es-UY";

/** Precio sin ceros sobrantes (hasta 4 decimales para promedios). */
export function formatPrice(value: string | number | null | undefined, maxDigits = 4): string {
  if (value === null || value === undefined || value === "") return "—";
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDigits }).format(Number(value));
}

/** Importe con signo explícito: +$ 1.000,00 / −$ 250,00. */
export function formatPnl(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    signDisplay: "exceptZero",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Number(value))
    .replace("-", "−");
}

export function formatR(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n))}R`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours} h ${String(rest).padStart(2, "0")} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} d ${hours % 24} h`;
}

/** Clase de color para un resultado: verde/rojo solo cuando significa algo. */
export function pnlClass(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "text-faint";
  const n = Number(value);
  return n > 0 ? "text-profit" : n < 0 ? "text-loss" : "text-muted";
}
