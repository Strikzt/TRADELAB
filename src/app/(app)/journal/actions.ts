"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fail, fromDbError, ok, type ActionResult } from "@/lib/actions";
import { tradeSchema } from "@/lib/validation/trade";
import { zonedToUtc } from "@/lib/time";

/** Errores de zod con la ruta completa (ej. "executions.2.price") para marcar cada campo. */
function fieldErrorsOf(error: z.ZodError): ActionResult {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fail("Revisá los campos marcados.", fieldErrors);
}

/**
 * Crea o edita una operación completa (fills, review, etiquetas) en una sola
 * transacción con la función save_trade de la base. Los resultados los calcula
 * la base. Las horas llegan en la zona del perfil y se guardan en UTC.
 */
export async function saveTrade(input: unknown): Promise<ActionResult> {
  const me = await requireMember();
  const parsed = tradeSchema.safeParse(input);
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  const d = parsed.data;

  const payload = {
    id: d.id ?? null,
    account_id: d.account_id,
    instrument_id: d.instrument_id,
    direction: d.direction,
    contract_code: d.contract_code ?? null,
    strategy_id: d.strategy_id ?? null,
    setup_id: d.setup_id ?? null,
    session_id: d.session_id ?? null,
    session_is_manual: Boolean(d.session_id),
    timeframe: d.timeframe ?? null,
    planned_stop: d.planned_stop ?? null,
    planned_target: d.planned_target ?? null,
    initial_risk: d.initial_risk ?? null,
    slippage: d.slippage ?? null,
    executions: d.executions.map((e) => ({
      id: e.id ?? null,
      side: e.side,
      quantity: e.quantity,
      price: e.price,
      executed_at: zonedToUtc(e.date, e.time, me.timezone).toISOString(),
      commission: e.commission ?? null,
      fees: e.fees ?? null,
    })),
    review: d.review,
    tag_ids: d.tag_ids,
  };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_trade", { p: payload });
  if (error) {
    if (error.code === "23503") return fail("La estrategia, setup, sesión o etiqueta elegida ya no existe. Recargá la página.");
    return fromDbError(error, "No se pudo guardar la operación.");
  }

  revalidatePath("/", "layout");
  return { ok: true, message: d.id ? "Operación actualizada." : "Operación guardada.", id: data };
}

const catalogItemSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("strategy"), name: z.string().trim().min(1, { error: "Poné un nombre." }).max(60) }),
  z.object({
    kind: z.literal("setup"),
    name: z.string().trim().min(1, { error: "Poné un nombre." }).max(60),
    strategy_id: z.uuid().nullable(),
  }),
  z.object({
    kind: z.literal("tag"),
    name: z.string().trim().min(1, { error: "Poné un nombre." }).max(40),
    tag_kind: z.enum(["condition", "mistake", "general"]),
  }),
]);

/** Crea una estrategia, setup o etiqueta desde el formulario de operación. */
export async function createCatalogItem(input: z.input<typeof catalogItemSchema>): Promise<ActionResult> {
  const me = await requireMember();
  const parsed = catalogItemSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Nombre inválido.");
  const item = parsed.data;
  const supabase = await createClient();

  const result =
    item.kind === "strategy"
      ? await supabase.from("strategies").insert({ name: item.name, created_by: me.id }).select("id").single()
      : item.kind === "setup"
        ? await supabase
            .from("setups")
            .insert({ name: item.name, strategy_id: item.strategy_id, created_by: me.id })
            .select("id")
            .single()
        : await supabase
            .from("tags")
            .insert({ name: item.name, kind: item.tag_kind, created_by: me.id })
            .select("id")
            .single();

  if (result.error) {
    if (result.error.code === "23505") return fail("Ya existe uno con ese nombre.");
    return fromDbError(result.error, "No se pudo crear.");
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Creado.", id: result.data.id };
}

const idSchema = z.object({ id: z.uuid() });

/** Borra una operación (fills, review, etiquetas en cascada) y sus capturas en Storage. */
export async function deleteTrade(input: { id: string }): Promise<ActionResult> {
  await requireMember();
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Operación inválida.");

  const supabase = await createClient();
  const { data: images } = await supabase.from("trade_images").select("storage_path").eq("trade_id", parsed.data.id);

  const { data, error } = await supabase.from("trades").delete().eq("id", parsed.data.id).select("id");
  if (error) return fromDbError(error, "No se pudo eliminar la operación.");
  if (!data?.length) return fail("No tenés permiso para eliminar esta operación.");

  if (images?.length) {
    await supabase.storage.from("trade-images").remove(images.map((i) => i.storage_path));
  }

  revalidatePath("/", "layout");
  return ok("Operación eliminada.");
}

const imageSchema = z.object({
  tradeId: z.uuid(),
  path: z.string().min(1).max(300),
  caption: z
    .string()
    .max(300, { error: "Hasta 300 caracteres." })
    .optional()
    .transform((s) => (s && s.trim() !== "" ? s.trim() : null)),
});

/**
 * Registra una captura ya subida a Storage desde el navegador (las Server
 * Actions limitan el cuerpo a 1 MB; las capturas pueden pesar hasta 5 MB).
 */
export async function registerTradeImage(input: z.input<typeof imageSchema>): Promise<ActionResult> {
  const me = await requireMember();
  const parsed = imageSchema.safeParse(input);
  if (!parsed.success) return fail("Captura inválida.");
  const { tradeId, path, caption } = parsed.data;

  const supabase = await createClient();
  const { data: trade } = await supabase.from("trades").select("user_id").eq("id", tradeId).maybeSingle();
  const expectedPrefix = trade ? `${trade.user_id}/${tradeId}/` : null;
  const validPath = expectedPrefix !== null && path.startsWith(expectedPrefix) && !path.includes("..");

  if (!validPath) {
    await supabase.storage.from("trade-images").remove([path]);
    return fail("No se pudo asociar la captura a la operación.");
  }

  const { count } = await supabase.from("trade_images").select("id", { count: "exact", head: true }).eq("trade_id", tradeId);
  const { error } = await supabase.from("trade_images").insert({
    trade_id: tradeId,
    storage_path: path,
    caption,
    sort_order: count ?? 0,
    created_by: me.id,
  });
  if (error) {
    await supabase.storage.from("trade-images").remove([path]);
    return fromDbError(error, "No se pudo guardar la captura.");
  }

  revalidatePath("/", "layout");
  return ok("Captura agregada.");
}

export async function deleteTradeImage(input: { id: string }): Promise<ActionResult> {
  await requireMember();
  const parsed = idSchema.safeParse(input);
  if (!parsed.success) return fail("Captura inválida.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trade_images")
    .delete()
    .eq("id", parsed.data.id)
    .select("storage_path");
  if (error) return fromDbError(error, "No se pudo eliminar la captura.");
  if (!data?.length) return fail("No tenés permiso para eliminar esta captura.");

  await supabase.storage.from("trade-images").remove(data.map((i) => i.storage_path));
  revalidatePath("/", "layout");
  return ok("Captura eliminada.");
}
