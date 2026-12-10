/** Utilidades de zona horaria sin dependencias (Intl). */

/** Minutos de diferencia entre la zona `timeZone` y UTC en el instante dado. */
export function tzOffsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Fecha (YYYY-MM-DD) de "hoy" en una zona horaria. */
export function todayIn(timeZone: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** Instante UTC que corresponde a la hora local `time` (HH:MM o HH:MM:SS) del día `date` en `timeZone`. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm, ss = 0] = time.split(":").map(Number);
  const naive = Date.UTC(y!, m! - 1, d!, hh!, mm!, ss);
  let result = naive - tzOffsetMinutes(timeZone, new Date(naive)) * 60000;
  // Segunda pasada para los días de cambio de horario
  result = naive - tzOffsetMinutes(timeZone, new Date(result)) * 60000;
  return new Date(result);
}

/** Fecha (YYYY-MM-DD) y hora (HH:MM:SS) locales de un instante en una zona horaria. */
export function utcToZonedParts(at: Date | string, timeZone: string): { date: string; time: string } {
  const instant = typeof at === "string" ? new Date(at) : at;
  const local = new Date(instant.getTime() + tzOffsetMinutes(timeZone, instant) * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 19) };
}

/** HH:MM en una zona horaria. */
export function formatTimeIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("es-UY", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}
