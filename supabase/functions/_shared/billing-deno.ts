// Deno side of the billing functions (paid plans L7): the secret-key client
// and the signed-in caller, made as owner-stats makes them (not imported
// from _shared/auth.ts, whose users ship with the 175 release step).
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export function adminClient(): SupabaseClient {
  let key = "";
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof keys?.default === "string") key = keys.default;
  } catch { /* the CLI's local stack: a single key */ }
  key ||= Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!key) throw new Error("Server is missing its secret key");
  return createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

/** A client acting as the signed-in caller (auth.uid() in RPCs), and the caller's id. */
export async function callerClient(req: Request, admin: SupabaseClient): Promise<{ user: SupabaseClient; userId: string; email: string | null } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return null;
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const user = createClient(Deno.env.get("SUPABASE_URL")!, apikey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  return { user, userId: data.user.id, email: data.user.email ?? null };
}

/** plan_settings values by key. */
export async function setting(admin: SupabaseClient, key: string): Promise<unknown> {
  const { data } = await admin.from("plan_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}

/**
 * 347: a payment function answered with an error. Counted per day; three of the same reach the owner
 * (bw_billing_alerts). Never in the way of the answer: before 347, or with the database down, nothing.
 */
export async function trouble(admin: SupabaseClient, what: string): Promise<void> {
  try {
    await admin.rpc("bw_billing_trouble", { p_what: what });
  } catch { /* the function's own log has it */ }
}
