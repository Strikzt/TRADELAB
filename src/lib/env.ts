/**
 * Variables de entorno. Se leen de forma perezosa para que `next build`
 * no falle al generar las partes estáticas, y con mensajes claros si faltan.
 */

function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Falta la variable de entorno ${name}. Revisá .env.local (local) o las variables del sitio en Netlify.`,
    );
  }
  return value;
}

export function supabaseUrl(): string {
  return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function supabasePublishableKey(): string {
  return required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

/** Solo servidor. Nunca exponer al navegador. */
export function supabaseSecretKey(): string {
  return required("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);
}

/** URL pública del sitio, usada en los enlaces de los emails. */
export function siteUrl(): string {
  const url = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.URL ?? "http://localhost:3000";
  return url.replace(/\/$/, "");
}
