import { z } from "zod";

export const emailSchema = z
  .string({ error: "Ingresá tu email." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Ingresá un email válido." }));

export const passwordSchema = z
  .string({ error: "Ingresá una contraseña." })
  .min(8, { error: "La contraseña tiene que tener al menos 8 caracteres." })
  .max(72, { error: "La contraseña puede tener hasta 72 caracteres." });

export const usernameSchema = z
  .string({ error: "Elegí un nombre de usuario." })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, {
    error: "Entre 3 y 24 caracteres: letras minúsculas, números o guion bajo.",
  });

export const fullNameSchema = z
  .string({ error: "Ingresá tu nombre." })
  .trim()
  .min(2, { error: "El nombre es demasiado corto." })
  .max(80, { error: "El nombre puede tener hasta 80 caracteres." });

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .refine(isValidTimeZone, { error: "Zona horaria inválida." });

/** Solo rutas internas (evita redirecciones abiertas). */
export function safeNext(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
