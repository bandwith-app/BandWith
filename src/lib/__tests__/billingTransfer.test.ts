// @vitest-environment node
// RevenueCat TRANSFER (12-07): the purchase moves to another app user. The
// event says only who from and who to, so the webhook reads the receiving
// customer's live subscriptions (REST API v2) and applies each as a normal
// subscription event: the new payer, the band it is attributed to.
import { describe, expect, it, vi } from 'vitest';
import {
  revenueCatTransfer,
  transferEvents,
  type RcApi,
  type RcSubscription,
} from '../../../supabase/functions/_shared/billing';

const FROM = '494df886-3530-400b-ac9e-8f2abad7c163';
const TO = '68f09454-e6d7-4e17-9da8-67380df85417';
const BAND = '8b9e3c8d-5d8b-4e17-88b3-360a78ac4cfd';
const AT = Date.UTC(2026, 11, 7, 16, 22);

const transfer = (o: Record<string, unknown> = {}) => ({
  api_version: '1.0',
  event: { id: 'tr_1', type: 'TRANSFER', store: 'APP_STORE', environment: 'SANDBOX', event_timestamp_ms: AT,
    transferred_from: [FROM], transferred_to: [TO], ...o },
});

const sub = (o: Partial<RcSubscription> = {}): RcSubscription => ({
  id: 'sub1', product_id: 'prod_pro_m', status: 'active', auto_renewal_status: 'will_renew',
  current_period_ends_at: Date.UTC(2026, 11, 8, 16, 10), store: 'app_store', environment: 'sandbox',
  store_subscription_identifier: '2000001234567890', ...o,
});

const api = (subs: RcSubscription[], attrs: Record<string, string> = { band_id: BAND }): RcApi & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    subscriptions: vi.fn(async (c: string) => { calls.push(`subs:${c}`); return subs; }),
    attributes: vi.fn(async (c: string) => { calls.push(`attrs:${c}`); return attrs; }),
    storeIdentifier: vi.fn(async (s: RcSubscription) => ({ prod_pro_m: 'bw_pro_monthly', prod_bl_y: 'bw_bandleader_annual' } as Record<string, string>)[s.product_id ?? ''] ?? null),
  };
};

