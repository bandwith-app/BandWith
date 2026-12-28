import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import { quoteEmailAbout, quoteEmailVars } from '../../../supabase/functions/_shared/quote-email-strings';
import { QUOTE_STRINGS } from '../strings';

/**
 * 352: the band asks to change a quote the client accepted. The page says what it was and what it would be, and what
 * they accepted stands until they answer. F9: a yes recorded in the app says who recorded it.
 */
type Json = Record<string, unknown>;
const LANGS = ['en', 'it', 'es', 'fr', 'de', 'pt'] as const;
let answers: Record<string, unknown> = {};
let calls: [string, Json][] = [];
let close = () => {};
beforeEach(() => {
  close = pageListeners();
  calls = [];
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00Z') });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body?: string }) => {
    const fn = String(url).split('/rpc/')[1];
    calls.push([fn, JSON.parse(init?.body ?? '{}')]);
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
async function open(lang: string, v: Json, more: Json = {}) {
  answers = { bw_quote_link_seen: v, bw_quote_link_view: v, ...more };
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${'a'.repeat(64)}&l=${lang}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(5);
}
const by = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = () => flat(document.getElementById('app')!.textContent ?? '');
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const press = async (words: string) => {
  [...document.querySelectorAll('button')].find((b) => flat(b.textContent ?? '') === words)!.click();
  await vi.advanceTimersByTimeAsync(5);
};
const quote = {
  v: 1, ref: 'Q-1', title: 'Carter wedding', eventType: 'Wedding', date: '2027-06-12', start: '19:00', end: '23:00', venue: 'Rhinecliff Barn', city: 'Rhinecliff', guests: 120, lineup: null, sets: null,
  items: [{ label: 'MAIN BAND', detail: null, amount: 3500 }], currency: 'USD', subtotal: 3500, discount: 0, discountNote: null, net: 3500, vatLabel: '', vat: 0, total: 3500, totalLabel: '$3,500.00', deposit: { percent: 30, amount: 1050 },
};
const proposed = { ...quote, end: '23:59', items: [...quote.items, { label: 'ONE HOUR MORE', detail: null, amount: 500 }], subtotal: 4000, net: 4000, total: 4000, totalLabel: '$4,000.00', deposit: { percent: 30, amount: 1200 } };
const view = (over: Json = {}): Json => ({
  status: 'accepted', lang: 'en', band_name: 'Velvet Static', client_name: 'Emma Carter', version: 1, updated_at: null, pdf_url: null, accepted_name: 'Emma Carter', accepted_at: '2026-12-20T15:00:00Z',
  declined_at: null, decline_reason: null, expired: false, unavailable: false, messages: [], quote, balance: null, deposit_paid: true, deposit_paid_amount: 1050, deposit_paid_currency: 'USD', ...over,
});
const asked = view({ change: { status: 'asked', version: 2, at: '2026-12-28T14:00:00Z', quote: proposed } });

describe('a change of the accepted quote', () => {
  it.each(LANGS)('says what it was and what it would be, first on the page, with the money in still counted (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open(lang, asked);
    const card = by('change-asked')!;
    expect(document.querySelector('#app section')).toBe(card);
    const usd = (n: number) => flat(new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n));
    const rows = flat(by('change-rows')!.textContent ?? '');
    for (const x of [S.time, S.total, usd(3500), usd(4000), usd(1050), usd(1200)]) expect(rows).toContain(x);
    // What they paid and what the change leaves, on its own total.
    expect(flat(by('change-money')!.textContent ?? '')).toBe(flat(fill(S.chgMoney, { paid: usd(1050), left: usd(2950) })));
    // What was accepted still stands under it, with its own total.
    expect(flat(by('ticket-total')!.textContent ?? '')).toBe(usd(3500));
    expect(by('deposit-paid')).toBeTruthy();
    // One lime button: the yes.
    expect([...document.querySelectorAll('.btn.lime')].map((b) => flat(b.textContent ?? ''))).toEqual([S.chgAccept]);
    expect(text()).not.toMatch(/undefined|NaN|\{\w+\}/);
  });

  it('yes: with their name, the box ticked, on the version they saw', async () => {
    const S = QUOTE_STRINGS.en;
    await open('en', asked, { bw_quote_change_respond: view({ version: 2, quote: proposed, accepted_at: '2026-12-28T15:00:00Z' }) });
    await press(S.chgAccept);
    expect(text()).toContain(S.needName);
    (document.getElementById('acc-name') as HTMLInputElement).value = 'Emma Carter';
    await press(S.chgAccept);
    expect(text()).toContain(S.needCheck);
    expect(calls.some(([fn]) => fn === 'bw_quote_change_respond')).toBe(false);
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    await press(S.chgAccept);
    expect(calls.find(([fn]) => fn === 'bw_quote_change_respond')![1]).toMatchObject({ p_action: 'accept', p_name: 'Emma Carter', p_version: 2 });
    expect(by('change-asked')).toBeNull();
    expect(flat(by('ticket-total')!.textContent ?? '')).toBe('$4,000');
  });

  it('yes to another day: the day, and the balance by the new one, right there', async () => {
    const S = QUOTE_STRINGS.en;
    const balance = (dueDate: string) => ({ v: 1, currency: 'USD', total: 3500, received: [{ label: 'Deposit received', amount: 1050 }], other: 0, amount: 2450, amountLabel: '$2,450', dueDate, reference: 'Q-1', bank: null, stripeUrl: null, cash: 'Cash', note: null });
    const next = { ...quote, date: '2027-06-19' };
    await open('en', view({ balance: balance('2027-06-12'), change: { status: 'asked', version: 2, at: '2026-12-28T14:00:00Z', quote: next } }), {
      bw_quote_change_respond: view({ version: 2, quote: next, balance: balance('2027-06-19') }),
    });
    expect(text()).toContain(fill(S.balanceDueBy, { date: 'June 12, 2027' }));
    (document.getElementById('acc-name') as HTMLInputElement).value = 'Emma Carter';
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    await press(S.chgAccept);
    expect(text()).toContain(fill(S.balanceDueBy, { date: 'June 19, 2027' }));
    expect(text()).not.toMatch(/June? 12/);
  });

  // 5-Y: the email of the change said May 5, the page it links to April 24, and the card named no day.
  const [G, N] = ['2027-06-12', '2027-06-19'];
  // [asked by, more on the balance, the gig now, the day in the change, the day it would be]
  const RULES: [string, string, Json, string, string, string][] = [
    ['the gig’s day', G, {}, G, N, '2027-06-19'],
    ['7 days after', N, {}, G, N, '2027-06-26'],
    ['14 days after', '2027-06-26', {}, G, N, '2027-07-03'],
    ['picked by hand', '2027-06-01', {}, G, N, '2027-06-01'],
    ['picked by hand, now after the gig', '2027-06-01', {}, G, '2027-05-22', '2027-05-22'],
    ['picked after the gig', '2027-06-15', {}, G, N, '2027-06-15'],
    ['the gig there already, on its own page', N, { dueRule: '0' }, N, N, N],
    ['the gig on another day already, 7 days after', '2027-07-03', { dueRule: '7' }, '2027-06-26', N, '2027-06-26'],
    ['pulled back by an earlier move', '2027-05-22', { dueRule: '2027-06-01' }, '2027-05-22', N, '2027-06-01'],
  ];
  const waiting = (due: string, more: Json, gig: string, next: Json): Json => view({
    balance: { v: 1, currency: 'USD', total: 3500, received: [{ label: 'Deposit received', amount: 1050 }], other: 0, amount: 2450, amountLabel: '$2,450', dueDate: due, reference: 'Q-1', bank: null, stripeUrl: null, cash: null, note: null, ...more },
    change: { status: 'asked', version: 2, at: '2026-12-28T14:00:00Z', quote: { ...quote, ...next }, gig_date: gig },
  });
  const mailOf = (v: Json, lang: (typeof LANGS)[number]) => {
    const about = quoteEmailAbout('updated', true, quote, v);
    return quoteEmailVars({ kind: about.kind, lang, band: 'Velvet Static', ref: 'Q-1', event: 'Carter wedding', to: 'emma@example.com', url: 'https://example.com', moneyIn: about.moneyIn, agreed: about.agreed } as never).StepLastNote;
  };
  const long = (d: string, lang = 'en') => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00`));
  it.each(RULES)('the day to pay by, as the email of the change says it: %s', async (_n, due, more, gig, date, then) => {
    const v = waiting(due, more, gig, { date });
    await open('en', v);
    expect(mailOf(v, 'en')).toContain(long(then));
    expect(by('change-due')?.textContent ?? null).toBe(then === due ? null : `The balance would be due by ${long(then)} instead of ${long(due)}.`);
    // The balance itself: today's day, until the yes.
    expect(text()).toContain(fill(QUOTE_STRINGS.en.balanceDueBy, { date: long(due) }));
  });
  it.each(LANGS)('in their language, the same day as the email (%s)', async (lang) => {
    const v = waiting(N, {}, G, { date: N });
    await open(lang, v);
    expect(by('change-due')!.textContent).toBe(fill(QUOTE_STRINGS[lang].chgDue, { date: long('2027-06-26', lang), was: long(N, lang) }));
    expect(mailOf(v, lang)).toContain(long('2027-06-26', lang));
  });
  it('another price too, the balance paid, or no new day: no day is named', async () => {
    for (const v of [waiting(G, {}, G, { date: N, total: 4000 }), { ...waiting(G, {}, G, { date: N }), balance_paid: true }, waiting(G, {}, G, { end: '23:59' })]) {
      await open('en', v);
      expect([by('change-asked') !== null, by('change-due')]).toEqual([true, null]);
    }
  });

  it('no: it stays as it was, and says so', async () => {
    const S = QUOTE_STRINGS.en;
    await open('en', asked, { bw_quote_change_respond: view({ change: { status: 'declined', version: 2, at: '2026-12-28T15:00:00Z' } }) });
    (document.getElementById('reason') as HTMLTextAreaElement).value = 'We finish at eleven';
    await press(S.chgDecline);
    expect(calls.find(([fn]) => fn === 'bw_quote_change_respond')![1]).toMatchObject({ p_action: 'decline', p_reason: 'We finish at eleven', p_version: 2 });
    expect(by('change-declined')!.textContent).toContain(S.chgDeclinedTitle);
    expect(flat(by('ticket-total')!.textContent ?? '')).toBe('$3,500');
  });

  it('another change while the page is open: the box ticked for the first is not a yes to the second', async () => {
    await open('en', asked);
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    const other = view({ change: { status: 'asked', version: 3, at: '2026-12-28T15:00:00Z', quote: { ...proposed, total: 4200 } } });
    answers = { bw_quote_link_view: other };
    await vi.advanceTimersByTimeAsync(16_000);
    expect((document.getElementById('acc-check') as HTMLInputElement).checked).toBe(false);
    expect(flat(by('change-rows')!.textContent ?? '')).toContain('$4,200');
  });

  it('asked while the page is open: it shows by itself', async () => {
    await open('en', view());
    expect(by('change-asked')).toBeNull();
    answers = { bw_quote_link_view: asked };
    await vi.advanceTimersByTimeAsync(16_000);
    expect(by('change-asked')).toBeTruthy();
  });
});

// The review of 352: paid $1,050 as the deposit and $500 typed as "Other payments" on a balance asked at $3,500.
describe('money paid besides the deposit', () => {
  const sent = { v: 1, currency: 'USD', total: 3500, received: [{ label: 'Deposit received', amount: 1050 }, { label: 'Already paid', amount: 500 }], other: 500, amount: 1950, amountLabel: '$1,950', dueDate: '2027-06-01', reference: '', bank: null, stripeUrl: null, cash: 'Cash', note: null };
  it('the change counts all of it', async () => {
    await open('en', { ...asked, balance: sent });
    expect(by('change-money')!.textContent).toBe('You already paid $1,550. With the change, $2,450 is left to pay.');
  });
  it.each(LANGS)('after their yes, the balance not asked again yet: what they paid and what is left, nothing to pay now (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open(lang, view({ quote: proposed, version: 2, other_paid: 500 }));
    const usd = (n: number) => flat(new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n));
    for (const x of [S.otherPaidRow, `−${usd(1050)}`, `−${usd(500)}`, usd(2450)]) expect(text()).toContain(x);
    const steps = [...document.querySelectorAll('.step')].map((e) => [e.getAttribute('data-step'), e.getAttribute('data-state')]);
    expect(steps).toEqual([['accept', 'done'], ['deposit', 'done'], ['other', 'done'], ['balance', 'later']]);
    expect(text()).not.toContain(usd(2950));
    expect(by('pay-card')).toBeNull();
    expect(text()).not.toMatch(/undefined|NaN|\{\w+\}/);
  });
  it('no deposit in, $500 besides: no deposit is asked, as in the band’s app', async () => {
    await open('en', view({ quote: proposed, version: 2, other_paid: 500, deposit_paid: false, deposit_paid_amount: null }));
    expect(document.querySelector('[data-step="deposit"]')).toBeNull();
    expect(flat(document.querySelector('[data-step="balance"]')!.textContent ?? '')).toContain('$3,500');
    expect(by('deposit-pay')).toBeNull();
  });
  it('after their yes no PDF of the question is offered, nor promised: the page itself is saved', async () => {
    await open('en', view({ quote: proposed, version: 2, deposit_paid: false, deposit_paid_amount: null }));
    expect(text()).not.toContain(QUOTE_STRINGS.en.pdfPending);
    expect(text()).toContain(QUOTE_STRINGS.en.savePdf);
    // The package they had picked is still on the version with the change.
    await open('en', view({ quote: { ...proposed, chosenOption: { id: 'o2', label: 'Six-piece', of: 2 } }, version: 2, deposit_paid: false, deposit_paid_amount: null }));
    expect(text()).toContain('Six-piece');
    expect(text()).not.toContain(QUOTE_STRINGS.en.pdfPending);
    expect(text()).toContain(QUOTE_STRINGS.en.savePdf);
  });
});

describe('F9: a yes given by phone', () => {
  it.each(LANGS)('says who in the band recorded it, never the client (%s)', async (lang) => {
    const S = QUOTE_STRINGS[lang];
    await open(lang, view({ accepted_by_band: 'Mia Torres' }));
    expect(text()).toContain(fill(S.acceptedBodyBy.split(' (')[0], { who: 'Mia Torres' }).split('{')[0].split(' 2')[0].slice(0, 12));
    expect(text()).toContain('Mia Torres');
    expect(text()).not.toContain('Emma Carter accepted');
    expect(text()).not.toContain(S.acceptedLegal);
  });
  it('an older record with no name of who did it reads as before', async () => {
    const S = QUOTE_STRINGS.en;
    await open('en', view());
    expect(text()).toContain('Emma Carter accepted this quote');
    expect(text()).toContain(S.acceptedLegal);
  });
});
