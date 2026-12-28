// Paid plans L7 (docs/plans/paid-plans.md §0.5, §9): the rules of the billing
// edge functions, kept apart from Deno and the network so the app's suite
// loads them as they are (src/lib/__tests__/billing.test.ts). No imports.
//
// Every provider's event becomes one shape (BillingEvent) and goes to the
// database's single writer, bw_billing_apply (migration 224). No price, no
// price id and no secret is here: price ids live in plan_settings, secrets
// in the functions' environment. A Paddle event's plan is its price id,
// mapped in the database (240), never the checkout's custom_data.

export type BillingStatus = "active" | "trialing" | "past_due" | "paused" | "canceled" | "ended";
export type Provider = "paddle" | "apple" | "google";

export interface BillingEvent {
  event_id: string;
  type: string;
  occurred_at: string;
  /** refund (244, F12): a full refund or chargeback of a subscription: its plan ends now. */
  kind: "subscription" | "record" | "refund";
  subscription_id?: string | null;
  customer_id?: string | null;
  payer_user_id?: string | null;
  band_id?: string | null;
  sku?: string | null;
  /** Paddle: the subscription item's price id; the database maps it to the sku (migration 240). */
  price_id?: string | null;
  /** Paddle: how many items the subscription has (one, from our checkout). */
  item_count?: number;
  /** Paddle: the checkout's custom_data sku, written by the browser: compared, never trusted. */
  metadata_sku?: string | null;
  status?: BillingStatus;
  period_end?: string | null;
  cancel_at?: string | null;
  /** RevenueCat (243, F8/F9): a cancellation or a scheduled pause: the account keeps its status, only its end is set. */
  keep_status?: boolean;
  /** RevenueCat TRANSFER (243, F3): the app users it moved from, to find the account it was. */
  transfer_from?: string[];
  /**
   * RevenueCat PRODUCT_CHANGE the store applies at the next renewal (a downgrade, a change of
   * period): a record naming the product asked for. Migration 280 decides the founding price
   * of that renewal at the moment it was asked for (owner decision 174).
   */
  requested_sku?: string | null;
  /**
   * RevenueCat: why the subscription ended (EXPIRATION's expiration_reason, CUSTOMER_SUPPORT
   * for a refund). Migration 280 treats only a lapse the band chose (UNSUBSCRIBE) as the end
   * of the subscription: one starting again after it is a new purchase.
   */
  end_reason?: string | null;
  /** RevenueCat BILLING_ISSUE (347): the last day of the store's own grace; absent when the store gives none. */
  grace_until?: string | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null);
const iso = (ms: unknown): string | null => (typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null);

/** Constant-time comparison of two strings (secrets, signatures). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

/**
 * Paddle's `Paddle-Signature: ts=…;h1=…` (several h1 while a secret
 * rotates): HMAC-SHA256 of `ts:rawBody` with the destination's secret, the
 * timestamp within `toleranceSec` of now (Paddle's default: 5 seconds).
 */
export async function verifyPaddleSignature(
  header: string | null,
  rawBody: string,
  secret: string,
  nowSec: number,
  toleranceSec = 5,
): Promise<boolean> {
  if (!header || !secret) return false;
  let ts: string | null = null;
  const h1: string[] = [];
  for (const part of header.split(";")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k === "ts" && v) ts = v;
    else if (k === "h1" && v) h1.push(v);
  }
  if (!ts || !/^\d+$/.test(ts) || h1.length === 0) return false;
  if (Math.abs(nowSec - Number(ts)) > toleranceSec) return false;
  const want = await hmacSha256Hex(secret, `${ts}:${rawBody}`);
  return h1.some((h) => safeEqual(h.toLowerCase(), want));
}

const PADDLE_STATUS: Record<string, BillingStatus> = {
  active: "active",
  trialing: "trialing",
  past_due: "past_due",
  paused: "paused",
  canceled: "canceled",
};

