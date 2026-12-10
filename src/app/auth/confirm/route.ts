import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/validation/common";

/**
 * Destino de los enlaces de email (confirmación, recuperación).
 * Acepta los dos formatos de Supabase:
 *   ?token_hash=…&type=…  (recomendado: funciona aunque se abra en otro dispositivo)
 *   ?code=…               (flujo PKCE por defecto)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  const supabase = await createClient();
  let failed = true;

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    failed = Boolean(error);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
  }

  const destination = failed ? "/login?error=enlace" : type === "recovery" ? "/restablecer" : next;
  return NextResponse.redirect(new URL(destination, request.nextUrl.origin));
}