describe('RevenueCat TRANSFER', () => {
  it('reads who the purchase moved to (app user ids that are our users only)', () => {
    expect(revenueCatTransfer(transfer())).toEqual({ provider: 'apple', sandbox: true, event_id: 'tr_1', occurred_at: '2026-12-07T16:22:00.000Z', to: [TO], from: [FROM] });
    // 243 (F3): who it moved from, as RevenueCat names them (an anonymous id can be a customer id here).
    expect(revenueCatTransfer(transfer({ transferred_from: ['$RCAnonymousID:abc', FROM, FROM, ''] }))?.from).toEqual(['$RCAnonymousID:abc', FROM]);
    expect(revenueCatTransfer(transfer({ transferred_to: ['$RCAnonymousID:abc', TO.toUpperCase()] }))?.to).toEqual([TO]);
    expect(revenueCatTransfer(transfer({ type: 'RENEWAL' }))).toBeNull();
    expect(revenueCatTransfer(transfer({ store: 'PADDLE' }))).toBeNull();
    expect(revenueCatTransfer({})).toBeNull();
  });

  it('the live subscription becomes the new payer’s, on the band it is attributed to', async () => {
    const t = revenueCatTransfer(transfer())!;
    const a = api([sub()]);
    const out = await transferEvents(t, a);
    expect(out.errors).toEqual([]);
    expect(out.events).toEqual([{
      provider: 'apple', sandbox: true,
      event: { event_id: 'tr_1:sub1', type: 'TRANSFER', occurred_at: '2026-12-07T16:22:00.000Z', kind: 'subscription',
        subscription_id: '2000001234567890', customer_id: TO, payer_user_id: TO, band_id: BAND, sku: 'bw_pro_monthly',
        status: 'active', period_end: '2026-12-08T16:10:00.000Z', cancel_at: null, transfer_from: [FROM] },
    }]);
    expect(a.calls).toEqual([`subs:${TO}`, `attrs:${TO}`]);
  });

  it('the store’s states: trial, auto-renew off, grace and retry, paused, expired', async () => {
    const t = revenueCatTransfer(transfer())!;
    const one = async (o: Partial<RcSubscription>) => (await transferEvents(t, api([sub(o)]))).events[0]?.event;
    expect((await one({ status: 'trialing' }))?.status).toBe('trialing');
    expect(await one({ auto_renewal_status: 'will_not_renew' })).toMatchObject({ status: 'active', cancel_at: '2026-12-08T16:10:00.000Z' });
    expect((await one({ status: 'in_grace_period' }))?.status).toBe('past_due');
    expect((await one({ status: 'in_billing_retry' }))?.status).toBe('past_due');
    expect((await one({ status: 'paused' }))?.status).toBe('paused');
    expect((await one({ status: 'expired' }))?.status).toBe('ended');
    expect(await one({ status: 'unknown' })).toBeUndefined();
    expect(await one({ store: 'stripe' })).toBeUndefined();
  });

  it('each store and environment as the subscription says; Bandleader needs no band', async () => {
    const t = revenueCatTransfer(transfer())!;
    const out = await transferEvents(t, api([sub({ id: 'g', store: 'play_store', environment: 'production', product_id: 'prod_bl_y', store_subscription_identifier: 'GPA.1' })], {}));
    expect(out.events[0]).toMatchObject({ provider: 'google', sandbox: false, event: { sku: 'bw_bandleader_annual', band_id: null, subscription_id: 'GPA.1' } });
  });

  it('a Play subscription is named without its base plan', async () => {
    const a = api([sub({ store: 'play_store', environment: 'production', product_id: 'prod_play' })]);
    a.storeIdentifier = vi.fn(async () => 'bw_pro_annual:annual');
    const { events } = await transferEvents(revenueCatTransfer(transfer({ store: 'PLAY_STORE' }))!, a);
    expect(events[0]).toMatchObject({ provider: 'google', event: { sku: 'bw_pro_annual' } });
  });

  it('a product it cannot name, or an API error, is reported, never guessed', async () => {
    const t = revenueCatTransfer(transfer())!;
    const unknown = await transferEvents(t, api([sub({ product_id: 'prod_x' })]));
    expect(unknown.events).toEqual([]);
    expect(unknown.errors).toEqual(['sub1: no store product for prod_x']);
    const a = api([]);
    a.subscriptions = vi.fn(async () => { throw new Error('RevenueCat 404 resource_missing on /customers/…/subscriptions: check REVENUECAT_PROJECT_ID'); });
    const failed = await transferEvents(t, a);
    expect(failed.events).toEqual([]);
    expect(failed.errors[0]).toContain('REVENUECAT_PROJECT_ID');
  });

  // Dec 23: an old, ended subscription listed first closed the payer's account, and the
  // live one of the same transfer then came "stale": Restore gave Free to a paying band.
  it('a live subscription goes alone: the ended ones of the same store never close it', async () => {
    const t = revenueCatTransfer(transfer())!;
    const old = sub({ id: 'old', status: 'expired', current_period_ends_at: Date.UTC(2026, 11, 1), store_subscription_identifier: '1' });
    const live = sub({ id: 'live', product_id: 'prod_bl_y', store_subscription_identifier: '2' });
    const google = sub({ id: 'g', store: 'play_store', status: 'expired', store_subscription_identifier: 'GPA.1' });
    const prod = sub({ id: 'p', status: 'expired', environment: 'production', store_subscription_identifier: '3' });
    const { events } = await transferEvents(t, api([old, google, live, prod]));
    // Another store, or the other environment, is another account: its end still counts.
    expect(events.map((e) => e.event.event_id)).toEqual(['tr_1:live', 'tr_1:g', 'tr_1:p']);
  });

  it('only ended ones: all are sent, so the plan does end', async () => {
    const t = revenueCatTransfer(transfer())!;
    const { events } = await transferEvents(t, api([sub({ id: 'a', status: 'expired' }), sub({ id: 'b', status: 'expired' })]));
    expect(events.map((e) => e.event.status)).toEqual(['ended', 'ended']);
  });

  it('a live one it cannot name keeps the ended ones back too, and is reported', async () => {
    const t = revenueCatTransfer(transfer())!;
    const { events, errors } = await transferEvents(t, api([sub({ id: 'old', status: 'expired' }), sub({ id: 'live', product_id: 'prod_x' })]));
    expect(events).toEqual([]);
    expect(errors).toEqual(['live: no store product for prod_x']);
  });
});
