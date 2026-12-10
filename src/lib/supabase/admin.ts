import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseSecretKey, supabaseUrl } from "@/lib/env";
import type { Database } from "@/lib/types/database";

/**
 * Cliente con la clave secreta: SALTEA RLS. Usar solo en Server Actions que ya
 * verificaron que quien llama es admin, y solo para lo que RLS no puede hacer
 * (por ejemplo, borrar un usuario de Auth).
 */
export function createAdminClient() {
  return createClient<Database>(supabaseUrl(), supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
