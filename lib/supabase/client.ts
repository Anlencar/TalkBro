"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv, publicEnv } from "@/lib/env";

let browserClient: SupabaseClient | undefined;

/**
 * Cliente Supabase do navegador (singleton).
 * Um único cliente = uma única conexão Realtime, evitando assinaturas duplicadas.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (!browserClient) {
    assertPublicEnv();
    browserClient = createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
  }
  return browserClient;
}