/** A Paddle notification, in the shared shape (null: not ours to read). */
export function paddleEvent(body: unknown): BillingEvent | null {
  if (!isObj(body)) return null;
  const event_id = str(body.event_id);
  const type = str(body.event_type);
  const occurred_at = str(body.occurred_at);
  if (!event_id || !type || !occurred_at) return null;
  const d = isObj(body.data) ? body.data : {};
  // 244 (F12): a full refund or chargeback, once approved, ends the plan
  // (Terms: the band goes back to Free). Partial ones are only recorded.
  if (type.startsWith("adjustment.")) {
    const sub = str(d.subscription_id);
    const ends = (d.action === "refund" || d.action === "chargeback") && d.type === "full" && d.status === "approved";
    return ends && sub ? { event_id, type, occurred_at, kind: "refund", subscription_id: sub } : { event_id, type, occurred_at, kind: "record" };
  }
  if (!type.startsWith("subscription.")) {
    return { event_id, type, occurred_at, kind: "record" };
  }
  const custom = isObj(d.custom_data) ? d.custom_data : {};
  const items = Array.isArray(d.items) ? d.items : [];
  const price = isObj(items[0]) && isObj((items[0] as Obj).price) ? ((items[0] as Obj).price as Obj) : {};
  const priceCustom = isObj(price.custom_data) ? price.custom_data : {};
  const period = isObj(d.current_billing_period) ? d.current_billing_period : {};
  const change = isObj(d.scheduled_change) ? d.scheduled_change : {};
  const status = PADDLE_STATUS[String(d.status)];
  return {
    event_id,
    type,
    occurred_at,
    kind: "subscription",
    subscription_id: str(d.id),
    customer_id: str(d.customer_id),
    payer_user_id: uuid(custom.payer_user_id),
    band_id: uuid(custom.band_id),
    // The plan is the price paid (migration 240 maps price_id to the sku);
    // custom_data comes from the browser, so its sku is only compared.
    sku: null,
    price_id: str(price.id),
    item_count: items.length,
    metadata_sku: str(custom.sku) ?? str(priceCustom.sku),
    status: status ?? (String(d.status) as BillingStatus),
    period_end: str(period.ends_at),
    cancel_at: change.action === "cancel" ? str(change.effective_at) : str(d.canceled_at),
  };
}

const RC_STORE: Record<string, Provider> = { APP_STORE: "apple", PLAY_STORE: "google" };

/**
 * Our sku from a store's product id: RevenueCat names a Google Play subscription
 * "<product id>:<base plan id>" (bw_pro_monthly:monthly); billing_products knows the product id.
 */
export const storeSku = (id: string | null): string | null => (id ? id.split(":")[0] || null : null);

const PLAN_RANK: Record<Product["plan"], number> = { pro: 1, bandleader: 2 };

/** A PRODUCT_CHANGE needs the products (plan_settings.billing_products) to tell an upgrade. */
export const needsProducts = (body: unknown): boolean =>
  isObj(body) && isObj(body.event) && body.event.type === "PRODUCT_CHANGE";

/**
 * A RevenueCat webhook, in the shared shape, with its store and whether it
 * came from the sandbox. Only App Store and Play purchases: Paddle reaches
 * us directly, so RevenueCat's copy of it (and Stripe, promotional…) is
 * ignored. The app user id is the payer's user id; the band travels as the
 * subscriber attribute `band_id`, set right before the purchase.
 *
 * A product change (L7b): in the App Store a move to a higher plan
 * (Pro → Bandleader) takes effect at once, so it is applied with the new
 * product; a move down or between periods takes effect at the renewal,
 * whose RENEWAL carries the new product, so the change itself is recorded.
 * Play changes start a new purchase (INITIAL_PURCHASE), also recorded here.
 */
