"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fail, formToObject, fromDbError, fromZod, ok, type ActionResult } from "@/lib/actions";
import { emailSchema } from "@/lib/validation/common";
import type { UserRole, UserStatus } from "@/lib/types/database";

function done(message: string) {
  revalidatePath("/", "layout");
  return ok(message);
}

export async function setUserStatus({ id, status }: { id: string; status: UserStatus }): Promise<ActionResult> {
  const me = await requireAdmin();
  if (id === me.id && status !== "active") return fail("No podés desactivarte a vos mismo.");
  if (!["active", "disabled"].includes(status)) return fail("Estado inválido.");

  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ status }).eq("id", id).select("full_name, status");
  if (error) return fromDbError(error, "No se pudo cambiar el estado.");
  if (!data?.length) return fail("No se encontró el usuario.");
  return done(status === "active" ? `${data[0]!.full_name} ya tiene acceso.` : `${data[0]!.full_name} quedó sin acceso.`);
}

export async function setUserRole({ id, role }: { id: string; role: UserRole }): Promise<ActionResult> {
  await requireAdmin();
  if (!["admin", "member"].includes(role)) return fail("Rol inválido.");

  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").update({ role }).eq("id", id).select("full_name");
  if (error) return fromDbError(error, "No se pudo cambiar el rol.");
  if (!data?.length) return fail("No se encontró el usuario.");
  return done(role === "admin" ? `${data[0]!.full_name} ahora es admin.` : `${data[0]!.full_name} ahora es miembro.`);
}

/**
 * Elimina un usuario de Auth (y en cascada su perfil y cuentas vacías).
 * Solo si no tiene operaciones: si las tiene, se desactiva para conservar historial.
 */
export async function deleteUser({ id }: { id: string }): Promise<ActionResult> {
  const me = await requireAdmin();
  if (id === me.id) return fail("No podés eliminar tu propio usuario.");

  const supabase = await createClient();
  const { count } = await supabase.from("trades").select("id", { count: "exact", head: true }).eq("user_id", id);
  if (count) {
    return fail(
      `Tiene ${count} ${count === 1 ? "operación" : "operaciones"} registradas. Desactivalo para conservar el historial del grupo.`,
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return fail("Falta configurar SUPABASE_SECRET_KEY en el servidor para eliminar usuarios.");
  }

  // Limpia la foto de perfil (best effort)
  const { data: files } = await admin.storage.from("avatars").list(id);
  if (files?.length) await admin.storage.from("avatars").remove(files.map((f) => `${id}/${f.name}`));

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return fail("No se pudo eliminar el usuario. Si tiene datos asociados, desactivalo.");
  return done("Usuario eliminado.");
}

// ---------------------------------------------------------------------------
// Pre-aprobaciones por email
// ---------------------------------------------------------------------------
const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(["member", "admin"], { error: "Elegí un rol." }),
});

export async function preapproveEmail(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const values = formToObject(formData);
  const parsed = inviteSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);

  const supabase = await createClient();

  // Si ya está registrado y pendiente, se aprueba directamente.
  const { data: existing } = await supabase
    .from("profiles")
    .select("id, status")
    .eq("email", parsed.data.email)
    .maybeSingle();
  if (existing) {
    if (existing.status === "pending") {
      const { error } = await supabase
        .from("profiles")
        .update({ status: "active", role: parsed.data.role })
        .eq("id", existing.id);
      if (error) return fromDbError(error, "No se pudo aprobar.");
      return done("Ese email ya estaba registrado: quedó aprobado.");
    }
    return fail("Ese email ya tiene una cuenta en el grupo.", { email: ["Ya registrado."] }, values);
  }

  const { error } = await supabase
    .from("invitations")
    .insert({ email: parsed.data.email, role: parsed.data.role, invited_by: me.id });
  if (error) {
    if (error.code === "23505") return fail("Ese email ya está pre-aprobado.", { email: ["Ya pre-aprobado."] }, values);
    return fromDbError(error, "No se pudo pre-aprobar el email.");
  }
  return done(`${parsed.data.email} entra con acceso apenas confirme su registro.`);
}

export async function revokeInvitation({ id }: { id: string }): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase
    .from("invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("accepted_at", null);
  if (error) return fromDbError(error, "No se pudo revocar.");
  return done("Pre-aprobación revocada.");
}
