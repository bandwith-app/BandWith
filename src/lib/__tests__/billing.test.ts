// @vitest-environment node
// Paid plans L7: the billing edge functions' rules (supabase/functions/_shared/billing.ts).
import { beforeAll, describe, expect, it } from 'vitest';
import {
  cancelPaddleOnDeletion,
  portalAccount,
  checkoutChoice,
  hmacSha256Hex,
  needsProducts,
  paddleEvent,
  paddleSecretName,
  parseProducts,
  portalCustomerIsCaller,
  revenueCatAuthorized,
  revenueCatEvent,
  transactionPaid,
  transactionPlan,
  transactionSubscription,
  verifyPaddleSignature,
  type CheckoutOffer,
} from '../../../supabase/functions/_shared/billing';
import portal from '../../../supabase/functions/paddle-portal/index.ts?raw';
import deleteAccount from '../../../supabase/functions/delete-account/index.ts?raw';

const BAND = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-000000000002';

// The suite's setup mocks crypto (randomUUID only); the signature needs the real Web Crypto, as Deno has it.
beforeAll(async () => {
  const nodeCrypto = 'node:crypto';
  const { webcrypto } = await import(/* @vite-ignore */ nodeCrypto);
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
});

describe('Paddle signature', () => {
  const body = '{"event_id":"evt_1"}';
  const secret = 'pdl_ntfset_test_secret';
  it('accepts the right h1 within 5 seconds, also among several during a rotation', async () => {
    const h = await hmacSha256Hex(secret, `1700000000:${body}`);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=${h}`, body, secret, 1700000003)).toBe(true);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=deadbeef;h1=${h}`, body, secret, 1700000000)).toBe(true);
  });
  it('refuses a wrong secret, a changed body, an old timestamp or no header', async () => {
    const h = await hmacSha256Hex(secret, `1700000000:${body}`);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=${h}`, body, 'other', 1700000000)).toBe(false);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=${h}`, `${body} `, secret, 1700000000)).toBe(false);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=${h}`, body, secret, 1700000006)).toBe(false);
    expect(await verifyPaddleSignature(null, body, secret, 1700000000)).toBe(false);
    expect(await verifyPaddleSignature(`ts=1700000000;h1=${h}`, body, '', 1700000000)).toBe(false);
  });
});

describe('Paddle events', () => {
  const sub = (data: Record<string, unknown>, type = 'subscription.updated') => ({
    event_id: 'evt_1', event_type: type, occurred_at: '2026-12-06T12:00:00Z',
    data: { id: 'sub_1', status: 'active', customer_id: 'ctm_1', custom_data: { band_id: BAND, payer_user_id: USER, sku: 'pro_month' },
      current_billing_period: { ends_at: '2027-01-06T12:00:00Z' }, items: [{ price: { id: 'pri_1', custom_data: { sku: 'pro_month' } } }], ...data },
  });
  it('a subscription event carries the band, the payer, the price paid, the period and a scheduled cancel', () => {
    expect(paddleEvent(sub({ scheduled_change: { action: 'cancel', effective_at: '2027-01-06T12:00:00Z' } }))).toEqual({
      event_id: 'evt_1', type: 'subscription.updated', occurred_at: '2026-12-06T12:00:00Z', kind: 'subscription',
      subscription_id: 'sub_1', customer_id: 'ctm_1', payer_user_id: USER, band_id: BAND, sku: null, price_id: 'pri_1', item_count: 1,
      metadata_sku: 'pro_month', status: 'active', period_end: '2027-01-06T12:00:00Z', cancel_at: '2027-01-06T12:00:00Z',
    });
  });
  it('F1: the plan is never the checkout metadata: a Bandleader sku on a Pro price is only compared', () => {
    const e = paddleEvent(sub({ custom_data: { band_id: BAND, payer_user_id: USER, sku: 'bandleader_month' } }));
    expect(e?.sku).toBeNull();
    expect(e?.price_id).toBe('pri_1');
    expect(e?.metadata_sku).toBe('bandleader_month');
  });
  it('the metadata sku falls back to the price; a bad id is no id; several items are counted', () => {
    const e = paddleEvent(sub({ custom_data: { band_id: 'x', payer_user_id: USER } }));
    expect(e?.metadata_sku).toBe('pro_month');
    expect(e?.band_id).toBeNull();
    expect(paddleEvent(sub({ items: [{ price: { id: 'pri_1' } }, { price: { id: 'pri_2' } }] }))?.item_count).toBe(2);
  });
  it('a full refund or chargeback, once approved, ends the plan (244, F12); anything less is a record', () => {
    const adj = (data: Record<string, unknown>, type = 'adjustment.updated') => paddleEvent({ event_id: 'evt_r', event_type: type, occurred_at: '2026-12-08T12:00:00Z',
      data: { id: 'adj_1', action: 'refund', type: 'full', status: 'approved', subscription_id: 'sub_1', customer_id: 'ctm_1', ...data } });
    expect(adj({})).toEqual({ event_id: 'evt_r', type: 'adjustment.updated', occurred_at: '2026-12-08T12:00:00Z', kind: 'refund', subscription_id: 'sub_1' });
    expect(adj({ action: 'chargeback' }, 'adjustment.created')?.kind).toBe('refund');
    expect(adj({ type: 'partial' })?.kind).toBe('record');
    expect(adj({ status: 'pending_approval' })?.kind).toBe('record');
    expect(adj({ action: 'credit' })?.kind).toBe('record');
    expect(adj({ subscription_id: null })?.kind).toBe('record');
  });
  it('payments and refunds are records; junk is nothing', () => {
    expect(paddleEvent({ event_id: 'e', event_type: 'transaction.completed', occurred_at: 't', data: {} })).toEqual({ event_id: 'e', type: 'transaction.completed', occurred_at: 't', kind: 'record' });
    expect(paddleEvent({ event_type: 'subscription.created' })).toBeNull();
    expect(paddleEvent('nope')).toBeNull();
  });
});

describe('Paddle portal: the customer must be the caller (F2)', () => {
  it('opens only when Paddle\'s customer has the caller\'s email, case aside', () => {
    expect(portalCustomerIsCaller({ data: { id: 'ctm_1', email: 'Pat@Example.com ' } }, 'pat@example.com')).toBe(true);
    expect(portalCustomerIsCaller({ data: { id: 'ctm_1', email: 'victim@example.com' } }, 'pat@example.com')).toBe(false);
    expect(portalCustomerIsCaller({ data: { id: 'ctm_1' } }, 'pat@example.com')).toBe(false);
    expect(portalCustomerIsCaller({ data: { email: 'pat@example.com' } }, null)).toBe(false);
    expect(portalCustomerIsCaller({ data: { email: '' } }, '')).toBe(false);
    expect(portalCustomerIsCaller('junk', 'pat@example.com')).toBe(false);
  });
});

describe('RevenueCat events', () => {
  const rc = (event: Record<string, unknown>) => ({
    api_version: '1.0',
    event: { id: 'rc_1', type: 'INITIAL_PURCHASE', store: 'APP_STORE', environment: 'SANDBOX', event_timestamp_ms: Date.UTC(2026, 11, 6, 12),
      app_user_id: USER, original_app_user_id: USER, product_id: 'pro_month', period_type: 'NORMAL', original_transaction_id: 'otx_1',
      expiration_at_ms: Date.UTC(2027, 0, 6, 12), subscriber_attributes: { band_id: { value: BAND } }, ...event },
  });
  it('a purchase on the App Store, from the sandbox', () => {
    expect(revenueCatEvent(rc({}))).toEqual({
      provider: 'apple', sandbox: true,
      event: { event_id: 'rc_1', type: 'INITIAL_PURCHASE', occurred_at: '2026-12-06T12:00:00.000Z', kind: 'subscription',
        subscription_id: 'otx_1', customer_id: USER, payer_user_id: USER, band_id: BAND, sku: 'pro_month', status: 'active',
        period_end: '2027-01-06T12:00:00.000Z', cancel_at: null },
    });
  });
  it('the lifecycle: trial, auto-renew off, refund, billing issue, expiration', () => {
    const st = (e: Record<string, unknown>) => revenueCatEvent(rc(e))?.event;
    expect(st({ period_type: 'TRIAL' })?.status).toBe('trialing');
    // 243 (F9): a cancellation never changes the account's status (keep_status): it only sets the end.
    expect(st({ type: 'CANCELLATION' })).toMatchObject({ status: 'active', cancel_at: '2027-01-06T12:00:00.000Z', keep_status: true });
    // 347: a refused card is no cancellation: with an end date the band lost Pro after a day, not after the days of grace.
    expect(st({ type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR' })).toMatchObject({ cancel_at: null, keep_status: true });
    expect(st({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' })?.status).toBe('ended');
    expect(st({ type: 'BILLING_ISSUE' })?.status).toBe('past_due');
    // 347 (M2): the store's own last day, when it gives a grace; nothing when it gives none.
    expect(st({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: Date.UTC(2026, 11, 22, 12) })?.grace_until).toBe('2026-12-22T12:00:00.000Z');
    expect(st({ type: 'BILLING_ISSUE', grace_period_expiration_at_ms: null })).not.toHaveProperty('grace_until');
    expect(st({ grace_period_expiration_at_ms: Date.UTC(2026, 11, 22, 12) })).not.toHaveProperty('grace_until');
    expect(st({ type: 'EXPIRATION' })?.status).toBe('ended');
    expect(st({ type: 'TEST' })?.kind).toBe('record');
    expect(st({})).not.toHaveProperty('keep_status');
  });
  it('a scheduled pause keeps access to its date; a reversed refund brings it back (243, F8 + F19)', () => {
    const st = (e: Record<string, unknown>) => revenueCatEvent(rc(e))?.event;
    expect(st({ type: 'SUBSCRIPTION_PAUSED', store: 'PLAY_STORE' })).toMatchObject({ kind: 'subscription', status: 'active', cancel_at: '2027-01-06T12:00:00.000Z', keep_status: true });
    expect(st({ type: 'REFUND_REVERSED' })).toMatchObject({ kind: 'subscription', status: 'active', cancel_at: null });
    expect(st({ type: 'REFUND_REVERSED' })).not.toHaveProperty('keep_status');
  });
  it('Play is google, production is not sandbox; Paddle through RevenueCat is ignored', () => {
    const g = revenueCatEvent(rc({ store: 'PLAY_STORE', environment: 'PRODUCTION' }));
    expect(g?.provider).toBe('google');
    expect(g?.sandbox).toBe(false);
    expect(revenueCatEvent(rc({ store: 'PADDLE' }))).toBeNull();
    expect(revenueCatEvent({})).toBeNull();
  });
  // Google Play (12-07): RevenueCat names a Play subscription "<product id>:<base plan id>";
  // plan_settings.billing_products knows only the product id (bw_pro_monthly).
  it('a Play product id comes without its base plan', () => {
    const e = revenueCatEvent(rc({ store: 'PLAY_STORE', product_id: 'bw_pro_monthly:monthly' }))?.event;
    expect(e).toMatchObject({ kind: 'subscription', sku: 'bw_pro_monthly' });
    expect(revenueCatEvent(rc({ product_id: 'bw_pro_annual' }))?.event).toMatchObject({ sku: 'bw_pro_annual' });
  });
  it('a product change in the App Store: an upgrade applies now, anything else waits for the renewal', () => {
    const products = parseProducts({
      pro_month: { plan: 'pro', period: 'month' },
      pro_year: { plan: 'pro', period: 'year' },
      bandleader_month: { plan: 'bandleader', period: 'month' },
    });
    const change = (o: Record<string, unknown>) => revenueCatEvent(rc({ type: 'PRODUCT_CHANGE', product_id: 'pro_month', new_product_id: 'bandleader_month', ...o }), products)?.event;
    expect(change({})).toMatchObject({ kind: 'subscription', type: 'PRODUCT_CHANGE', sku: 'bandleader_month', status: 'active', subscription_id: 'otx_1', band_id: BAND, cancel_at: null });
    // Owner decision 174: a change the store applies at the renewal is recorded with the
    // product asked for, so the founding price is decided when it was asked for.
    expect(change({ product_id: 'bandleader_month', new_product_id: 'pro_month' })).toMatchObject({ kind: 'record', subscription_id: 'otx_1', requested_sku: 'pro_month' });
    expect(change({ new_product_id: 'unknown' })).not.toHaveProperty('requested_sku');
    // Review 12-21 (9): why it ended goes with the event (only a lapse the band chose starts anew).
    expect(revenueCatEvent(rc({ type: 'EXPIRATION', product_id: 'pro_month', expiration_reason: 'BILLING_ERROR' }), products)?.event).toMatchObject({ status: 'ended', end_reason: 'BILLING_ERROR' });
    expect(revenueCatEvent(rc({ type: 'CANCELLATION', product_id: 'pro_month', cancel_reason: 'CUSTOMER_SUPPORT' }), products)?.event).toMatchObject({ status: 'ended', end_reason: 'CUSTOMER_SUPPORT' });
    expect(revenueCatEvent(rc({ type: 'CANCELLATION', product_id: 'pro_month', cancel_reason: 'UNSUBSCRIBE' }), products)?.event).not.toHaveProperty('end_reason');
    expect(revenueCatEvent(rc({ type: 'EXPIRATION', product_id: 'pro_month' }), products)?.event).toMatchObject({ end_reason: 'UNKNOWN' });
    expect(change({ new_product_id: 'pro_year' })?.kind).toBe('record');
    expect(change({ new_product_id: 'unknown' })?.kind).toBe('record');
    expect(change({ store: 'PLAY_STORE' })?.kind).toBe('record');
    expect(revenueCatEvent(rc({ type: 'PRODUCT_CHANGE', product_id: 'pro_month', new_product_id: 'bandleader_month' }))?.event.kind).toBe('record');
    expect(needsProducts(rc({ type: 'PRODUCT_CHANGE' }))).toBe(true);
    expect(needsProducts(rc({}))).toBe(false);
  });

  it('the Authorization header must be the configured secret', () => {
    const secret = 'x'.repeat(32);
    expect(revenueCatAuthorized(secret, secret)).toBe(true);
    expect(revenueCatAuthorized(`Bearer ${secret}`, secret)).toBe(true);
    expect(revenueCatAuthorized('nope', secret)).toBe(false);
    expect(revenueCatAuthorized(secret, undefined)).toBe(false);
    expect(revenueCatAuthorized('short', 'short')).toBe(false);
  });
});

describe('checkout: the server decides the plan and the offering', () => {
  const products = parseProducts({
    a: { plan: 'pro', offering: 'standard', period: 'month', paddle_price_id: 'pri_a' },
    b: { plan: 'pro', offering: 'founder', period: 'month', paddle_price_id: 'pri_b' },
    c: { plan: 'bandleader', period: 'year', paddle_price_id: 'pri_c' },
    bad: { plan: 'maestro', period: 'month' },
  });
  const offer = (o: Partial<CheckoutOffer>): CheckoutOffer => ({ ok: true, reason: null, plan: 'pro', offering: 'standard', sandbox: false, ...o });
  const ids = { bandId: BAND, userId: USER };
  it('reads the products, skipping malformed ones', () => {
    expect(Object.keys(products)).toEqual(['a', 'b', 'c']);
    expect(products.c.offering).toBe('standard');
  });
  it('picks the price of the offered plan, offering and period', () => {
    expect(checkoutChoice(offer({}), products, 'month', 'production', ids)).toEqual({ ok: true, sku: 'a', priceId: 'pri_a', customData: { band_id: BAND, payer_user_id: USER, sku: 'a' } });
    expect(checkoutChoice(offer({ offering: 'founder' }), products, 'month', 'production', ids)).toMatchObject({ sku: 'b' });
    expect(checkoutChoice(offer({ plan: 'bandleader' }), products, 'year', 'production', ids)).toMatchObject({ sku: 'c' });
    expect(checkoutChoice(offer({}), products, 'year', 'production', ids)).toEqual({ ok: false, reason: 'no_product' });
  });
  it('refuses what the server refused; the sandbox only for the listed test band', () => {
    expect(checkoutChoice(offer({ ok: false, reason: 'already_paid' }), products, 'month', 'production', ids)).toEqual({ ok: false, reason: 'already_paid' });
    expect(checkoutChoice(offer({ ok: false, reason: 'off', sandbox: true }), products, 'month', 'production', ids)).toEqual({ ok: false, reason: 'off' });
    expect(checkoutChoice(offer({ ok: false, reason: 'off', sandbox: true }), products, 'month', 'sandbox', ids)).toMatchObject({ ok: true });
    expect(checkoutChoice(offer({}), products, 'month', 'sandbox', ids)).toEqual({ ok: false, reason: 'sandbox_not_listed' });
    expect(checkoutChoice(null, products, 'month', 'sandbox', ids)).toEqual({ ok: false, reason: 'not_signed_in' });
    expect(checkoutChoice(offer({}), products, 'week', 'production', ids)).toEqual({ ok: false, reason: 'period' });
  });
  it('sandbox secrets carry _SANDBOX', () => {
    expect(paddleSecretName('PADDLE_API_KEY', 'sandbox')).toBe('PADDLE_API_KEY_SANDBOX');
    expect(paddleSecretName('PADDLE_WEBHOOK_SECRET', 'production')).toBe('PADDLE_WEBHOOK_SECRET');
  });
});

describe('paddle-checkout: Paddle confirms a payment (347)', () => {
  const txn = (over: Record<string, unknown> = {}) => ({ data: { status: 'completed', billed_at: '2027-01-02T12:00:00Z', custom_data: { payer_user_id: USER, band_id: BAND }, items: [{ price: { id: 'pri_x' } }], ...over } });
  it('paid, by this person, for this band; anything else confirms nothing', () => {
    const ids = { bandId: BAND, userId: USER };
    const now = Date.parse('2027-01-02T12:05:00Z');
    expect(transactionPaid(txn(), ids, now)).toBe(true);
    expect(transactionPaid(txn({ status: 'paid' }), ids, now)).toBe(true);
    for (const status of ['ready', 'billed', 'canceled', 'past_due']) expect(transactionPaid(txn({ status }), ids, now), status).toBe(false);
    expect(transactionPaid(txn(), { ...ids, userId: BAND }, now)).toBe(false);
    expect(transactionPaid(txn(), { ...ids, bandId: USER }, now)).toBe(false);
    expect(transactionPaid(txn({ custom_data: null }), ids, now)).toBe(false);
    expect(transactionPaid(null, ids, now)).toBe(false);
    // Shown again days later.
    expect(transactionPaid(txn(), ids, now + 2 * 86_400_000)).toBe(false);
  });
  it('the plan is the price that was paid', () => {
    const products = parseProducts({ lead: { plan: 'bandleader', period: 'month', paddle_price_id: 'pri_x' } });
    expect(transactionPlan(txn(), products)).toBe('bandleader');
    expect(transactionPlan(txn({ items: [{ price: { id: 'pri_other' } }] }), products)).toBeNull();
    expect(transactionSubscription(txn({ subscription_id: 'sub_1' }))).toBe('sub_1');
    expect(transactionSubscription(txn({ subscription_id: null }))).toBeNull();
  });
});

describe('delete-account: the deleted payer\'s Paddle subscriptions end at the period\'s end (F7, 12-13)', () => {
  const running = async () => ({ data: { status: 'active', scheduled_change: null } });
  it('cancels each live subscription once, at the next billing period, and never throws', async () => {
    const calls: string[] = [];
    const out = await cancelPaddleOnDeletion(
      [{ provider_subscription_id: 'sub_a' }, { provider_subscription_id: null }, { provider_subscription_id: 'sub_a' }, { provider_subscription_id: 'sub_b' }],
      async (sub) => {
        calls.push(sub);
        if (sub === 'sub_b') throw new Error('network');
        return { ok: true };
      },
      running,
    );
    expect(calls).toEqual(['sub_a', 'sub_b']);
    expect(out).toEqual({ cancelled: ['sub_a'], failed: ['sub_b'] });
  });

  it('a refused cancel is reported, not thrown', async () => {
    const out = await cancelPaddleOnDeletion([{ provider_subscription_id: 'sub_c' }], async () => ({ ok: false }), running);
    expect(out).toEqual({ cancelled: [], failed: ['sub_c'] });
  });

  // Third payments review 12-28: Paddle takes no "at the period's end" for a paused one, and it charged again.
  it('a paused one is canceled at once, the others at the period\'s end', async () => {
    const calls: string[] = [];
    const cancel = async (id: string, from: string) => { calls.push(`${id} ${from}`); return { ok: true }; };
    await cancelPaddleOnDeletion([{ provider_subscription_id: 'sub_p', status: 'paused' }, { provider_subscription_id: 'sub_d', status: 'past_due' }, { provider_subscription_id: 'sub_e', status: 'ended' }], cancel, running);
    expect(calls).toEqual(['sub_p immediately', 'sub_d next_billing_period', 'sub_e next_billing_period']);
  });

  it('a refusal is checked with Paddle: canceled already is done, paused since is canceled at once', async () => {
    const calls: string[] = [];
    const cancel = async (id: string, from: string) => { calls.push(`${id} ${from}`); return { ok: from === 'immediately' }; };
    const look = async (id: string) => ({ data: id === 'sub_x' ? { status: 'active', scheduled_change: { action: 'cancel' } } : id === 'sub_y' ? { status: 'canceled' } : { status: 'paused' } });
    const out = await cancelPaddleOnDeletion(['sub_x', 'sub_y', 'sub_z'].map((id) => ({ provider_subscription_id: id, status: 'active' })), cancel, look);
    expect(out).toEqual({ cancelled: ['sub_x', 'sub_y', 'sub_z'], failed: [] });
    expect(calls).toEqual(['sub_x next_billing_period', 'sub_y next_billing_period', 'sub_z next_billing_period', 'sub_z immediately']);
  });

  it('what failed is told to the owner, a missing key too, and a test subscription is never asked of the live side', () => {
    expect(deleteAccount).toMatch(/for \(const id of failed\) await trouble\(admin, `\$\{CANCEL_FAILED\} \$\{id\}`\)/);
    expect(deleteAccount).toContain('if (!key) throw new Error');
    expect(deleteAccount).toContain('.eq("sandbox", test)');
    // `ended` is our own backstop's word on a paused one: Paddle still has it.
    expect(deleteAccount).toContain('"past_due", "paused", "ended"]');
  });
});

describe('paddle-portal: which account the caller manages (244, F6 + F14)', () => {
  // M4, 12-28: "Cancel yours" opened nothing once our backstop had called a failing one ended.
  it('one we call ended can still be opened, after the live ones', () => {
    expect(portal).toMatch(/\.eq\("status", "ended"\)\.order\("created_at"/);
    expect(portal).toMatch(/Array\.isArray\(own\) \? own : \[\]\), \.\.\.\(Array\.isArray\(stopped\)/);
  });
  const OTHER = '11111111-1111-4111-8111-111111111111';
  const acct = (o: Record<string, unknown>) => ({ provider: 'paddle', provider_customer_id: 'ctm_1', provider_subscription_id: 'sub_1', payer_user_id: USER, band_id: BAND, plan: 'pro', ...o });
  it('the band\'s paying account when it is the caller\'s', () => {
    expect(portalAccount(acct({}), [], USER, BAND)?.provider_subscription_id).toBe('sub_1');
  });
  it('a second admin\'s subscription, waiting for the band, is still theirs to cancel (F6)', () => {
    const mine = acct({ provider_subscription_id: 'sub_2', provider_customer_id: 'ctm_2' });
    expect(portalAccount(acct({ payer_user_id: OTHER }), [mine], USER, BAND)?.provider_subscription_id).toBe('sub_2');
  });
  it('a Bandleader that covers no band yet (F14)', () => {
    const bl = acct({ provider_subscription_id: 'sub_bl', band_id: null, plan: 'bandleader' });
    expect(portalAccount(null, [bl], USER, BAND)?.provider_subscription_id).toBe('sub_bl');
    expect(portalAccount(null, [acct({ band_id: OTHER, provider_subscription_id: 'sub_x' }), bl], USER, BAND)?.provider_subscription_id).toBe('sub_bl');
  });
  it('nothing of the caller\'s: nothing; a store account or one with no customer is never a portal', () => {
    expect(portalAccount(acct({ payer_user_id: OTHER }), [], USER, BAND)).toBeNull();
    expect(portalAccount(acct({ provider: 'apple' }), [], USER, BAND)).toBeNull();
    expect(portalAccount(null, [acct({ provider_customer_id: null })], USER, BAND)).toBeNull();
  });
});
