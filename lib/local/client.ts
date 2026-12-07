import { cookies } from "next/headers";
import { LOCAL_COOKIE } from "./mode";
import { Bucket, Query, purgeExpired, verifySession, type Ctx } from "./store";

/** Supabase-shaped client backed by ./.local-data. Only the subset the app uses. */
export function makeLocalClient(ctx: Ctx, onSignOut?: () => Promise<void> | void) {
  return {
    from: (table: string) => new Query(table, ctx),
    storage: { from: (bucket: string) => new Bucket(bucket, ctx) },
    auth: {
      async getUser() {
        return { data: { user: ctx.userId ? { id: ctx.userId, email: (ctx as Ctx & { email?: string }).email } : null }, error: null };
      },
      async signOut() {
        await onSignOut?.();
        return { error: null };
      },
      async exchangeCodeForSession() {
        return { data: null, error: { message: "Email links are not used in local mode." } };
      },
    },
  };
}

export async function createLocalServerClient() {
  purgeExpired();
  const store = await cookies();
  const user = verifySession(store.get(LOCAL_COOKIE)?.value);
  const ctx = { userId: user?.id ?? null, email: user?.email } as Ctx;
  return makeLocalClient(ctx, () => {
    try {
      store.delete(LOCAL_COOKIE);
    } catch {
      /* not in a mutable context */
    }
  });
}

export const createLocalAdminClient = () => makeLocalClient({ userId: null, admin: true });
