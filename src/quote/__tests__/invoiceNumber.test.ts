import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';
import type { ClientBalance, QuoteLinkView } from '../types';

/**
 * Plan F5 (decision D6, migration 211): the client's page shows the balance
 * as a numbered invoice (number, issue date, who pays) and as a receipt
 * once the band marked it paid. Italian keeps "Richiesta di saldo" and says
 * it is not a fiscal invoice. A balance sent before numbers shows as before.
 */
const TOKEN = 'b'.repeat(64);

const balance = (over: Partial<ClientBalance> = {}): ClientBalance => ({
  v: 1,
  currency: 'USD',
  total: 8900,
  received: [{ label: 'Deposit received', amount: 2670 }],
  amount: 6230,
  amountLabel: '$6,230',
  dueDate: '2027-06-05',
  reference: 'Q-2026-0042 · Balance',
  bank: [{ label: 'Account number', value: '000123456789' }],
  stripeUrl: null,
  cash: null,
  note: null,
  invoice: { year: 2026, seq: 14, issuedOn: '2026-12-01', payer: { name: 'Ava Chen', company: 'Chen Events LLC', email: 'ava@example.com' } },
  ...over,
});
const view = (b: ClientBalance, over: Partial<QuoteLinkView> = {}): QuoteLinkView => ({
  status: 'accepted',
  lang: 'en',
  band_name: 'Velvet Static',
  client_name: 'Ava Chen',
  version: 1,
  updated_at: null,
  pdf_url: null,
  accepted_name: 'Ava Chen',
  accepted_at: '2026-11-30T15:00:00Z',
  declined_at: null,
  decline_reason: null,
  expired: false,
  messages: [],
  balance: b,
  balance_at: '2026-12-01T15:00:00Z',
  balance_paid: false,
  balance_paid_at: null,
  quote: {
    v: 1,
    ref: 'Q-2026-0042',
    title: 'Chen–Ramirez Wedding',
    date: '2027-06-12',
    venue: 'The Foundry',
    city: 'Long Island City, NY',
    items: [{ label: 'Live band', detail: '6-piece band', amount: 8900 }],
    currency: 'USD',
    subtotal: 8900,
    discount: 0,
    net: 8900,
    vatLabel: 'Sales tax (exempt)',
    vat: 0,
    total: 8900,
    totalLabel: '$8,900',
  },
  ...over,
});

let answer: () => QuoteLinkView | null;
async function openPage(v: QuoteLinkView, query = '') {
  answer = () => v;
  vi.resetModules();
  document.body.innerHTML = '<main id="app"></main>';
  window.history.replaceState(null, '', `/quote.html?t=${TOKEN}${query}`);
  await import('../../quote');
  await vi.advanceTimersByTimeAsync(0);
}
const ticket = () => document.querySelector('[data-testid="invoice-ticket"]') as HTMLElement;
const doc = () => ticket().querySelector('[data-testid="invoice-doc"]') as HTMLElement | null;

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

describe('the balance as a numbered invoice', () => {
  it('shows the number of the band series, the issue date and who pays', async () => {
    await openPage(view(balance()), '&l=en');
    expect(doc()?.textContent).toContain('Invoice INV-2026-014');
    expect(doc()?.textContent).toContain('Issued on December 1, 2026');
    const payer = ticket().querySelector('[data-testid="invoice-payer"]') as HTMLElement;
    expect(payer.textContent).toContain('Bill to');
    expect(payer.textContent).toContain('Ava Chen');
    expect(payer.textContent).toContain('Chen Events LLC');
    expect(ticket().querySelector('[data-testid="invoice-not-fiscal"]')).toBeNull();
    // The amount and the due date stay where they were.
    expect(ticket().querySelector('[data-testid="balance-amount"]')?.textContent).toBe('$6,230');
    expect(ticket().textContent).toContain('Due by June 5, 2027');
  });

  it('once paid it is the receipt with the same number', async () => {
    await openPage(view(balance(), { balance_paid: true, balance_paid_at: '2026-12-18T15:00:00Z' }), '&l=en');
    expect(doc()?.textContent).toContain('Receipt RCPT-2026-014');
    expect(doc()?.textContent).not.toContain('INV-');
  });

  it('Italian: "Richiesta di saldo" with the bare number, and it says it is not a fiscal invoice', async () => {
    const b = balance({ invoice: { ...balance().invoice, notFiscal: true } });
    await openPage(view(b, { lang: 'it' }), '&l=it');
    expect(doc()?.textContent).toContain('Richiesta di saldo n. 2026-014');
    expect(doc()?.textContent).not.toContain('INV-');
    expect(ticket().querySelector('[data-testid="invoice-not-fiscal"]')?.textContent).toMatch(/non è una fattura/);
    await openPage(view(b, { lang: 'it', balance_paid: true, balance_paid_at: '2026-12-18T15:00:00Z' }), '&l=it');
    expect(doc()?.textContent).toContain('Ricevuta n. 2026-014');
  });

  it('a balance sent before numbers existed shows as before', async () => {
    await openPage(view(balance({ invoice: undefined })), '&l=en');
    expect(doc()).toBeNull();
    expect(ticket().querySelector('[data-testid="invoice-payer"]')).toBeNull();
    expect(ticket().querySelector('[data-testid="balance-amount"]')?.textContent).toBe('$6,230');
  });

  it('prints nothing it cannot trust: a malformed block is ignored', async () => {
    await openPage(view(balance({ invoice: { year: 2026, seq: -3, issuedOn: 'soon', payer: { name: '' } } as never })), '&l=en');
    expect(doc()).toBeNull();
  });

  it('without a number yet (the band preview) it still says who pays, with no number', async () => {
    await openPage(view(balance({ invoice: { issuedOn: '2026-12-01', payer: { name: 'Ava Chen' } } })), '&l=en');
    expect(doc()?.textContent).toContain('Invoice');
    expect(doc()?.textContent).not.toContain('INV-');
    expect(ticket().querySelector('[data-testid="invoice-payer"]')?.textContent).toContain('Ava Chen');
  });
});
