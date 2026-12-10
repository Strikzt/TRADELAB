"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/env";
import { fail, formToObject, fromZod, ok, type ActionResult } from "@/lib/actions";
import {
  emailSchema,
  fullNameSchema,
  passwordSchema,
  safeNext,
  timezoneSchema,
  usernameSchema,
} from "@/lib/validation/common";

async function origin() {
  const h = await headers();
  return h.get("origin") ?? siteUrl();
}

// ---------------------------------------------------------------------------
// Ingresar
// ---------------------------------------------------------------------------
const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: "Ingresá tu contraseña." }).min(1, { error: "Ingresá tu contraseña." }),
  next: z.string().optional(),
});

export async function login(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const values = formToObject(formData);
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    if (error.code === "email_not_confirmed") {
      return fail("Todavía no confirmaste tu email. Abrí el enlace que te enviamos al registrarte.");
    }
    if (error.code === "invalid_credentials") return fail("Email o contraseña incorrectos.", undefined, values);
    if (error.status === 429) return fail("Demasiados intentos. Esperá unos minutos y probá de nuevo.");
    return fail("No se pudo iniciar sesión. Probá de nuevo en un momento.");
  }

  redirect(safeNext(parsed.data.next));
}

// ---------------------------------------------------------------------------
// Registro (queda pendiente de aprobación del admin)
// ---------------------------------------------------------------------------
const registerSchema = z
  .object({
    full_name: fullNameSchema,
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    password_confirm: z.string({ error: "Repetí la contraseña." }),
    timezone: timezoneSchema.optional(),
  })
  .refine((d) => d.password === d.password_confirm, {
    path: ["password_confirm"],
    error: "Las contraseñas no coinciden.",
  });

export async function register(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const values = formToObject(formData);
  const parsed = registerSchema.safeParse(values);
  if (!parsed.success) return fromZod(parsed.error, values);
  const { email, password, full_name, username, timezone } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await origin()}/auth/confirm?next=/`,
      data: { full_name, username, timezone: timezone ?? "America/Montevideo" },
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return fail(
        "La contraseña es demasiado débil. Usá una más larga o con más variedad.",
        { password: ["Contraseña demasiado débil."] },
        values,
      );
    }
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return fail("Ya hay una cuenta con ese email. Ingresá o recuperá tu contraseña.", undefined, values);
    }
    if (error.status === 429) return fail("Se alcanzó el límite de emails por hora. Probá más tarde.");
    return fail("No se pudo crear la cuenta. Probá de nuevo en un momento.");
  }

  // Si la confirmación de email está desactivada en Supabase, ya hay sesión.
  if (data.session) redirect("/pendiente");

  return ok(
    `Te enviamos un email a ${email}. Abrí el enlace para confirmar tu cuenta; después un administrador la aprueba.`,
  );
}

// ---------------------------------------------------------------------------
// Recuperar / restablecer contraseña
// ---------------------------------------------------------------------------
export async function requestPasswordReset(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = z.object({ email: emailSchema }).safeParse(formToObject(formData));
  if (!parsed.success) return fromZod(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${await origin()}/auth/confirm?next=/restablecer`,
  });
  if (error?.status === 429) return fail("Se alcanzó el límite de emails por hora. Probá más tarde.");

  // Mismo mensaje exista o no la cuenta (no revela qué emails están registrados).
  return ok("Si ese email tiene cuenta, te llega un enlace para crear una contraseña nueva.");
}

const resetSchema = z
  .object({ password: passwordSchema, password_confirm: z.string() })
  .refine((d) => d.password === d.password_confirm, {
    path: ["password_confirm"],
    error: "Las contraseñas no coinciden.",
  });

export async function resetPassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = resetSchema.safeParse(formToObject(formData));
  if (!parsed.success) return fromZod(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return fail("La contraseña nueva tiene que ser distinta de la anterior.");
    if (error.code === "weak_password") return fail("La contraseña es demasiado débil.");
    return fail("No se pudo cambiar la contraseña. Pedí un enlace nuevo.");
  }
  redirect("/");
}

// ---------------------------------------------------------------------------
// Salir
// ---------------------------------------------------------------------------
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
