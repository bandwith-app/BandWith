import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import { QUOTE_STRINGS } from '../strings';
import { CONTRACT_STRINGS } from '../../contract/strings';
import { RIDER_STRINGS } from '../../rider/strings';

/**
 * 344: the band cancelled a gig after the client had accepted. The page said "The date is confirmed", or asked for the
 * deposit "Now"; the rider asked the venue for an answer, the contract for a signature.
 */
type Json = Record<string, unknown>;
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
let answers: Record<string, unknown> = {};
let close = () => {};
beforeEach(() => {
  close = pageListeners();
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00Z') });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const fn = String(url).split('/rpc/')[1];
    return { ok: fn in answers, status: fn in answers ? 200 : 404, json: async () => answers[fn] ?? null, text: async () => '' } as Response;
  }));
});
afterEach(() => {
  close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const pages = { quote: () => import('../../quote'), contract: () => import('../../contract'), rider: () => import('../../rider') };
async function open(page: keyof typeof pages, lang: string, given: Json) {
  answers = given;
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/${page}.html?t=${'a'.repeat(64)}&l=${lang}`);
  await pages[page]();
  await vi.advanceTimersByTimeAsync(5);
}
const text = () => flat(document.getElementById('app')!.textContent ?? '');
const by = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const usd = (lang: string, n: number) => flat(new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n));

const quote = {
  v: 1, ref: 'Q-1', title: 'Carter wedding', eventType: 'Wedding', date: '2027-06-12', start: '19:00', end: '23:00', venue: 'Rhinecliff Barn', city: 'Rhinecliff', guests: 120, lineup: null, sets: null,
  items: [{ label: 'MAIN BAND', detail: null, amount: 2400 }], currency: 'USD', subtotal: 2400, discount: 0, discountNote: null, net: 2400, vatLabel: '', vat: 0, total: 2400, totalLabel: '$2,400.00',
  deposit: { percent: 30, amount: 720 },
};
const pay = { bank: [{ label: 'Account', value: '000123' }], stripeUrl: 'https://buy.stripe.com/test', reference: 'Q-1 · Deposit' };
const view = (over: Json = {}): Json => ({
  status: 'accepted', lang: 'en', band_name: 'Velvet Static', client_name: 'Emma Carter', version: 1, updated_at: null, pdf_url: null, accepted_name: 'Emma Carter', accepted_at: '2026-12-20T15:00:00Z',
  declined_at: null, decline_reason: null, expired: false, unavailable: false, messages: [], quote, balance: null, deposit_paid: false, deposit_paid_amount: null, deposit_paid_currency: null, ...over,
});
const off = (over: Json = {}) => ({ deposit: null, paid: null, paid_at: null, ...over });
const asQuote = (v: Json) => ({ bw_quote_link_seen: v, bw_quote_link_view: v });
const paid = { deposit_paid: true, deposit_paid_amount: 720, deposit_paid_currency: 'USD' };

describe('the client’s quote, accepted, then called off', () => {
  it.each(LANGS)('says so first, says who to write to, and asks for nothing (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open('quote', lang, asQuote(view({ called_off: off() })));
    const card = by('called-off')!;
    expect(document.querySelector('#app section')).toBe(card);
    expect(card.querySelector('h2')!.textContent).toBe(S.offTitle);
    expect(card.textContent).toContain(fill(S.offBody, { band: 'Velvet Static' }));
    // Who accepted and when stays on record.
    expect(card.textContent).toContain('Emma Carter');
    expect(card.textContent).toContain('2026');
    for (const not of [S.acceptedTitle, S.depositPaidTitle, S.depositTitle, S.howItGoes, S.nextTitle, S.stepBalanceLater.replace('{band}', 'Velvet Static')]) expect(text()).not.toContain(not);
    expect(document.querySelector('[data-state]')).toBeNull();
    expect(by('off-received')).toBeNull();
    expect(by('action-bar')).toBeNull();
    // The quote and the messages are still there.
    expect(flat(by('quote-ticket')!.textContent ?? '')).toContain(usd(lang, 2400));
    // No tick on it: the date is off.
    expect(by('quote-ticket')!.querySelector('.said-so')).toBeNull();
    expect([...document.querySelectorAll('button')].some((b) => flat(b.textContent ?? '') === S.send)).toBe(true);
    expect(text()).not.toMatch(/undefined|NaN|\{\w+\}/);
  });

  it.each(LANGS)('the deposit received stays, and the date is not confirmed any more (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open('quote', lang, asQuote(view({ ...paid, called_off: off({ deposit: 720 }) })));
    const card = by('off-received')!;
    expect(card.querySelector('h2')!.textContent).toBe(fill(S.offReceived, { band: 'Velvet Static' }));
    expect([...card.querySelectorAll('.totals span')].map((x) => flat(x.textContent ?? ''))).toEqual([S.depositRow, usd(lang, 720)]);
    expect(by('deposit-paid')).toBeNull();
    const confirmed = S.depositPaidBodyNoAmount.split('. ').slice(-1)[0];
    expect(text()).not.toContain(confirmed);
  });

  it('says what came in when it was less, "Received" when no amount was recorded, and nothing when none of it came in', async () => {
    await open('quote', 'en', asQuote(view({ ...paid, called_off: off({ deposit: 300 }) })));
    expect(flat(by('off-received')!.textContent!)).toBe('What Velvet Static receivedDeposit$300');
    // What was agreed is not what came in: the row of the quote says "asked".
    expect(text()).toContain('Deposit asked 30%$720');
    await open('quote', 'en', asQuote(view({ deposit_paid: true, called_off: off() })));
    expect(flat(by('off-received')!.textContent!)).toBe('What Velvet Static receivedDepositReceived');
    await open('quote', 'en', asQuote(view({ ...paid, called_off: off({ deposit: 0 }) })));
    expect(by('off-received')).toBeNull();
  });

  it('paid in full: the whole sum and its day', async () => {
    await open('quote', 'en', asQuote(view({ ...paid, called_off: off({ deposit: 720, paid: 2400, paid_at: '2026-12-22T15:00:00Z' }) })));
    expect(flat(by('off-received')!.textContent!)).toMatch(/^What Velvet Static receivedPaid\$2,400On .*22.*2026$/);
    expect(by('invoice-ticket')).toBeNull();
  });

  it('asks for nothing even when the way to pay, or a balance, came with it', async () => {
    const balance = { v: 1, currency: 'USD', total: 2400, received: [], amount: 1680, amountLabel: '$1,680', dueDate: null, reference: 'Q-1', bank: null, stripeUrl: 'https://buy.stripe.com/test', cash: null, note: null };
    for (const v of [view({ quote: { ...quote, pay }, called_off: off() }), view({ balance, called_off: off() })]) {
      await open('quote', 'en', asQuote(v));
      expect(by('called-off')).toBeTruthy();
      for (const id of ['deposit-pay', 'deposit-next', 'pay-card', 'invoice-ticket', 'action-bar']) expect(by(id), id).toBeNull();
      expect(document.querySelector('a[href*="stripe"]')).toBeNull();
    }
  });

  it('promises nothing about the money, in any language', () => {
    for (const lang of LANGS) {
      const S = QUOTE_STRINGS[lang];
      for (const s of [S.offTitle, S.offBody, S.offAccepted, S.offAcceptedBand, S.offReceived]) expect(s).not.toMatch(/refund|rimbors|reembols|rembours|erstatt|zurück/i);
    }
  });

  it('an open page changes when the band calls it off, and back', async () => {
    const on = view(paid);
    await open('quote', 'en', asQuote(on));
    expect(by('deposit-paid')!.textContent).toContain('The date is confirmed.');
    answers = asQuote(view({ ...paid, called_off: off({ deposit: 720 }) }));
    await vi.advanceTimersByTimeAsync(16_000);
    expect(by('called-off')).toBeTruthy();
    expect(text()).not.toContain('The date is confirmed.');
    answers = asQuote(on);
    await vi.advanceTimersByTimeAsync(16_000);
    expect(by('called-off')).toBeNull();
    expect(by('deposit-paid')).toBeTruthy();
  });

  it('before 344, and with the gig on, the page is the one of before', async () => {
    await open('quote', 'en', asQuote(view(paid)));
    const before = document.getElementById('app')!.innerHTML;
    await open('quote', 'en', asQuote(view({ ...paid, called_off: null })));
    expect(document.getElementById('app')!.innerHTML).toBe(before);
    expect(by('called-off')).toBeNull();
  });
});

describe('the rider and the contract of a gig called off', () => {
  const rider = { title: 'Technical rider', version: 2, notes: 'Two circuits.', band_name: 'Velvet Static', event_title: 'Pier party', event_date: '2027-07-01', start_time: '19:00:00', end_time: null, load_in_time: null, soundcheck_time: null, venue_name: 'Pier 9', venue_city: 'Beacon, NY', stage: null };
  const given = { answer: 'ok', name: 'Jo Park', role: 'Sound', note: null, version: 2, at: '2026-12-20T15:00:00Z' };
  const deal = { title: 'Performance agreement', status: 'sent', band_name: 'Velvet Static', client_name: 'Emma Carter', event_name: 'Pier party', event_date: '2027-07-01', expires_at: null, content: 'The fee is $2,400.', sent_at: '2026-12-20T15:00:00Z', signed_at: null, updated_at: '2026-12-20T15:00:00Z' };
  const buttons = () => [...document.querySelectorAll('button')].map((b) => flat(b.textContent ?? ''));

  it.each(LANGS)('the rider says it first and asks the venue nothing (%s)', async (lang) => {
    const S = RIDER_STRINGS[lang];
    expect([S.offTitle, CONTRACT_STRINGS[lang].offTitle, CONTRACT_STRINGS[lang].offBody]).toEqual([QUOTE_STRINGS[lang].offTitle, QUOTE_STRINGS[lang].offTitle, S.offBody]);
    await open('rider', lang, { bw_rider_view: { ...rider, called_off: true }, bw_rider_answer_view: { version: 2, open: true, answer: null, answered_version: null } });
    expect(document.querySelector('#app section')).toBe(by('called-off'));
    expect(by('called-off')!.textContent).toBe(S.offTitle + fill(S.offBody, { band: 'Velvet Static' }));
    expect(text()).not.toContain(S.answerTitle);
    expect(buttons()).not.toContain(S.looksGood);
    expect(document.querySelector('.btn.lime')!.textContent).toContain(S.downloadPdf);
    expect(text()).toContain('Pier party');
  });
  it('an answer already given stays, with nothing to change', async () => {
    const S = RIDER_STRINGS.en;
    const state = { version: 2, open: true, answer: given, answered_version: null };
    await open('rider', 'en', { bw_rider_view: { ...rider, called_off: true }, bw_rider_answer_view: state });
    expect(text()).toContain(S.looksGood);
    expect(buttons()).not.toContain(S.changeAnswer);
    await open('rider', 'en', { bw_rider_view: { ...rider, called_off: false }, bw_rider_answer_view: state });
    expect(by('called-off')).toBeNull();
    expect(buttons()).toContain(S.changeAnswer);
  });
  it.each(LANGS)('the contract says it first and doesn’t ask to be signed (%s)', async (lang) => {
    const S = CONTRACT_STRINGS[lang];
    await open('contract', lang, { bw_contract_view: { ...deal, called_off: true } });
    expect(document.querySelector('#app section')).toBe(by('called-off'));
    expect(text()).not.toContain(S.nextTitle);
    expect(text()).not.toContain(fill(S.nextBody, { band: 'Velvet Static' }));
    expect(buttons()).toEqual([S.download]);
    expect(text()).toContain('The fee is $2,400.');
    await open('contract', lang, { bw_contract_view: { ...deal, called_off: false } });
    expect(by('called-off')).toBeNull();
    expect(text()).toContain(S.nextTitle);
  });
});
