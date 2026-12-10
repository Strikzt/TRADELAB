"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { fail, formToObject, fromDbError, fromZod, ok, type ActionResult } from "@/lib/actions";
import { fullNameSchema, timezoneSchema, usernameSchema } from "@/lib/validation/common";

const profileSchema = z.object({
  full_name: fullNameSchema,
  username: usernameSchema,
  timezone: timezoneSchema,
  week_start: z.enum(["monday", "sunday"], { error: "Elegí un día." }),
  pnl_display: z.enum(["usd", "r"], { error: "Elegí una opción." }),
});

export async function updateProfile(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const me = await requireMember();
  const values = formToObject(formData);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);

  const { full_name, username, timezone, week_start, pnl_display } = parsed.data;
  const current = (me.preferences && typeof me.preferences === "object" && !Array.isArray(me.preferences)
    ? me.preferences
    : {}) as Record<string, unknown>;

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name, username, timezone, preferences: { ...current, week_start, pnl_display } })
    .eq("id", me.id);

  if (error) {
    if (error.code === "23505") {
      return fail("Ese usuario ya lo tiene otra persona.", { username: ["Ya está tomado."] }, values);
    }
    return fromDbError(error, "No se pudo guardar el perfil.");
  }

  revalidatePath("/", "layout");
  return ok("Perfil guardado.");
}

const avatarPath = z.string().regex(/^[0-9a-f-]{36}\/avatar-\d+\.(png|jpg|webp)$/);

export async function setAvatar({ path }: { path: string }): Promise<ActionResult> {
  const me = await requireMember();
  if (!avatarPath.safeParse(path).success || !path.startsWith(`${me.id}/`)) {
    return fail("Archivo inválido.");
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", me.id);
  if (error) return fromDbError(error, "No se pudo guardar la foto.");

  if (me.avatar_path && me.avatar_path !== path) {
    await supabase.storage.from("avatars").remove([me.avatar_path]);
  }
  revalidatePath("/", "layout");
  return ok("Foto actualizada.");
}

export async function removeAvatar(): Promise<ActionResult> {
  const me = await requireMember();
  if (!me.avatar_path) return ok();
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", me.id);
  if (error) return fromDbError(error, "No se pudo quitar la foto.");
  await supabase.storage.from("avatars").remove([me.avatar_path]);
  revalidatePath("/", "layout");
  return ok("Foto quitada.");
}
