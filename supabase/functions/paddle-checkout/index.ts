// What the app's Paddle.js checkout opens (paid plans L7, plan §9).
//
// POST /functions/v1/paddle-checkout {band_id, plan: "pro"|"bandleader", period: "month"|"year"}
// with the signed-in user's JWT. The server's offer (bw_checkout_offer, as
// the caller) decides whether the caller may buy and at which offering
// (founder or standard); the price id comes from plan_settings.billing_products.
// Returns {environment, clientToken, priceId, customData, email} for
// Paddle.Checkout.open, or {error} with the reason. In the sandbox only the
// listed test band can check out, even while plans_checkout is off.
// Secrets: PADDLE_ENV, PADDLE_CLIENT_TOKEN[_SANDBOX]. Deploy with --no-verify-jwt.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { checkoutChoice, paddleEnv, paddleSecretName, parseProducts, type CheckoutOffer } from "../_shared/billing.ts";
import { adminClient, callerClient, cors, reply, setting, trouble } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  const admin = adminClient();
  const caller = await callerClient(req, admin);
  if (!caller) return reply({ error: "not_signed_in" }, 401);
  let input: { band_id?: unknown; plan?: unknown; period?: unknown };
  try {
    input = await req.json();
  } catch {
    return reply({ error: "json" }, 400);
  }
  const bandId = typeof input.band_id === "string" ? input.band_id : "";
  const { data: offer, error } = await caller.user.rpc("bw_checkout_offer", { p_band_id: bandId, p_plan: input.plan });
  if (error) return reply({ error: "offer" }, 400);
  const env = paddleEnv(Deno.env.get("PADDLE_ENV"));
  const choice = checkoutChoice(offer as CheckoutOffer | null, parseProducts(await setting(admin, "billing_products")), input.period, env, {
    bandId,
    userId: caller.userId,
  });
  if (!choice.ok) {
    // 347: a plan on sale with no price behind it stops everybody.
    if (choice.reason === "no_product") await trouble(admin, "paddle-checkout no_product");
    return reply({ error: choice.reason }, 409);
  }
  const clientToken = Deno.env.get(paddleSecretName("PADDLE_CLIENT_TOKEN", env));
  if (!clientToken) {
    await trouble(admin, "paddle-checkout 503");
    return reply({ error: "not_configured" }, 503);
  }
  return reply({ environment: env, clientToken, priceId: choice.priceId, customData: choice.customData, email: caller.email });
});
