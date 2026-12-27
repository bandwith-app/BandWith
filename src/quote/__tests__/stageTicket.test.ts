import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { ClientBalance, QuoteLinkView } from '../types';
import { QUOTE_STRINGS } from '../strings';

/**
 * Quote + invoice redesign ("Stage ticket", approved 11-30): the client's
 * page shows the event and the amount on one ticket, the three steps
 * (accept → deposit → balance) with where the client is, a bar that keeps
 * the next action in reach, and the band's own logo and colour.
 */
const S = QUOTE_STRINGS.en;
const TOKEN = 'b'.repeat(64);

const base = (over: Partial<QuoteLinkView> = {}): QuoteLinkView => ({
  status: 'viewed',
  lang: 'en',
  band_name: 'Hudson Brass Co.',
  client_name: 'Ava Chen',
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
    title: 'Chen–Ramirez Wedding',
    date: '2027-06-12',
    venue: 'The Foundry',
    city: 'Long Island City, NY',
    guests: 150,
    items: [{ label: 'Live band', detail: '6-piece band', amount: 8900 }],
    currency: 'USD',
    subtotal: 8900,
    discount: 0,
    net: 8900,
    vatLabel: 'Sales tax (exempt)',
    vat: 0,
    total: 8900,
    totalLabel: '$8,900',
    deposit: { percent: 30, amount: 2670 },
    pay: { bank: [{ label: 'Account number', value: '000123456789' }], stripeUrl: null, reference: 'Q-2026-0042 · Deposit' },
  },
  ...over,
});
const accepted = (over: Partial<QuoteLinkView> = {}) =>
  base({ status: 'accepted', accepted_name: 'Ava Chen', accepted_at: '2026-11-30T15:00:00Z', ...over });
const balance: ClientBalance = {
  v: 1,
  currency: 'USD',
  total: 8900,
  received: [{ label: 'Deposit received', amount: 2670 }],
  amount: 6230,
  amountLabel: '$6,230',
  dueDate: '2027-06-05',
  reference: 'Q-2026-0042 · Balance',
  bank: [{ label: 'Account number', value: '000123456789' }],
  stripeUrl: 'https://buy.stripe.com/test_demo',
  cash: null,
  note: null,
};

let answer: () => QuoteLinkView | null;
async function openPage(view: QuoteLinkView, query = '') {
  answer = () => view;
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${TOKEN}${query}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(0);
}
const app = () => document.getElementById('app') as HTMLElement;
const steps = () => [...app().querySelectorAll<HTMLElement>('[data-step]')].map((el) => `${el.dataset.step}:${el.dataset.state}`);

let closePage: () => void;
beforeEach(() => {
  closePage = pageListeners();
  vi.useFakeTimers();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const fn = String(url).split('/rpc/')[1];
      const out = fn === 'bw_quote_link_pdf_keys' ? {} : answer();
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

describe('the ticket', () => {
  it('the event and the total on one ticket, with the tax line', async () => {
    await openPage(base());
    const ticket = app().querySelector('[data-testid="quote-ticket"]') as HTMLElement;
    expect(ticket.textContent).toContain('Chen–Ramirez Wedding');
    expect(ticket.textContent).toContain('The Foundry');
    expect(ticket.querySelector('[data-testid="ticket-total"]')?.textContent).toBe('$8,900');
    expect(ticket.textContent).toContain('Sales tax (exempt)');
  });

  it('no brand: the band name as the mark and the BandWith colours', async () => {
    await openPage(base());
    expect(app().querySelector('[data-testid="band-mark"]')?.textContent).toBe('Hudson Brass Co.');
    expect(app().querySelector('img')).toBeNull();
    expect(app().style.getPropertyValue('--tq-bg')).toBe('#050505');
  });

  it('the band colour and logo, when the band set them', async () => {
    await openPage(base({ quote: { ...base().quote, brand: { color: '#0E5E6F', logo: 'https://x.co/logo.png' } } }));
    const logo = app().querySelector('[data-testid="band-mark"] img') as HTMLImageElement;
    expect(logo.getAttribute('src')).toBe('https://x.co/logo.png');
    expect(logo.getAttribute('alt')).toBe('Hudson Brass Co.');
    expect(app().style.getPropertyValue('--tq-bg')).toBe('#0E5E6F');
    expect(app().style.getPropertyValue('--tq-fg')).toBe('#FFFFFF');
  });

  it('a logo link that is not https is never shown; a colour that is not one is ignored', async () => {
    await openPage(base({ quote: { ...base().quote, brand: { color: 'red;background:url(x)', logo: 'javascript:alert(1)' } } }));
    expect(app().querySelector('img')).toBeNull();
    expect(app().style.getPropertyValue('--tq-bg')).toBe('#050505');
  });
});

describe('how it goes: the three steps, and where the client is', () => {
  it('a new quote: accept now, then the deposit, then the balance', async () => {
    await openPage(base());
    expect(steps()).toEqual(['accept:now', 'deposit:next', 'balance:later']);
    expect(app().querySelector('[data-step="deposit"]')?.textContent).toContain('$2,670');
    expect(app().querySelector('[data-step="balance"]')?.textContent).toContain('$6,230');
  });

  it('no deposit asked: accept, then the payment', async () => {
    await openPage(base({ quote: { ...base().quote, deposit: null } }));
    expect(steps()).toEqual(['accept:now', 'balance:later']);
    expect(app().querySelector('[data-step="balance"]')?.textContent).toContain('$8,900');
  });

  it('accepted: the deposit is the step now', async () => {
    await openPage(accepted());
    expect(steps()).toEqual(['accept:done', 'deposit:now', 'balance:later']);
  });

  it('deposit received: the balance comes later', async () => {
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670 }));
    expect(steps()).toEqual(['accept:done', 'deposit:done', 'balance:later']);
  });

  it('the band asked for the balance: it is the step now; paid: every step done', async () => {
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670, balance }));
    expect(steps()).toEqual(['accept:done', 'deposit:done', 'balance:now']);
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670, balance, balance_paid: true }));
    expect(steps()).toEqual(['accept:done', 'deposit:done', 'balance:done']);
  });

  it('declined or expired: no step is "now"', async () => {
    await openPage(base({ status: 'declined', declined_at: '2026-11-30T15:00:00Z' }));
    expect(steps().some((s) => s.endsWith(':now'))).toBe(false);
  });
});