export function revenueCatEvent(body: unknown, products: Record<string, Product> = {}): { provider: Provider; sandbox: boolean; event: BillingEvent } | null {
  const e = isObj(body) && isObj(body.event) ? body.event : null;
  if (!e) return null;
  const provider = RC_STORE[String(e.store)];
  const event_id = str(e.id);
  const type = str(e.type);
  const occurred_at = iso(e.event_timestamp_ms);
  if (!provider || !event_id || !type || !occurred_at) return null;
  const sandbox = e.environment === "SANDBOX";
  const attrs = isObj(e.subscriber_attributes) ? e.subscriber_attributes : {};
  const band = isObj(attrs.band_id) ? attrs.band_id.value : null;
  const expires = iso(e.expiration_at_ms);
  const live: BillingStatus = e.period_type === "TRIAL" ? "trialing" : "active";
  let status: BillingStatus | null = null;
  let cancel_at: string | null = null;
  let keep = false;
  let sku = storeSku(str(e.product_id));
  let requested: string | null = null;
  let end_reason: string | null = null;
  let grace_until: string | null = null;
  switch (type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "UNCANCELLATION":
    case "SUBSCRIPTION_EXTENDED":
    // 243 (F19): a refund undone (App Store) brings access back.
    case "REFUND_REVERSED":
      status = live;
      break;
    case "CANCELLATION":
      // Auto-renew off: Pro to the end of the period. A refund ends it now.
      // 243 (F9): the account keeps its status (a billing error stays past due,
      // an ended subscription stays ended); only its end is set.
      if (e.cancel_reason === "CUSTOMER_SUPPORT") {
        status = "ended";
        end_reason = "CUSTOMER_SUPPORT";
      }
      else {
        // 347: RevenueCat sends one also when the card is refused (BILLING_ERROR), next to its
        // BILLING_ISSUE and in either order. Nobody cancelled: no end date, so the days of grace hold.
        status = live;
        cancel_at = e.cancel_reason === "BILLING_ERROR" ? null : expires;
        keep = true;
      }
      break;
    case "BILLING_ISSUE":
      status = "past_due";
      if (typeof e.grace_period_expiration_at_ms === "number" && e.grace_period_expiration_at_ms > (e.event_timestamp_ms as number)) {
        grace_until = iso(e.grace_period_expiration_at_ms);
      }
      break;
    case "SUBSCRIPTION_PAUSED":
      // 243 (F8): the pause is scheduled; access lasts until its EXPIRATION.
      status = live;
      cancel_at = expires;
      keep = true;
      break;
    case "EXPIRATION":
      status = "ended";
      end_reason = str(e.expiration_reason) ?? "UNKNOWN";
      break;
    case "PRODUCT_CHANGE": {
      const from = sku ? products[sku] : undefined;
      const to = storeSku(str(e.new_product_id));
      const next = to ? products[to] : undefined;
      if (provider === "apple" && from && next && PLAN_RANK[next.plan] > PLAN_RANK[from.plan]) {
        status = live;
        sku = to;
      } else if (next) {
        // Applied by the store at the next renewal: recorded with the product asked for.
        requested = to;
      }
      break;
    }
  }
  const base = { event_id, type, occurred_at };
  if (!status) {
    const asked = requested
      ? { subscription_id: str(e.original_transaction_id) ?? str(e.transaction_id), requested_sku: requested }
      : {};
    return { provider, sandbox, event: { ...base, kind: "record", ...asked } };
  }
  return {
    provider,
    sandbox,
    event: {
      ...base,
      kind: "subscription",
      subscription_id: str(e.original_transaction_id) ?? str(e.transaction_id),
      customer_id: str(e.original_app_user_id),
      payer_user_id: uuid(e.app_user_id) ?? uuid(e.original_app_user_id),
      band_id: uuid(band),
      sku,
      status,
      period_end: expires,
      cancel_at,
      ...(keep ? { keep_status: true } : {}),
      ...(end_reason ? { end_reason } : {}),
      ...(grace_until ? { grace_until } : {}),
    },
  };
}

/**
 * A RevenueCat TRANSFER: the purchase moved to other app users (a restore on
 * another account). The event says only who from and who to, so the webhook
 * reads the receiving customers' live subscriptions (transferEvents). Only
 * our users (uuid app user ids) receive; the store is App Store or Play.
 */
export interface RcTransfer {
  provider: Provider;
  sandbox: boolean;
  event_id: string;
  occurred_at: string;
  to: string[];
  /** 243 (F3): who it moved from, as RevenueCat names them. */
  from: string[];
}

export function revenueCatTransfer(body: unknown): RcTransfer | null {
  const e = isObj(body) && isObj(body.event) ? body.event : null;
  if (!e || e.type !== "TRANSFER") return null;
  const provider = RC_STORE[String(e.store)];
  const event_id = str(e.id);
  const occurred_at = iso(e.event_timestamp_ms);
  if (!provider || !event_id || !occurred_at) return null;
  const to = Array.isArray(e.transferred_to) ? e.transferred_to.map(uuid).filter((u): u is string => !!u) : [];
  const from = Array.isArray(e.transferred_from) ? e.transferred_from.map((v) => str(v)).filter((v): v is string => !!v) : [];
  return { provider, sandbox: e.environment === "SANDBOX", event_id, occurred_at, to: [...new Set(to)], from: [...new Set(from)] };
}

