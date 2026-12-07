import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isLocalMode } from "@/lib/local/mode";
import { createLocalServerClient } from "@/lib/local/client";

/** Session-bound client: every query runs as the signed-in user, so RLS applies. */
export async function createClient(): Promise<SupabaseClient> {
  // Local mode (NEXT_PUBLIC_LOCAL_MODE=1): file-backed stand-in, no Supabase needed.
  if (isLocalMode()) return (await createLocalServerClient()) as unknown as SupabaseClient;

  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll(list) {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            /* called from a Server Component; the proxy refreshes the session */
          }
        },
      },
    },
  );
}

export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return { supabase, user: data.user };
}