describe('the bar that keeps the next action in reach', () => {
  it('a quote to answer: the total and Accept, which takes the client to the name field', async () => {
    await openPage(base());
    const bar = app().querySelector('[data-testid="action-bar"]') as HTMLElement;
    expect(bar.textContent).toContain('$8,900');
    const go = bar.querySelector('button') as HTMLButtonElement;
    expect(go.textContent).toContain(S.acceptShort);
    // Never the same name as the form's button (one "Accept the quote" on the page).
    expect(go.textContent).not.toContain(S.accept);
    go.click();
    expect(document.activeElement?.id).toBe('acc-name');
  });

  it('nothing to answer (accepted, unavailable): no bar', async () => {
    await openPage(accepted());
    expect(app().querySelector('[data-testid="action-bar"]')).toBeNull();
    await openPage(base({ unavailable: true }));
    expect(app().querySelector('[data-testid="action-bar"]')).toBeNull();
  });

  it('a balance to pay: the amount, the due date and Pay now, which takes the client to how to pay', async () => {
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670, balance }));
    const bar = app().querySelector('[data-testid="action-bar"]') as HTMLElement;
    expect(bar.textContent).toContain('$6,230');
    expect(bar.textContent).toContain('June 5, 2027');
    (bar.querySelector('button') as HTMLButtonElement).click();
    expect(document.activeElement?.textContent).toBe(S.howTitle);
  });

  it('the page keeps as much room under it as the bar is tall: two rows on a narrow phone', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(123);
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670, balance }));
    tall.mockRestore();
    expect(document.body.style.getPropertyValue('--bar')).toBe('123px');
    // The due date may take two lines beside the button; "Total" never needs to.
    expect(app().querySelector('[data-testid="action-bar"] .what')?.classList.contains('long')).toBe(true);
  });

  it('the balance paid: no bar', async () => {
    await openPage(accepted({ balance, balance_paid: true }));
    expect(app().querySelector('[data-testid="action-bar"]')).toBeNull();
  });
});

describe('the invoice', () => {
  it('the balance due on its own ticket, with what was already paid', async () => {
    await openPage(accepted({ deposit_paid: true, deposit_paid_amount: 2670, balance }));
    const ticket = app().querySelector('[data-testid="invoice-ticket"]') as HTMLElement;
    expect(ticket.querySelector('h1')?.textContent).toBe(S.balanceTitle);
    expect(ticket.querySelector('[data-testid="balance-amount"]')?.textContent).toBe('$6,230');
    expect(ticket.textContent).toContain('Paid $2,670 of $8,900');
    const bar = ticket.querySelector('[role="progressbar"]') as HTMLElement;
    expect(bar.getAttribute('aria-valuenow')).toBe('30');
  });

  it('the page title names the invoice', async () => {
    await openPage(accepted({ balance }));
    expect(document.title).toContain(S.invoiceKicker);
  });
});