/** A customer's subscription, as RevenueCat's REST API v2 lists it (the fields used here). */
export interface RcSubscription {
  id: string;
  product_id: string | null;
  status: string;
  auto_renewal_status?: string | null;
  current_period_ends_at?: number | null;
  store: string;
  environment?: string | null;
  store_subscription_identifier?: string | null;
  entitlements?: unknown;
}

/** What the webhook asks RevenueCat (REST API v2); the Deno side makes the calls. */
export interface RcApi {
  subscriptions(customerId: string): Promise<RcSubscription[]>;
  /** The customer's attributes by name (band_id). */
  attributes(customerId: string): Promise<Record<string, string>>;
  /** The store's product id (the sku, e.g. bw_pro_monthly), or null when unknown. */
  storeIdentifier(sub: RcSubscription): Promise<string | null>;
}

const RC_V2_STORE: Record<string, Provider> = { app_store: "apple", play_store: "google" };
const RC_V2_STATUS: Record<string, BillingStatus> = {
  trialing: "trialing",
  active: "active",
  in_grace_period: "past_due",
  in_billing_retry: "past_due",
  paused: "paused",
  expired: "ended",
};

/**
 * The subscription events a TRANSFER stands for: each App Store or Play
 * subscription of the receiving customers, as a normal subscription event
 * (bw_billing_apply): payer = the new user, band = their band_id attribute,
 * keyed by the store's subscription id. Event ids are the transfer's id plus
 * the subscription's, so a resent TRANSFER applies once. A product it cannot
 * name or a failed call is reported, never guessed.
 */
