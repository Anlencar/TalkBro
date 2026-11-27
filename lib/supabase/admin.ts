import "server-only";

import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Cliente com service_role — ignora RLS.
 * Use SOMENTE no servidor e SEMPRE depois de verificar a autorização
 * (ex.: is_platform_admin). O import "server-only" quebra o build se
 * este módulo for importado por um componente de cliente.
 */
export function createSupabaseAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada no servidor.");
  return createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
