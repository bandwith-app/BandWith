// The payer's Paddle customer portal (paid plans L7, plan §9): cancel,
// change the card, invoices. No billing screens of our own.
//
// POST /functions/v1/paddle-portal {band_id} with the signed-in user's JWT.
// Only the payer of the band's Paddle subscription gets a session URL, and
// only when Paddle's customer has the caller's email (Paddle reuses a
// customer by email at checkout, F2 12-13); anyone else gets 404. Secrets: PADDLE_ENV, PADDLE_API_KEY[_SANDBOX].
// Deploy with --no-verify-jwt.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { paddleApiBase, paddleEnv, paddleSecretName, portalCustomerIsCaller } from "../_shared/billing.ts";
import { adminClient, callerClient, cors, reply } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  const admin = adminClient();
  const caller = await callerClient(req, admin);
  if (!caller) return reply({ error: "not_signed_in" }, 401);
  let bandId = "";
  try {
    const input = await req.json();
    bandId = typeof input?.band_id === "string" ? input.band_id : "";
  } catch {
    return reply({ error: "json" }, 400);
  }
  const { data: plan } = await admin.from("band_plans").select("billing_account_id").eq("band_id", bandId).maybeSingle();
  const { data: acct } = plan?.billing_account_id
    ? await admin.from("billing_accounts").select("provider, provider_customer_id, provider_subscription_id, payer_user_id")
      .eq("id", plan.billing_account_id).maybeSingle()
    : { data: null };
  if (!acct || acct.provider !== "paddle" || acct.payer_user_id !== caller.userId || !acct.provider_customer_id) {
    return reply({ error: "not_found" }, 404);
  }
  const env = paddleEnv(Deno.env.get("PADDLE_ENV"));
  const key = Deno.env.get(paddleSecretName("PADDLE_API_KEY", env));
  if (!key) return reply({ error: "not_configured" }, 503);
  const customerUrl = `${paddleApiBase(env)}/customers/${encodeURIComponent(acct.provider_customer_id)}`;
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const who = await fetch(customerUrl, { headers });
  if (!who.ok) return reply({ error: "paddle" }, 502);
  if (!portalCustomerIsCaller(await who.json(), caller.email)) return reply({ error: "not_found" }, 404);
  const res = await fetch(`${customerUrl}/portal-sessions`, {
    method: "POST",
    headers,
    body: JSON.stringify({ subscription_ids: acct.provider_subscription_id ? [acct.provider_subscription_id] : [] }),
  });
  if (!res.ok) return reply({ error: "paddle" }, 502);
  const body = await res.json();
  const url = body?.data?.urls?.general?.overview;
  return typeof url === "string" ? reply({ url }) : reply({ error: "paddle" }, 502);
});