export async function transferEvents(
  t: RcTransfer,
  api: RcApi,
): Promise<{ events: { provider: Provider; sandbox: boolean; event: BillingEvent }[]; errors: string[] }> {
  const events: { provider: Provider; sandbox: boolean; event: BillingEvent }[] = [];
  const errors: string[] = [];
  for (const customer of t.to) {
    try {
      const subs = await api.subscriptions(customer);
      const attrs = subs.length ? await api.attributes(customer) : {};
      // Live ones first, and an ended one only where its store has none live: the database
      // matches both to the payer's one account, so an old end would close the live plan.
      const over = (s: RcSubscription) => RC_V2_STATUS[s.status] === "ended";
      const known = subs.filter((s) => RC_V2_STATUS[s.status]);
      const place = (s: RcSubscription) => `${s.store}:${s.environment}`;
      const livePlaces = new Set(known.filter((s) => !over(s)).map(place));
      const toSend = [...known.filter((s) => !over(s)), ...known.filter((s) => over(s) && !livePlaces.has(place(s)))];
      for (const s of toSend) {
        const provider = RC_V2_STORE[s.store];
        const status = RC_V2_STATUS[s.status];
        if (!provider || !status) continue;
        const sku = storeSku(await api.storeIdentifier(s));
        if (!sku) {
          errors.push(`${s.id}: no store product for ${s.product_id}`);
          continue;
        }
        const period_end = iso(s.current_period_ends_at);
        events.push({
          provider,
          sandbox: s.environment === "sandbox",
          event: {
            event_id: `${t.event_id}:${s.id}`,
            type: "TRANSFER",
            occurred_at: t.occurred_at,
            kind: "subscription",
            subscription_id: str(s.store_subscription_identifier) ?? s.id,
            customer_id: customer,
            payer_user_id: customer,
            band_id: uuid(attrs.band_id),
            sku,
            status,
            period_end,
            cancel_at: status !== "ended" && s.auto_renewal_status === "will_not_renew" ? period_end : null,
            // 243 (F3): the id above is RevenueCat's latest transaction, not the original
            // the webhooks key by: the database finds the account by who it moved from.
            transfer_from: t.from,
          },
        });
      }
    } catch (err) {
      errors.push(`${customer}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { events, errors };
}

/**
 * paddle-checkout, `transaction_id` (347): Paddle's own transaction says it is paid, by this person, for this band,
 * within the day (an old one, shown again, confirms nothing).
 * The plan is not read here: what was bought is the price, and only the database maps prices (240).
 */
export function transactionPaid(body: unknown, ids: { bandId: string; userId: string }, now: number): boolean {
  const d = isObj(body) && isObj(body.data) ? body.data : null;
  const custom = d && isObj(d.custom_data) ? d.custom_data : null;
  const age = now - Date.parse(str(d?.billed_at) ?? str(d?.created_at) ?? "");
  return !!d && !!custom && age < 86_400_000 && (d.status === "paid" || d.status === "completed") && uuid(custom.payer_user_id) === uuid(ids.userId)
    && uuid(custom.band_id) !== null && uuid(custom.band_id) === uuid(ids.bandId);
}

/** The price a transaction paid, to know which plan (billing_products). */
export function transactionPlan(body: unknown, products: Record<string, Product>): Product["plan"] | null {
  const d = isObj(body) && isObj(body.data) ? body.data : null;
  const item = d && Array.isArray(d.items) && isObj(d.items[0]) ? d.items[0] : null;
  const id = item && isObj(item.price) ? str(item.price.id) : null;
  return id ? (Object.values(products).find((p) => p.paddle_price_id === id)?.plan ?? null) : null;
}

/** The subscription a transaction paid: Paddle names it a moment after the payment. */
export function transactionSubscription(body: unknown): string | null {
  return isObj(body) && isObj(body.data) ? str(body.data.subscription_id) : null;
}

/** RevenueCat sends the Authorization value set in its dashboard, as is. */
export function revenueCatAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 24 || !header) return false;
  return safeEqual(header, secret) || safeEqual(header, `Bearer ${secret}`);
}

export interface Product {
  plan: "pro" | "bandleader";
  offering: "standard" | "founder";
  period: "month" | "year";
  paddle_price_id?: string;
}

/** plan_settings.billing_products, the well-formed entries only. */
export function parseProducts(v: unknown): Record<string, Product> {
  const out: Record<string, Product> = {};
  if (!isObj(v)) return out;
  for (const [sku, p] of Object.entries(v)) {
    if (!isObj(p)) continue;
    const offering = p.offering ?? "standard";
    if ((p.plan === "pro" || p.plan === "bandleader") && (offering === "standard" || offering === "founder") && (p.period === "month" || p.period === "year")) {
      out[sku] = { plan: p.plan, offering, period: p.period, paddle_price_id: str(p.paddle_price_id) ?? undefined };
    }
  }
  return out;
}

export interface CheckoutOffer {
  ok: boolean;
  reason: string | null;
  plan: "pro" | "bandleader";
  offering: "standard" | "founder";
  sandbox: boolean;
}

/**
 * What paddle-checkout hands to Paddle.js, or why not. The server's offer
 * (bw_checkout_offer) decides the plan and the offering; in the sandbox the
 * owner's listed test band may check out while plans_checkout is off; in
 * production only an ok offer.
 */
export function checkoutChoice(
  offer: CheckoutOffer | null,
  products: Record<string, Product>,
  period: unknown,
  env: "sandbox" | "production",
  ids: { bandId: string; userId: string },
): { ok: true; sku: string; priceId: string; customData: Record<string, string> } | { ok: false; reason: string } {
  if (!offer) return { ok: false, reason: "not_signed_in" };
  if (period !== "month" && period !== "year") return { ok: false, reason: "period" };
  const allowed = offer.ok || (env === "sandbox" && offer.sandbox && offer.reason === "off");
  if (!allowed) return { ok: false, reason: offer.reason ?? "refused" };
  if (env === "sandbox" && !offer.sandbox) return { ok: false, reason: "sandbox_not_listed" };
  const hit = Object.entries(products).find(([, p]) => p.plan === offer.plan && p.offering === offer.offering && p.period === period && p.paddle_price_id);
  if (!hit) return { ok: false, reason: "no_product" };
  const [sku, p] = hit;
  return {
    ok: true,
    sku,
    priceId: p.paddle_price_id!,
    customData: { band_id: ids.bandId, payer_user_id: ids.userId, sku },
  };
}

/**
 * paddle-portal (F2, 12-13): Paddle reuses a customer when a checkout types
 * its email, so a customer id is only the caller's when Paddle's customer
 * (GET /customers/{id}) carries the caller's own email. Case and spaces aside.
 */
export function portalCustomerIsCaller(customer: unknown, callerEmail: string | null): boolean {
  const data = isObj(customer) && isObj(customer.data) ? customer.data : null;
  const email = data ? str(data.email) : null;
  const norm = (v: string) => v.trim().toLowerCase();
  return !!email && !!callerEmail && norm(callerEmail) !== "" && norm(email) === norm(callerEmail);
}

export type PaddleCancelFrom = "immediately" | "next_billing_period";

/** What Paddle says of a subscription now: over or ending already, paused, or running. */
export function paddleStanding(body: unknown): "over" | "paused" | "running" {
  const d = isObj(body) && isObj(body.data) ? body.data : {};
  if (d.status === "canceled" || (isObj(d.scheduled_change) && d.scheduled_change.action === "cancel")) return "over";
  return d.status === "paused" ? "paused" : "running";
}

/**
 * delete-account (F7, 12-13): a deleted payer's live Paddle subscriptions end
 * at the period's end (Paddle keeps billing otherwise, and the account no
 * longer has anyone to manage it). 347: a paused one at once, the only way
 * Paddle takes. A refusal is checked with Paddle before it counts as one: it
 * can be canceled already (this runs again until the deletion is finished) or
 * paused since. What still failed is reported, never thrown.
 */
export async function cancelPaddleOnDeletion(
  accounts: Array<{ provider_subscription_id: string | null; status?: string | null }>,
  cancel: (subscriptionId: string, from: PaddleCancelFrom) => Promise<{ ok: boolean }>,
  look: (subscriptionId: string) => Promise<unknown>,
): Promise<{ cancelled: string[]; failed: string[] }> {
  const paused = new Map<string, boolean>();
  for (const a of accounts) if (a.provider_subscription_id) paused.set(a.provider_subscription_id, a.status === "paused");
  const cancelled: string[] = [];
  const failed: string[] = [];
  for (const [id, stopped] of paused) {
    let done = false;
    try {
      done = (await cancel(id, stopped ? "immediately" : "next_billing_period")).ok;
      if (!done) {
        const now = paddleStanding(await look(id));
        done = now === "over" || (now === "paused" && !stopped && (await cancel(id, "immediately")).ok);
      }
    } catch { /* no answer: failed */ }
    (done ? cancelled : failed).push(id);
  }
  return { cancelled, failed };
}

/** 347: the word for the owner's alert (bw_billing_alerts tells it at the first one; billing-alert.ts says what to do). */
export const CANCEL_FAILED = "PADDLE CANCEL FAILED";

export interface PortalAccount {
  provider: string;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  payer_user_id: string | null;
  band_id?: string | null;
  plan?: string | null;
}

/**
 * paddle-portal (244, F6 + F14): the account the caller manages from a band's
 * Plan screen. The band's paying account when it is the caller's; else the
 * caller's own live Paddle account bought for this band (a second admin's,
 * waiting for the band) or their Bandleader (one that covers no band yet).
 * `own` is the caller's live Paddle accounts, newest first.
 */
export function portalAccount(bandAccount: PortalAccount | null, own: PortalAccount[], callerId: string, bandId: string): PortalAccount | null {
  const usable = (a: PortalAccount | null | undefined): a is PortalAccount =>
    !!a && a.provider === "paddle" && a.payer_user_id === callerId && !!a.provider_customer_id;
  if (usable(bandAccount)) return bandAccount;
  return own.find((a) => usable(a) && a.band_id === bandId) ?? own.find((a) => usable(a) && a.plan === "bandleader") ?? null;
}

export const paddleApiBase = (env: "sandbox" | "production") =>
  env === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";

export const paddleEnv = (v: string | undefined): "sandbox" | "production" => (v === "production" ? "production" : "sandbox");

/** Secret names: the sandbox ones carry _SANDBOX. */
export const paddleSecretName = (base: "PADDLE_API_KEY" | "PADDLE_CLIENT_TOKEN" | "PADDLE_WEBHOOK_SECRET", env: "sandbox" | "production") =>
  env === "production" ? base : `${base}_SANDBOX`;
