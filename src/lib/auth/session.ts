import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/lib/types/database";

/**
 * Capa de acceso a la sesión. Toda página o acción privada pasa por acá.
 * La seguridad real la da RLS en la base; esto define a dónde se redirige.
 */

/** Perfil del usuario logueado (o null). Memoizado por request. */
export const getCurrentProfile = cache(async (): Promise<ProfileRow | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return profile ?? null;
});

/** Exige un miembro activo; si no, lo manda a login o a la pantalla de espera. */
export async function requireMember(): Promise<ProfileRow> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.status !== "active") redirect("/pendiente");
  return profile;
}

/** Exige un admin activo. */
export async function requireAdmin(): Promise<ProfileRow> {
  const profile = await requireMember();
  if (profile.role !== "admin") redirect("/");
  return profile;
}
