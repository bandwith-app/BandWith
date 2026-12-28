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
// A TRANSFER (the purchase moved to another app user) carries no product: the
// receiving customer's live subscriptions are read from RevenueCat's REST API
// v2 (REVENUECAT_API_KEY, REVENUECAT_PROJECT_ID) and applied as normal events
// for the new payer and their band_id attribute; they carry who it moved from
// (transfer_from), so the database finds the account it was (migration 243:
// RevenueCat's v2 id is the latest transaction, not the original the webhooks
// key by). Errors go to the logs, with
// the setting to check, and answer 500 so RevenueCat resends (idempotent).
// Three calls with a wrong Authorization, or errors, in a day reach the owner (347); one with none is anybody's.
// Deploy with --no-verify-jwt.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { needsProducts, parseProducts, revenueCatAuthorized, revenueCatEvent, revenueCatTransfer, transferEvents } from "../_shared/billing.ts";
import { revenueCatApi } from "../_shared/revenuecat-deno.ts";
import { adminClient, reply, setting, trouble } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  if (!revenueCatAuthorized(req.headers.get("Authorization"), Deno.env.get("REVENUECAT_WEBHOOK_AUTH"))) {
    if (req.headers.get("Authorization")) await trouble(adminClient(), "revenuecat-webhook 401");
    return reply({ error: "unauthorized" }, 401);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "json" }, 400);
  }
  const admin = adminClient();
  // TRANSFER: apply the receiving customer's subscriptions first (a resent
  // TRANSFER applies them even though the TRANSFER itself is recorded already).
  const transfer = revenueCatTransfer(body);
  const moved: unknown[] = [];
  const problems: string[] = [];
  if (transfer && transfer.to.length) {
    const key = Deno.env.get("REVENUECAT_API_KEY");
    const project = Deno.env.get("REVENUECAT_PROJECT_ID");
    if (!key || !project) {
      problems.push("TRANSFER needs REVENUECAT_API_KEY and REVENUECAT_PROJECT_ID");
    } else {
      const { events, errors } = await transferEvents(transfer, revenueCatApi(key, project));
      problems.push(...errors);
      for (const t of events) {
        const { data, error } = await admin.rpc("bw_billing_apply", { p_provider: t.provider, p_event: t.event, p_sandbox: t.sandbox });
        if (error) problems.push(`${t.event.event_id}: apply failed`);
        else moved.push({ event_id: t.event.event_id, ...(data as Record<string, unknown>) });
      }
    }
    for (const p of problems) console.error(`revenuecat-webhook TRANSFER ${transfer.event_id}: ${p}`);
  }
  // A product change needs the products to tell an upgrade (applied now) from the rest.
  const products = needsProducts(body) ? parseProducts(await setting(admin, "billing_products")) : {};
  const rc = revenueCatEvent(body, products);
  if (!rc) return reply({ ignored: true });
  const { data, error } = await admin.rpc("bw_billing_apply", { p_provider: rc.provider, p_event: rc.event, p_sandbox: rc.sandbox });
  if (error || problems.length) await trouble(admin, "revenuecat-webhook 500");
  if (error) return reply({ error: "apply" }, 500);
  if (transfer) return reply({ ...(data as Record<string, unknown>), transfer: moved, errors: problems }, problems.length ? 500 : 200);
  return reply(data);
});
