import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { QuoteLinkView } from '../types';
import { QUOTE_STRINGS } from '../strings';

/**
 * The real /quote.html script (src/quote.ts) in jsdom, with the four page
 * RPCs answered here. Audit of 383f15b, public pages #9 and #11.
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

describe('quote page: consent is given on one version (#9)', () => {
  it('a new version on the next poll clears the ticked box and says the quote changed', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    answers.bw_quote_link_respond = (b) => ({ ...current, status: 'accepted', accepted_name: String(b.p_name), accepted_at: new Date().toISOString() });
    await openPage();

    (document.getElementById('acc-name') as HTMLInputElement).value = 'Emma Carter';
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;

    // The band changes the price and writes about it; the page polls.
    current = base({
      version: 2,
      updated_at: new Date().toISOString(),
      quote: { ...base().quote, total: 4800, totalLabel: '€4,800' },
      messages: [{ from: 'band', body: 'New price with the DJ set.', at: new Date().toISOString() }],
    });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(app().textContent).toContain(S.staleTitle);
    expect((document.getElementById('acc-check') as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById('acc-name') as HTMLInputElement).value).toBe('Emma Carter');

    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.some((c) => c.fn === 'bw_quote_link_respond')).toBe(false);
    expect(app().textContent).toContain(S.needCheck);

    // Ticked again on version 2: accepted on version 2.
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    const respond = calls.find((c) => c.fn === 'bw_quote_link_respond');
    expect(respond?.body.p_version).toBe(2);
  });

  it('a new version without a new message still reaches the open page', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;

    current = base({ version: 2, quote: { ...base().quote, total: 4800 } });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(app().textContent).toContain(S.staleTitle);
    expect(app().textContent).toContain('4,800');
    expect((document.getElementById('acc-check') as HTMLInputElement).checked).toBe(false);
  });

  // The quote journey, Q5 (Dec 26): refused for a change that has not left the band's phone yet.
  it('an answer refused while the new version is not here yet says so, and the page shows it when it comes', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    answers.bw_quote_link_respond = () => ({ ...current, stale: true });
    await openPage();
    (document.getElementById('acc-name') as HTMLInputElement).value = 'Emma Carter';
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);
    // True also when no new version is on its way (the gig was moved and nobody touched the quote).
    expect(app().textContent).toContain('This quote can’t be accepted right now.');
    expect(app().textContent).not.toContain('will be here soon');
    expect(app().textContent).not.toContain(S.staleTitle);

    current = base({ version: 2, quote: { ...base().quote, date: '2027-01-23' } });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(app().textContent).toContain(S.staleTitle);
    expect(app().textContent).not.toContain('can’t be accepted right now');
    expect((document.getElementById('acc-name') as HTMLInputElement).value).toBe('Emma Carter');
  });

  it('the same version on the next poll keeps what the client typed', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;

    current = base({ messages: [{ from: 'band', body: 'Any questions?', at: new Date().toISOString() }] });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(app().textContent).toContain('Any questions?');
    expect(app().textContent).not.toContain(S.staleTitle);
    expect((document.getElementById('acc-check') as HTMLInputElement).checked).toBe(true);
  });
});

describe('quote page: the deposit receipt says what was received (#11)', () => {
  const accepted = (over: Partial<QuoteLinkView>) =>
    base({ status: 'accepted', accepted_name: 'Emma Carter', accepted_at: new Date().toISOString(), ...over });

  it('€300 recorded on a €500 deposit: the receipt says €300', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 300 });
    await openPage();
    const receipt = app().querySelector('[data-testid="deposit-paid"]') as HTMLElement;
    expect(receipt.textContent).toContain('€300');
    expect(receipt.textContent).not.toContain('€500');
  });

  it('not paid yet: the payment prompt asks for the requested €500', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: false });
    await openPage();
    const pay = app().querySelector('[data-testid="deposit-pay"]') as HTMLElement;
    expect(pay.textContent).toContain('€500');
  });

  it('USD 300 recorded on a EUR quote: the receipt says $300, not €300', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 300, deposit_paid_currency: 'USD' });
    await openPage();
    const receipt = (app().querySelector('[data-testid="deposit-paid"]') as HTMLElement).textContent || '';
    expect(receipt).toContain('$300');
    expect(receipt).not.toContain('€');
  });

  it('recorded without an amount (or a server before 183): no amount, never the one asked', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: null });
    await openPage();
    const receipt = (app().querySelector('[data-testid="deposit-paid"]') as HTMLElement).textContent || '';
    expect(receipt).not.toContain('€500');
    expect(receipt).toContain(S.depositPaidBodyNoAmount.replace('{band}', 'The Night Shift'));
    expect(step('deposit')).toContain(S.stepReceived);
    expect(step('deposit')).not.toContain('€500');
  });

  const step = (key: string) => app().querySelector(`[data-step="${key}"]`)?.textContent ?? '';
  const totals = () => app().querySelector('.totals')?.textContent ?? '';

  it('€300 came in: the steps say €300 and the €3,700 left; the €500 is called what was asked', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 300, deposit_paid_currency: 'EUR' });
    await openPage();
    expect(step('deposit')).toContain('€300');
    expect(step('deposit')).not.toContain('€500');
    expect(step('balance')).toContain('€3,700');
    expect(totals()).toContain('Deposit asked 12.5%€500');
  });

  it('all of it came in: the quote reads as it was accepted', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 500, deposit_paid_currency: 'EUR' });
    await openPage();
    expect(step('deposit')).toContain('€500');
    expect(step('balance')).toContain('€3,500');
    expect(totals()).toContain('Deposit 12.5%€500');
  });

  it('the band said nothing came in: no thank you for a deposit, and all of it is left', async () => {
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 0, deposit_paid_currency: 'EUR' });
    await openPage();
    expect(app().querySelector('[data-testid="deposit-paid"]')).toBeNull();
    expect(app().textContent).not.toContain(S.depositPaidTitle);
    expect(step('deposit')).toBe('');
    expect(step('balance')).toContain('Payment €4,000');
    expect(totals()).toContain('Deposit asked 12.5%€500');
  });

  // Dec 27: €200 of something else had come in, and the page said "Deposit · Received · Paid".
  it('the balance asked with no deposit in, only another payment: no step says that the deposit came', async () => {
    const balance = { v: 1, currency: 'EUR', total: 4000, received: [{ label: 'Already paid', amount: 200 }], other: 200, amount: 3800, amountLabel: '€3,800', dueDate: null, reference: 'Q-2026-0042 · Balance', bank: null, stripeUrl: null, cash: 'Cash', note: null } as NonNullable<QuoteLinkView['balance']>;
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: false, balance, balance_at: '2026-12-21T15:00:00Z', balance_paid: false });
    await openPage();
    expect(step('deposit')).toBe('');
    expect(app().querySelector('.steps')?.textContent).not.toContain(S.stepReceived);
    expect(step('balance')).toContain('€3,800');
    // What did come in is said by its own name.
    expect(totals()).toContain('Already paid−€200');
    // F13: paid, the last payment is a line too, so the lines reach the $0.
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: false, balance, balance_at: '2026-12-21T15:00:00Z', balance_paid: true, balance_paid_at: '2026-12-22T15:00:00Z' });
    await openPage();
    expect(totals()).toContain(`€4,000Already paid−€200${S.balanceReceived}−€3,800${S.balanceRow}€0`);
    // The deposit in too: its step is done.
    answers.bw_quote_link_seen = () => accepted({ deposit_paid: true, deposit_paid_amount: 500, deposit_paid_currency: 'EUR', balance: { ...balance, received: [{ label: 'Deposit received', amount: 500 }, ...balance.received], amount: 3300 }, balance_at: '2026-12-21T15:00:00Z', balance_paid: false });
    await openPage();
    expect(step('deposit')).toContain('€500');
    expect(step('deposit')).toContain(S.stepReceived);
  });
});

describe('quote page: the 30 s refresh never takes the client’s place (round 4)', () => {
  it('a band reply arrives while the client types: focus, text and caret stay', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    const box = document.getElementById('message') as HTMLTextAreaElement;
    box.focus();
    box.value = 'Can we start at 7?';
    box.setSelectionRange(7, 12);

    current = base({ messages: [{ from: 'band', body: 'Sure, see you there.', at: new Date().toISOString() }] });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(app().textContent).toContain('Sure, see you there.');
    const now = document.getElementById('message') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(now);
    expect(now.value).toBe('Can we start at 7?');
    expect([now.selectionStart, now.selectionEnd]).toEqual([7, 12]);
  });

  it('the name field keeps focus and caret when a new version arrives', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    const name = document.getElementById('acc-name') as HTMLInputElement;
    name.focus();
    name.value = 'Emma Car';
    name.setSelectionRange(8, 8);

    current = base({ version: 2, quote: { ...base().quote, total: 4800 } });
    await vi.advanceTimersByTimeAsync(30_000);

    const now = document.getElementById('acc-name') as HTMLInputElement;
    expect(document.activeElement).toBe(now);
    expect(now.selectionStart).toBe(8);
  });

  it('the "quote updated" notice is a status (polite), not an alert', async () => {
    let current = base();
    answers.bw_quote_link_seen = () => current;
    answers.bw_quote_link_view = () => current;
    await openPage();
    current = base({ version: 2, quote: { ...base().quote, total: 4800 } });
    await vi.advanceTimersByTimeAsync(30_000);
    const card = [...app().querySelectorAll('section')].find((s) => s.textContent?.includes(S.staleTitle));
    expect(card?.getAttribute('role')).toBe('status');
  });
});

describe('quote page: no acceptance once the date is gone (187 round 10, #294 review 1b)', () => {
  it('the band cancelled or deleted the date: the page says so, no accept form, the chat stays', async () => {
    answers.bw_quote_link_seen = () => base({ unavailable: true });
    answers.bw_quote_link_view = () => base({ unavailable: true });
    await openPage();

    expect(app().textContent).toContain(S.unavailableTitle);
    expect(app().textContent).toContain(S.unavailableBody);
    expect(document.getElementById('acc-name')).toBeNull();
    expect(button(S.accept)).toBeUndefined();
    expect(button(S.send)).toBeDefined();
  });

  it('cancelled while the page was open: the refused accept (BWQ01) shows the message, not an error', async () => {
    answers.bw_quote_link_seen = () => base();
    answers.bw_quote_link_view = () => base();
    const plain = globalThis.fetch as unknown as (url: string, init: { body: string }) => Promise<Response>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { body: string }) => {
        if (String(url).endsWith('/rpc/bw_quote_link_respond')) {
          calls.push({ fn: 'bw_quote_link_respond', body: JSON.parse(init.body) });
          return { ok: false, status: 400, json: async () => ({ code: 'BWQ01', message: 'This date is no longer available' }) } as Response;
        }
        return plain(url, init);
      }),
    );
    await openPage();

    (document.getElementById('acc-name') as HTMLInputElement).value = 'Emma Carter';
    (document.getElementById('acc-check') as HTMLInputElement).checked = true;
    button(S.accept).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(calls.some((c) => c.fn === 'bw_quote_link_respond')).toBe(true);
    expect(app().textContent).toContain(S.unavailableTitle);
    expect(app().textContent).not.toContain(S.error);
    expect(app().textContent).not.toContain(S.acceptedTitle);
    expect(document.getElementById('acc-name')).toBeNull();
  });

  it('the message is in every language of the page', () => {
    for (const [lang, s] of Object.entries(QUOTE_STRINGS)) {
      expect(s.unavailableTitle, lang).toBeTruthy();
      expect(s.unavailableBody, lang).toBeTruthy();
      if (lang !== 'en') expect(s.unavailableTitle, lang).not.toBe(S.unavailableTitle);
    }
    expect(S.unavailableTitle + ' ' + S.unavailableBody).toBe('This date is no longer available. Ask the band for a new quote.');
  });
});

describe('quote page: one clock per language (U1.8)', () => {
  const timed = (lang: 'en' | 'it') => {
    const v = base({ lang });
    return { ...v, quote: { ...v.quote, start: '20:30:00', end: '00:30:00' } };
  };

  it('an English client reads the 12-hour clock', async () => {
    answers.bw_quote_link_seen = () => timed('en');
    await openPage();
    expect(app().textContent).toContain('8:30 PM–12:30 AM');
    expect(app().textContent).not.toContain('20:30');
  });

  it('an Italian client keeps the 24-hour clock', async () => {
    answers.bw_quote_link_seen = () => timed('it');
    await openPage();
    expect(app().textContent).toContain('20:30–00:30');
  });
});
