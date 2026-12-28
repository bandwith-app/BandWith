// The email to the owner about a payment that went wrong (347, finding O2).
import { describe, expect, it } from 'vitest';
import { billingAlertEmail, isMoney, type BillingAlertItem, type BillingAlertRow } from '../../../supabase/functions/_shared/billing-alert';
import apply from '../../../supabase/migrations/315_store_restart_band.sql?raw';
import sendEmail from '../../../supabase/functions/send-email/index.ts?raw';

const BAND = '33333333-1d2a-4b5c-9e8f-0a1b2c3d4e5f';
const event: BillingAlertItem = { what: 'event', provider: 'paddle', event_id: 'evt_1', type: 'subscription.created', error: 'band_paid_by_other', at: '2027-01-02T20:05:00Z', band_id: BAND, payer_id: '2', subscription_id: 'sub_1', sandbox: false };
const row = (items: BillingAlertItem[], kind: BillingAlertRow['kind'] = 'new'): BillingAlertRow => ({ id: 'a1', kind, created_at: '2027-01-02T20:06:00Z', items, emailed_at: null });

describe('the email about a payment that went wrong', () => {
  it('says what happened, what to do and the ids, in New York time; money first', () => {
    const { subject, text } = billingAlertEmail(row([{ ...event, error: 'refunded', event_id: 'evt_0' }, event]));
    expect(subject).toBe('Payments: look now, 1 payment went wrong');
    expect(text).toContain('Web (Paddle), subscription.created, Jan 2, 2027, 3:05 PM ET');
    expect(text).toContain('this one is paid twice');
    expect(text).toContain(`band ${BAND}`);
    expect(text.indexOf('evt_1')).toBeLessThan(text.indexOf('evt_0'));
    expect(text).toContain('bw_billing_settle(');
    expect(text).not.toMatch(/null|undefined|\n\n\n/);
  });

  it('a payment that never came, a function that keeps failing, a test purchase, the evening', () => {
    const wait = billingAlertEmail(row([{ what: 'not_arrived', at: event.at, plan: 'pro', band_id: BAND, payer_id: '2' }]));
    expect(wait.subject).toBe('Payments: look now, 1 payment went wrong');
    expect(wait.text).toContain('Paid on Jan 2, 2027, 3:05 PM ET, and the Pro plan never came.');
    expect(billingAlertEmail(row([{ what: 'trouble', at: event.at, error: 'paddle-webhook 401', n: 3 }])).text).toContain('paddle-webhook 401: 3 times today');
    const test = billingAlertEmail(row([{ ...event, sandbox: true }]));
    expect(test.subject).toBe('Payments: a test purchase left a note');
    expect(test.text).toContain('TEST PURCHASE.');
    expect(billingAlertEmail(row([event, event], 'nightly')).subject).toBe('Payments: 2 things still open tonight');
  });

  it('a refund alone doesn’t stop a Paddle subscription: every text that asks for one says to cancel too (H2)', () => {
    const said = (error: string) => billingAlertEmail(row([{ ...event, error }])).text;
    for (const n of ['band_paid_by_other', 'band_granted']) expect(said(n), n).toContain('Refund it AND cancel its subscription in Paddle');
    expect(said('refunded_running')).toContain('still runs in Paddle and charges again');
    expect(isMoney({ ...event, error: 'refunded_running' })).toBe(true);
    expect(said('refund_no_account')).toContain('A refund for a subscription we don\'t have here');
  });

  it('a payment only the app speaks of is told as that, never as money gone wrong; PADDLE_ENV says what to set', () => {
    const word = billingAlertEmail(row([{ what: 'not_arrived', at: event.at, plan: 'pro', band_id: BAND, payer_id: '2', proved: false }]));
    expect(word.subject).not.toContain('look now');
    expect(word.text).toContain('Nobody confirmed it');
    expect(billingAlertEmail(row([{ what: 'not_arrived', at: event.at, plan: 'pro', band_id: BAND, payer_id: '2', proved: true }])).text).toContain('Paddle confirmed the payment.');
    expect(billingAlertEmail(row([{ what: 'trouble', at: event.at, error: 'PADDLE_ENV is sandbox, the plans are on sale', n: 1 }])).text).toContain('set PADDLE_ENV to production');
  });

  it('knows every note the writer can leave; one it doesn’t know counts as money', () => {
    const notes = new Set([...apply.matchAll(/array_append\(v_flags, '(\w+)'\)/g), ...apply.matchAll(/THEN '(\w+)'$/gm), ...apply.matchAll(/v_note := '(\w+)'/g)].map((m) => m[1]));
    expect(notes.size).toBeGreaterThan(14);
    for (const n of notes) expect(billingAlertEmail(row([{ ...event, error: n }])).text, n).toMatch(new RegExp(`\\(${n}\\)`));
    expect(isMoney({ ...event, error: 'brand_new' })).toBe(true);
    expect(isMoney({ ...event, error: 'refunded' })).toBe(false);
  });

  it('is sent by the server only, once, to an address that is a setting', () => {
    expect(sendEmail).toMatch(/type as string\) === "billing_alert"\) \{\s+if \(!dispatchSecret\) throw new HttpError\(403/);
    const fn = sendEmail.slice(sendEmail.indexOf('async function sendBillingAlert'), sendEmail.indexOf('serve(async (req)'));
    expect(fn).toContain('Deno.env.get("OWNER_ALERT_EMAIL")');
    expect(fn).toContain('`billing-alert-${id}`');
    expect(fn).toMatch(/if \(alert\.emailed_at\)/);
    expect(fn).not.toMatch(/@/);
  });
});
