import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { QuoteLinkView } from '../types';
import { QUOTE_STRINGS } from '../strings';

/**
 * Feedback 12-20 on the client page (/quote.html, the real src/quote.ts in
 * jsdom, the page RPCs answered here, harness of quotePage.test.ts):
 * - #127: the booking conditions chosen (cancellation, how to pay, hotel) are on the page.
 * - #143: an answer recorded while the page is open shows up within the shorter check,
 *   on the same version; after a "no" Accept stays (the client may change their mind).
 * - #154/#307: a way to pay is promised only when the band has payment details; else
 *   "<band> will send you the payment details".
 */
const S = QUOTE_STRINGS.en;
const TOKEN = 'a'.repeat(64);

const base = (over: Partial<QuoteLinkView> = {}): QuoteLinkView => ({
  status: 'viewed',
  lang: 'en',
  band_name: 'The Night Shift',
  client_name: 'Emma Carter',
  version: 1,
  updated_at: null,
  pdf_url: null,
  accepted_name: null,
  accepted_at: null,
  declined_at: null,
  decline_reason: null,
  expired: false,
  messages: [],
  quote: {
    v: 1,
    ref: 'Q-2026-0042',
    title: 'Rooftop wedding',
    items: [{ label: 'MAIN BAND', detail: '5pc band', amount: 4000 }],
    currency: 'EUR',
    subtotal: 4000,
    discount: 0,
    net: 4000,
    vatLabel: 'VAT 0%',
    vat: 0,
    total: 4000,
    totalLabel: '€4,000',
    deposit: { percent: 12.5, amount: 500 },
    pay: { bank: [{ label: 'IBAN', value: 'IT60X0542811101000000123456' }], stripeUrl: null, reference: 'Q-2026-0042 · Deposit' },
  },
  ...over,
});

let answers: Record<string, (body: Record<string, unknown>) => QuoteLinkView | null>;
let calls: { fn: string; body: Record<string, unknown> }[];

async function openPage() {
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${TOKEN}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(0);
}
const app = () => document.getElementById('app') as HTMLElement;
const button = (text: string) => [...app().querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

let closePage: () => void;
beforeEach(() => {
  closePage = pageListeners();
  vi.useFakeTimers();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  calls = [];
  answers = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: { body: string }) => {
      const fn = String(url).split('/rpc/')[1];
      const body = JSON.parse(init.body) as Record<string, unknown>;
      calls.push({ fn, body });
      const out = answers[fn]?.(body) ?? null;
      return { ok: true, status: 200, json: async () => out } as Response;
    }),
  );
});

afterEach(() => {
  closePage();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});


const conditions = [
  { label: 'Cancellation', value: 'Strict: 50% refund up to 60 days before the event, no refund after that.' },
  { label: 'How to pay', value: 'Bank transfer or PayPal' },
  { label: 'Hotel', value: '2 rooms, 1 night, paid by the client: €300' },
];

