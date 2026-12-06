// RevenueCat webhooks (App Store and Play purchases) → bw_billing_apply
// (paid plans L7, plan §0.5).
//
// POST /functions/v1/revenuecat-webhook, from RevenueCat only: the
// Authorization header must be REVENUECAT_WEBHOOK_AUTH, the value set in
// RevenueCat's webhook settings (≥ 24 characters). Anything else gets 401.
// The app user id is the payer's user id; the band is the subscriber
// attribute band_id set before the purchase. A product change to a higher
// plan in the App Store applies at once (L7b, migration 225). Paddle purchases come through
// paddle-webhook, so RevenueCat's copy of them is ignored. Sandbox events
// touch only the listed test bands (plan_settings.billing_sandbox).
// Deploy with --no-verify-jwt.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { needsProducts, parseProducts, revenueCatAuthorized, revenueCatEvent } from "../_shared/billing.ts";
import { adminClient, reply, setting } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  if (!revenueCatAuthorized(req.headers.get("Authorization"), Deno.env.get("REVENUECAT_WEBHOOK_AUTH"))) {
    return reply({ error: "unauthorized" }, 401);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "json" }, 400);
  }
  const admin = adminClient();
  // A product change needs the products to tell an upgrade (applied now) from the rest.
  const products = needsProducts(body) ? parseProducts(await setting(admin, "billing_products")) : {};
  const rc = revenueCatEvent(body, products);
  if (!rc) return reply({ ignored: true });
  const { data, error } = await admin.rpc("bw_billing_apply", { p_provider: rc.provider, p_event: rc.event, p_sandbox: rc.sandbox });
  if (error) return reply({ error: "apply" }, 500);
  return reply(data);
});
