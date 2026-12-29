// What the app's Paddle.js checkout opens (paid plans L7, plan §9).
//
// POST /functions/v1/paddle-checkout {band_id, plan: "pro"|"bandleader", period: "month"|"year"}
// with the signed-in user's JWT. The server's offer (bw_checkout_offer, as
// the caller) decides whether the caller may buy and at which offering
// (founder or standard); the price id comes from plan_settings.billing_products.
// Returns {environment, clientToken, priceId, customData, email} for
// Paddle.Checkout.open, or {error} with the reason. In the sandbox only the
// listed test band can check out, even while plans_checkout is off.
// With {band_id, transaction_id} instead (347): the app says that payment is done; Paddle is asked, and a paid
// transaction of this caller for this band is written down (bw_payment_proved). Answers {proved}; false also while
// Paddle hasn't named its subscription yet, and the app asks again.
// Secrets: PADDLE_ENV, PADDLE_CLIENT_TOKEN[_SANDBOX], PADDLE_API_KEY[_SANDBOX]. Deploy with --no-verify-jwt.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { checkoutChoice, paddleApiBase, paddleEnv, paddleSecretName, parseProducts, transactionPaid, transactionPlan, transactionSubscription, type CheckoutOffer } from "../_shared/billing.ts";
import { adminClient, callerClient, cors, reply, setting, trouble } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  const admin = adminClient();
  const caller = await callerClient(req, admin);
  if (!caller) return reply({ error: "not_signed_in" }, 401);
  let input: { band_id?: unknown; plan?: unknown; period?: unknown; transaction_id?: unknown };
  try {
    input = await req.json();
  } catch {
    return reply({ error: "json" }, 400);
  }
  const bandId = typeof input.band_id === "string" ? input.band_id : "";
  const env = paddleEnv(Deno.env.get("PADDLE_ENV"));
  if (typeof input.transaction_id === "string") {
    const key = Deno.env.get(paddleSecretName("PADDLE_API_KEY", env));
    if (!key || !/^txn_[a-z0-9]+$/.test(input.transaction_id)) return reply({ proved: false });
    const res = await fetch(`${paddleApiBase(env)}/transactions/${input.transaction_id}`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
    const txn = res?.ok ? await res.json().catch(() => null) : null;
    const bought = transactionPlan(txn, parseProducts(await setting(admin, "billing_products")));
    if (!bought || !transactionPaid(txn, { bandId, userId: caller.userId }, Date.now())) return reply({ proved: false });
    const subscription = transactionSubscription(txn);
    const { error: unsaved } = await admin.rpc("bw_payment_proved", {
      p_user_id: caller.userId, p_band_id: bandId, p_plan: bought, p_transaction: input.transaction_id, p_subscription: subscription,
    });
    return reply({ proved: !unsaved && !!subscription });
  }
  const { data: offer, error } = await caller.user.rpc("bw_checkout_offer", { p_band_id: bandId, p_plan: input.plan });
  if (error) return reply({ error: "offer" }, 400);
  // 347: the plans are on sale and this function still points at Paddle's test side: nobody can pay on the web.
  if (env === "sandbox" && (offer as CheckoutOffer | null)?.ok && !(offer as CheckoutOffer).sandbox) await trouble(admin, "PADDLE_ENV is sandbox, the plans are on sale");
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