describe('#127: the booking conditions chosen are on the client page', () => {
  it('cancellation, how to pay and hotel, under "Booking conditions"', async () => {
    const current = base({ quote: { ...base().quote, conditions } });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    const box = app().querySelector('[data-testid="quote-conditions"]') as HTMLElement;
    expect(box).not.toBeNull();
    const rows = [...box.querySelectorAll('dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(rows).toEqual(conditions.map((c) => [c.label, c.value]));
    expect(app().textContent).toContain(S.conditions);
  });

  it('an older quote without them shows nothing more', async () => {
    const current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().querySelector('[data-testid="quote-conditions"]')).toBeNull();
  });
});

describe('#143: an answer recorded while the page is open', () => {
  it('the admin marks it accepted: the open page shows it at the next check (same version)', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(button(S.accept)).toBeTruthy();
    current = base({ status: 'accepted', accepted_at: '2026-12-20T15:00:00Z', accepted_name: 'Emma Carter' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(app().textContent).toContain(S.acceptedTitle);
    expect(button(S.accept)).toBeUndefined();
  });

  it('the admin marks it declined: the page says so, and Accept stays', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    current = base({ status: 'declined', declined_at: '2026-12-20T15:00:00Z' });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(app().textContent).toContain(S.declinedTitle);
    expect(button(S.accept)).toBeTruthy();
  });

  it('back on the tab: checked at once', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    current = base({ status: 'accepted', accepted_at: '2026-12-20T15:00:00Z', accepted_name: 'Emma Carter' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(app().textContent).toContain(S.acceptedTitle);
  });
});

describe('#154/#307: a way to pay only when the band has payment details', () => {
  const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const noPay = { ...base().quote, pay: undefined, payOnPage: false };
  const laterPay = { bank: null, stripeUrl: null, reference: '', later: true };

  it('before accepting: "The Night Shift will send you the payment details", not "this page shows how to pay"', async () => {
    const current = base({ quote: noPay });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().textContent).toContain(fill(S.acceptDepositNoPay, { band: 'The Night Shift', amount: '€500' }));
    expect(app().textContent).not.toContain(fill(S.acceptDeposit, { band: 'The Night Shift', amount: '€500' }));
  });

  it('with payment details: the page promises them', async () => {
    const current = base({ quote: { ...base().quote, pay: undefined, payOnPage: true } });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().textContent).toContain(fill(S.acceptDeposit, { band: 'The Night Shift', amount: '€500' }));
  });

  it('accepted and no payment details: what comes next, no empty promise', async () => {
    // As bw_quote_link_view sends it once accepted on a gig still on: `pay` says "later".
    const current = base({ status: 'accepted', accepted_at: '2026-12-20T15:00:00Z', accepted_name: 'Emma Carter', quote: { ...noPay, pay: laterPay } });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    const next = app().querySelector('[data-testid="deposit-next"]') as HTMLElement;
    expect(next).not.toBeNull();
    expect(next.textContent).toContain(fill(S.payDetailsLater, { band: 'The Night Shift', amount: '€500' }));
  });

  // Review M2: summaries published before this release have no payOnPage.
  const older = { ...base().quote, pay: undefined };
  it('an older summary (no payOnPage): the words it always had before accepting', async () => {
    const current = base({ quote: older });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().textContent).toContain(fill(S.acceptDeposit, { band: 'The Night Shift', amount: '€500' }));
    expect(app().textContent).not.toContain(fill(S.acceptDepositNoPay, { band: 'The Night Shift', amount: '€500' }));
  });

  it('an older summary accepted with no way to pay: no "What\'s next" card', async () => {
    const current = base({ status: 'accepted', accepted_at: '2026-12-20T15:00:00Z', accepted_name: 'Emma Carter', quote: older });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().querySelector('[data-testid="deposit-next"]')).toBeNull();
  });

  it('accepted, no payment details, the gig cancelled (the server sends no pay): no "What\'s next" card', async () => {
    const current = base({ status: 'accepted', accepted_at: '2026-12-20T15:00:00Z', accepted_name: 'Emma Carter', quote: noPay });
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    expect(app().querySelector('[data-testid="deposit-next"]')).toBeNull();
    expect(app().textContent).not.toContain(S.nextTitle);
  });
});

// 2.0 review, 12-25: "This quote expired on …" and right under it "accept it, decline it or ask a question".
describe('an expired or cancelled quote does not invite to accept', () => {
  const intro = /accept it, decline it/;
  it.each([['still open', {}, true], ['past its date', { expired: true }, false], ['its date cancelled', { unavailable: true }, false]] as const)('%s', async (_n, over, invited) => {
    const view = () => base(over as Partial<QuoteLinkView>);
    answers.bw_quote_link_seen = view;
    answers.bw_quote_link_view = view;
    await openPage();
    expect(app().textContent).toContain('Rooftop wedding');
    expect(intro.test(app().textContent ?? '')).toBe(invited);
    expect(!!button('Accept')).toBe(invited);
  });
});
