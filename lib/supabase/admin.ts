import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isLocalMode } from "@/lib/local/mode";
import { createLocalAdminClient } from "@/lib/local/client";

/** Service-role client. ONLY for the scheduled cleanup route. Never import from client code. */
export function createAdminClient(): SupabaseClient {
  if (isLocalMode()) return createLocalAdminClient() as unknown as SupabaseClient;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
