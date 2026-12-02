/* Cliente de administración de Supabase (llave service_role). Etapa 2: alta de cuentas y migración de contraseñas.
   - Solo servidor: la llave salta RLS. ESLint impide importarlo desde apps/web y packages/shared.
   - Sin SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY devuelve null; quien lo use decide qué responder.
   - Sin sesión persistente ni refresco: la API no actúa como usuario, solo administra. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../env";

export const adminClientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
} as const;

let admin: SupabaseClient | null = null;

export const hasSupabaseAdmin = (): boolean => !!env.SUPABASE_URL && !!env.SUPABASE_SERVICE_ROLE_KEY;

export const getSupabaseAdmin = (): SupabaseClient | null => {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  admin ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, adminClientOptions);
  return admin;
};
