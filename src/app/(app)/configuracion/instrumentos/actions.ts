"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fail, formToObject, fromDbError, fromZod, ok, type ActionResult } from "@/lib/actions";

const normalize = (s: string) => s.replace(/\s/g, "").replace(/,/g, ".");
const positive = (label: string) =>
  z
    .string({ error: `Ingresá ${label}.` })
    .transform(normalize)
    .refine((s) => /^\d{1,10}(\.\d{1,8})?$/.test(s) && Number(s) > 0, { error: "Número mayor que 0, con punto o coma decimal." });

const instrumentSchema = z.object({
  id: z.uuid().optional(),
  symbol: z
    .string({ error: "Ingresá el símbolo." })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,10}$/, { error: "Letras y números, hasta 10." }),
  name: z.string({ error: "Ingresá el nombre." }).trim().min(2, { error: "Muy corto." }).max(80),
  exchange: z.string({ error: "Ingresá el exchange." }).trim().min(2, { error: "Muy corto." }).max(20),
  asset_class: z.enum(["index", "energy", "metal", "rates", "currency", "agriculture", "crypto", "other"]),
  tick_size: positive("el tick"),
  point_value: positive("el valor por punto"),
  default_commission_per_side: z
    .string()
    .optional()
    .transform((s) => (s ? normalize(s) : "0"))
    .refine((s) => /^\d{1,8}(\.\d{1,4})?$/.test(s), { error: "Hasta 4 decimales, sin negativos." }),
  is_micro: z.literal("on").optional(),
  is_active: z.literal("on").optional(),
});

/** Crea o edita un instrumento (solo admin). Cambiar tick o multiplicador recalcula sus operaciones en la base. */
export async function saveInstrument(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const values = formToObject(formData);
  const parsed = instrumentSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);
  const { id, is_micro, is_active, ...data } = parsed.data;
  const row = { ...data, is_micro: Boolean(is_micro), is_active: Boolean(is_active) };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("instruments").update(row).eq("id", id)
    : await supabase.from("instruments").insert(row);
  if (error) {
    if (error.code === "23505") return fail("Ya existe un instrumento con ese símbolo.", { symbol: ["Símbolo repetido."] }, values);
    return fromDbError(error, "No se pudo guardar el instrumento.");
  }
  revalidatePath("/", "layout");
  return ok(id ? "Instrumento actualizado." : "Instrumento creado.");
}

const time = z
  .string({ error: "Ingresá la hora." })
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Formato HH:MM, de 00:00 a 23:59." });

const sessionSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string({ error: "Ingresá el nombre." }).trim().min(1, { error: "Ingresá el nombre." }).max(40),
    start_time: time,
    end_time: time,
    color: z
      .string()
      .optional()
      .transform((s) => (s ? s : null))
      .refine((s) => s === null || /^#[0-9a-fA-F]{6}$/.test(s), { error: "Color inválido." }),
    sort_order: z.coerce.number({ error: "Número entero." }).int({ error: "Número entero." }).min(-100).max(100),
    is_active: z.literal("on").optional(),
  })
  .refine((s) => s.start_time !== s.end_time, { error: "El inicio y el fin no pueden ser iguales.", path: ["end_time"] });

/**
 * Crea o edita una sesión de mercado (solo admin), siempre en hora de Nueva
 * York. La base reasigna la sesión de las operaciones que no la tienen elegida a mano.
 */
export async function saveSession(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const values = formToObject(formData);
  const parsed = sessionSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);
  const { id, is_active, ...data } = parsed.data;
  const row = { ...data, timezone: "America/New_York", is_active: Boolean(is_active) };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("trading_sessions").update(row).eq("id", id)
    : await supabase.from("trading_sessions").insert(row);
  if (error) {
    if (error.code === "23505") return fail("Ya existe una sesión con ese nombre.", { name: ["Nombre repetido."] }, values);
    return fromDbError(error, "No se pudo guardar la sesión.");
  }
  revalidatePath("/", "layout");
  return ok(id ? "Sesión actualizada. Las operaciones con sesión automática se reasignaron." : "Sesión creada.");
}

/** Borra una sesión. Las operaciones que la tenían elegida a mano quedan sin sesión. */
export async function deleteSession(input: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const id = z.uuid().safeParse(input.id);
  if (!id.success) return fail("Sesión inválida.");
  const supabase = await createClient();
  const { error } = await supabase.from("trading_sessions").delete().eq("id", id.data);
  if (error) return fromDbError(error, "No se pudo borrar la sesión.");
  revalidatePath("/", "layout");
  return ok("Sesión borrada.");
}
