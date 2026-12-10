import type { z } from "zod";

/** Resultado uniforme de las Server Actions. */
export type ActionResult =
  | { ok: true; message?: string; /** Id del registro creado o editado, si aplica. */ id?: string }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** Valores enviados (sin contraseñas) para no vaciar el formulario. */
      values?: Record<string, string | undefined>;
    };

export const ok = (message?: string): ActionResult => ({ ok: true, message });

export const fail = (
  error: string,
  fieldErrors?: Record<string, string[] | undefined>,
  values?: Record<string, string | undefined>,
): ActionResult => ({ ok: false, error, fieldErrors, values: values && withoutSecrets(values) });

function withoutSecrets(values: Record<string, string | undefined>) {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(values)) if (!k.includes("password")) out[k] = v;
  return out;
}

export function fromZod(error: z.ZodError, values?: Record<string, string | undefined>): ActionResult {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fail("Revisá los campos marcados.", fieldErrors, values);
}

/**
 * Traduce errores de Postgres/Supabase a mensajes útiles. Los triggers de la
 * base ya devuelven mensajes en español; se priorizan.
 */
export function fromDbError(error: { message: string; code?: string } | null | undefined, fallback: string): ActionResult {
  if (!error) return fail(fallback);
  if (error.code === "23505") return fail("Ya existe un registro con ese nombre.");
  if (error.code === "23503") return fail("No se puede: hay datos que dependen de este registro.");
  if (error.code === "42501" || error.code === "23514" || error.code === "22023") {
    return fail(error.message.includes("row-level security") ? "No tenés permiso para hacer esto." : error.message);
  }
  return fail(fallback);
}

/** Convierte FormData en objeto plano (strings), vacíos → undefined. */
export function formToObject(formData: FormData): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("$ACTION")) continue;
    if (typeof value === "string") out[key] = value.trim() === "" ? undefined : value.trim();
  }
  return out;
}
