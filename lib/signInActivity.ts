/**
 * Purpose: records a real sign-in on the person's app_users row (last_login_at) through the database function touch_last_login()
 * (supabase/migrations/20261208120100_user_activity.sql), called once from the OAuth return (app/auth/callback/route.ts). It is best
 * effort: it never throws and never blocks signing in; when the function is missing (the migration was not run on this database) or
 * the call fails it only logs a short code. Unit-tested in lib/signInActivity.test.ts. Server-only use.
 */

/** The slice of the Supabase client used here (so tests can pass a fake). */
export type RpcClient = { rpc: (fn: string) => PromiseLike<{ error: { code?: string } | null }> };

/** Stamps the signed-in user's last sign-in time; returns true when it was recorded. */
export async function recordSignIn(client: RpcClient): Promise<boolean> {
  try {
    const { error } = await client.rpc("touch_last_login");
    if (!error) return true;
    console.warn(`[auth] could not record the sign-in time (${/^[A-Za-z0-9]{1,10}$/.test(error.code ?? "") ? error.code : "unknown"})`);
  } catch {
    console.warn("[auth] could not record the sign-in time");
  }
  return false;
}
