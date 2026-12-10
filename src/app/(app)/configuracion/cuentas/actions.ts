"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fail, formToObject, fromDbError, fromZod, ok, type ActionResult } from "@/lib/actions";

const ACCOUNT_TYPES = ["personal", "prop_evaluation", "prop_funded", "demo", "other"] as const;

const money = z
  .string({ error: "Ingresá el saldo inicial." })
  .transform((s) => s.replace(/\s/g, "").replace(/,/g, "."))
  .refine((s) => /^\d{1,13}(\.\d{1,2})?$/.test(s), { error: "Usá un número con hasta 2 decimales, sin separador de miles." });

const accountSchema = z.object({
  id: z.uuid().optional(),
  name: z.string({ error: "Poné un nombre." }).trim().min(1, { error: "Poné un nombre." }).max(60),
  account_type: z.enum(ACCOUNT_TYPES, { error: "Elegí el tipo de cuenta." }),
  broker: z.string().trim().max(60).optional(),
  platform: z.string().trim().max(60).optional(),
  initial_balance: money,
  opened_on: z.iso.date({ error: "Fecha inválida." }).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export async function saveAccount(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const me = await requireMember();
  const values = formToObject(formData);
  const parsed = accountSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);

  const { id, ...data } = parsed.data;
  const row = {
    name: data.name,
    account_type: data.account_type,
    broker: data.broker ?? null,
    platform: data.platform ?? null,
    initial_balance: data.initial_balance, // string → numeric, sin pasar por float
    opened_on: data.opened_on ?? null,
    notes: data.notes ?? null,
  };

  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("trading_accounts").update(row).eq("id", id)
    : await supabase.from("trading_accounts").insert({ ...row, owner_id: me.id });

  if (error) {
    if (error.code === "23505") {
      return fail("Ya tenés una cuenta con ese nombre.", { name: ["Nombre repetido."] }, values);
    }
    return fromDbError(error, "No se pudo guardar la cuenta.");
  }

  revalidatePath("/", "layout");
  return ok(id ? "Cuenta actualizada." : "Cuenta creada.");
}

const commissionsSchema = z.object({
  accountId: z.uuid(),
  /** instrument_id → comisión por lado y por contrato; vacío = usar la del instrumento. */
  rates: z.record(
    z.uuid(),
    z
      .string()
      .transform((s) => s.replace(/\s/g, "").replace(/,/g, "."))
      .refine((s) => s === "" || /^\d{1,8}(\.\d{1,4})?$/.test(s), { error: "Hasta 4 decimales, sin negativos." }),
  ),
  /** Volver a aplicar la tarifa a los fills con comisión automática ya cargados. */
  reapply: z.boolean(),
});

/**
 * Comisiones propias de una cuenta. Por defecto solo valen para fills nuevos
 * (D14); con `reapply` también se recalculan los fills automáticos existentes.
 */
export async function saveAccountCommissions(input: z.input<typeof commissionsSchema>): Promise<ActionResult> {
  await requireMember();
  const parsed = commissionsSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) (fieldErrors[String(issue.path.at(-1))] ??= []).push(issue.message);
    return fail("Revisá las comisiones marcadas.", fieldErrors);
  }
  const { accountId, rates, reapply } = parsed.data;
  const supabase = await createClient();

  const upserts = Object.entries(rates)
    .filter(([, v]) => v !== "")
    .map(([instrument_id, commission_per_side]) => ({ account_id: accountId, instrument_id, commission_per_side }));
  const cleared = Object.entries(rates)
    .filter(([, v]) => v === "")
    .map(([id]) => id);

  if (upserts.length) {
    const { error } = await supabase.from("account_commissions").upsert(upserts).select("account_id");
    if (error) return fromDbError(error, "No se pudieron guardar las comisiones.");
  }
  if (cleared.length) {
    const { error } = await supabase
      .from("account_commissions")
      .delete()
      .eq("account_id", accountId)
      .in("instrument_id", cleared);
    if (error) return fromDbError(error, "No se pudieron guardar las comisiones.");
  }

  let message = "Comisiones guardadas. Se aplican a los fills nuevos.";
  if (reapply) {
    const { data, error } = await supabase.rpc("reapply_commissions", { p_account_id: accountId });
    if (error) return fromDbError(error, "Se guardaron las comisiones, pero no se pudieron reaplicar.");
    message = `Comisiones guardadas y reaplicadas a ${data} ${data === 1 ? "fill" : "fills"}.`;
  }

  revalidatePath("/", "layout");
  return ok(message);
}

export async function setAccountActive({ id, active }: { id: string; active: boolean }): Promise<ActionResult> {
  await requireMember();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trading_accounts")
    .update({ is_active: active })
    .eq("id", id)
    .select("id");
  if (error) return fromDbError(error, "No se pudo actualizar la cuenta.");
  if (!data?.length) return fail("No tenés permiso para modificar esta cuenta.");
  revalidatePath("/", "layout");
  return ok(active ? "Cuenta reactivada." : "Cuenta archivada.");
}

export async function deleteAccount({ id }: { id: string }): Promise<ActionResult> {
  await requireMember();
  const supabase = await createClient();

  const { count } = await supabase.from("trades").select("id", { count: "exact", head: true }).eq("account_id", id);
  if (count) {
    return fail(
      `Esta cuenta tiene ${count} ${count === 1 ? "operación" : "operaciones"}. Archivala en lugar de eliminarla para no perder el historial.`,
    );
  }

  const { data, error } = await supabase.from("trading_accounts").delete().eq("id", id).select("id");
  if (error) return fromDbError(error, "No se pudo eliminar la cuenta.");
  if (!data?.length) return fail("No tenés permiso para eliminar esta cuenta.");
  revalidatePath("/", "layout");
  return ok("Cuenta eliminada.");
}
