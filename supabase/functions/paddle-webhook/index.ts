// Paddle notifications → bw_billing_apply (paid plans L7, plan §9).
//
// POST /functions/v1/paddle-webhook, from Paddle only: the Paddle-Signature
// header is checked against the destination's secret (PADDLE_WEBHOOK_SECRET,
// or PADDLE_WEBHOOK_SECRET_SANDBOX while PADDLE_ENV is not "production").
// A bad signature gets 401 and nothing is read. Every event is stored once;
// subscription events write the band's plan in the database's single writer
// (migration 224), the rest are recorded. The plan is the price paid: the
// event carries the item's price id and the database maps it (240); the
// checkout's custom_data sku is only compared. In the sandbox only the listed
// test bands are touched (plan_settings.billing_sandbox).
// Three wrong signatures or database errors in a day reach the owner (347); a call
// with no signature is anybody's and leaves nothing. A live event while PADDLE_ENV
// is not "production" (it opens with the live secret) is told at the first one.
// Deploy with --no-verify-jwt (Paddle sends no JWT).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { paddleEnv, paddleEvent, paddleSecretName, verifyPaddleSignature } from "../_shared/billing.ts";
import { adminClient, reply, trouble } from "../_shared/billing-deno.ts";

serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "method" }, 405);
  const env = paddleEnv(Deno.env.get("PADDLE_ENV"));
  const secret = Deno.env.get(paddleSecretName("PADDLE_WEBHOOK_SECRET", env)) ?? "";
  const raw = await req.text();
  const signature = req.headers.get("Paddle-Signature");
  const now = Math.floor(Date.now() / 1000);
  if (!(await verifyPaddleSignature(signature, raw, secret, now))) {
    if (signature) {
      const live = env === "sandbox" ? Deno.env.get(paddleSecretName("PADDLE_WEBHOOK_SECRET", "production")) ?? "" : "";
      const forgotten = await verifyPaddleSignature(signature, raw, live, now);
      await trouble(adminClient(), forgotten ? "PADDLE_ENV is sandbox, live payments are arriving" : "paddle-webhook 401");
    }
    return reply({ error: "signature" }, 401);
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: "json" }, 400);
  }
  const event = paddleEvent(body);
  if (!event) return reply({ ignored: true });
  const admin = adminClient();
  const { data, error } = await admin.rpc("bw_billing_apply", { p_provider: "paddle", p_event: event, p_sandbox: env === "sandbox" });
  // A database error is retried by Paddle; a refusal is stored and answered 200.
  if (error) {
    await trouble(admin, "paddle-webhook 500");
    return reply({ error: "apply" }, 500);
  }
  return reply(data);
});
