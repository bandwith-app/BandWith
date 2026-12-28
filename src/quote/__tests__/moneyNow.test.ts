/** F1 (second walk, Dec 27): the client's page after money came in. Rosa Whitfield, $2,400, a $720 deposit. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import { QUOTE_STRINGS } from '../strings';

type Json = Record<string, unknown>;
let answer: Json = {};
let close = () => {};
beforeEach(() => {
  close = pageListeners();
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00Z') });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const known = /bw_quote_link_(seen|view)$/.test(String(url));
    return { ok: known, status: known ? 200 : 404, json: async () => (known ? answer : null), text: async () => '' } as Response;
  }));
});
afterEach(() => {
  close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const by = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = () => flat(document.getElementById('app')!.textContent);
const PDF = `https://example.supabase.co/storage/v1/object/public/quotes/quotes/11111111-1111-4111-8111-111111111111/q.pdf`;
const quote = {
  v: 1, ref: 'Q-1', title: 'Whitfield Anniversary', eventType: 'Party', date: '2027-02-20', start: '19:00', end: '23:00', venue: 'Rhinecliff Barn', city: 'Rhinecliff', guests: 90, lineup: null, sets: null,
  items: [{ label: 'MAIN BAND', detail: null, amount: 2400 }], currency: 'USD', subtotal: 2400, discount: 0, discountNote: null, net: 2400, vatLabel: '', vat: 0, total: 2400, totalLabel: '$2,400.00',
  deposit: { percent: 30, amount: 720 }, pay: { bank: [{ label: 'Account', value: '000123' }], stripeUrl: 'https://buy.stripe.com/test', reference: 'Q-1 · Deposit' },
};
const balance = {
  v: 1, currency: 'USD', total: 2400, received: [], other: 0, amount: 2400, amountLabel: '$2,400', dueDate: '2027-02-10', reference: 'Q-1 · Balance',
  bank: [{ label: 'Account', value: '000123' }], stripeUrl: null, cash: null, note: null,
};
async function open(over: Json, lang = 'en') {
  answer = {
    status: 'accepted', lang, band_name: 'The Hudson Band', client_name: 'Rosa Whitfield', version: 1, updated_at: null, pdf_url: PDF, accepted_name: 'Rosa Whitfield', accepted_at: '2026-12-20T15:00:00Z',
    declined_at: null, decline_reason: null, expired: false, unavailable: false, messages: [], quote, balance: null, deposit_paid: false, deposit_paid_amount: null, deposit_paid_currency: null, ...over,
  };
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${'a'.repeat(64)}&l=${lang}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(5);
}
const paid = { deposit_paid: true, deposit_paid_amount: 720, deposit_paid_currency: 'USD' };

describe('the client’s page knows what came in', () => {
  it.each(['en', 'it', 'es', 'fr', 'de', 'pt'] as const)('the gig marked paid, no balance ever asked: paid in full, nothing to pay (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open({ gig_paid: 'full', ...paid }, lang);
    expect(text()).toContain(S.paidTitle);
    expect(text()).toContain(S.depositReceivedRow);
    expect(by('deposit-pay')).toBeNull();
    expect(by('pay-card')).toBeNull();
    expect(by('action-bar')).toBeNull();
    expect(text()).not.toContain('000123');
    expect(document.querySelector('[data-state="now"]')).toBeNull();
    expect(text()).not.toMatch(/undefined|NaN|\{\w+\}/);
  });
  it('paid with no deposit recorded: the same, and no deposit is said to have come in', async () => {
    await open({ gig_paid: 'full' });
    expect(text()).toContain('Paid in full. Thank you!');
    expect(text()).not.toContain('Deposit received');
    expect(by('deposit-pay')).toBeNull();
  });
  it('marked paid for less: no payment is asked for, and "paid in full" isn’t said', async () => {
    await open({ gig_paid: 'part' });
    expect(by('deposit-pay')).toBeNull();
    expect(text()).not.toContain('000123');
    expect(text()).not.toContain('Paid in full');
  });
  it('a deposit recorded after the balance went out: it is counted, and what is left is less', async () => {
    await open({ balance, ...paid });
    expect(flat(by('balance-amount')!.textContent)).toBe('$1,680');
    expect(text()).toContain('Deposit received−$720');
    expect(text()).toContain('$720 of $2,400');
  });
  it('a balance that counted it already stays as sent', async () => {
    await open({ balance: { ...balance, received: [{ label: 'Deposit received', amount: 720 }], amount: 1680 }, ...paid });
    expect(flat(by('balance-amount')!.textContent)).toBe('$1,680');
    expect(text().split('Deposit received−$720')).toHaveLength(2);
  });
  it('the whole price came in as the deposit: paid', async () => {
    await open({ balance, ...paid, deposit_paid_amount: 2400 });
    expect(text()).toContain('Paid in full. Thank you!');
    expect(by('pay-card')).toBeNull();
  });
  it('the PDF drawn before the deposit came in isn’t offered: the page is, as a PDF', async () => {
    await open({});
    expect(document.querySelector('.stack a[href]')).not.toBeNull();
    await open(paid);
    expect(document.querySelector('.stack a[href]')).toBeNull();
    expect(text()).toContain(QUOTE_STRINGS.en.savePdf);
    expect(text()).not.toContain(QUOTE_STRINGS.en.pdfPending);
  });
});
