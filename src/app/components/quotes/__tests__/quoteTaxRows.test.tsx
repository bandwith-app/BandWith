/**
 * 12-14 store capture: a New York band's quote read "VAT 0%" in the app (the
 * quote's page and the event's line items), while its PDF and client page
 * said "Sales tax (exempt)". The app's rows now ask quoteTax.ts like the
 * documents do: a US band never reads "VAT", and elsewhere a quote with no
 * tax has no tax row.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const band = { id: 'b1', name: 'Velvet Static' };
// The band's pricing as BandContext's load left it (admins only): its country.
const setCountry = (country: string | null) =>
  localStorage.setItem('bandwith_pricing_settings_b1', JSON.stringify(country ? { country } : {}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
// The band's pricing as the server answers it (no country: the defaults, or a member).
const pricingAnswer = vi.hoisted(() => ({ country: null as string | null }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...(real.DEFAULT_BAND_PRICING as object), ...(pricingAnswer.country ? { country: pricingAnswer.country } : {}) })),
  };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band, bands: [band] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/quotes/QuoteClientLink', () => ({ QuoteClientLink: () => null }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteLineItems } from '@/app/components/event/QuoteSections';
import { QuoteDetailModal } from '../QuoteDetailModal';
import { forgetAskedBandCountries } from '../useQuoteTaxLabel';
import { shareTotalLine } from '../QuoteShareModal.parts';
import { translate } from '@/lib/i18n';

const quote = (over: Record<string, unknown> = {}): any => ({
  id: 'q1',
  bandId: 'b1',
  quoteNumber: 'Q-2026-014',
  status: 'SENT',
  eventTitle: 'Hudson Valley Wedding',
  eventType: 'wedding',
  eventDate: '2026-12-19',
  currency: 'USD',
  subtotal: 3200,
  lineItems: [{ id: 'li1', description: 'Band fee', quantity: 1, unitPrice: 3200 }],
  discount: 0,
  vatRate: 0,
  vatExempt: false,
  reverseCharge: false,
  depositPercent: 0,
  ...over,
});

beforeEach(() => setCountry('US'));
afterEach(() => {
  cleanup();
  localStorage.clear();
  pricingAnswer.country = null;
  forgetAskedBandCountries();
});

describe('quote tax rows in the app', () => {
  it("the event's line items: a US band reads Sales tax, never VAT 0%", () => {
    render(<QuoteLineItems quote={quote({ vatExempt: true })} fallbackTotal={0} />);
    expect(document.body.textContent).not.toMatch(/VAT/);
    expect(screen.getByText('Sales tax (exempt)')).toBeTruthy();
    cleanup();
    // At 0% with nothing said: no line that promises no tax is due.
    render(<QuoteLineItems quote={quote()} fallbackTotal={0} />);
    expect(document.body.textContent).not.toMatch(/VAT|Sales tax/);
  });

  it("the event's line items: a dollar quote of a band with no country set is a US one", () => {
    setCountry(null);
    render(<QuoteLineItems quote={quote({ vatRate: 8.875 })} fallbackTotal={0} />);
    expect(document.body.textContent).not.toMatch(/VAT/);
    expect(screen.getByText('Sales tax 8.875%')).toBeTruthy();
  });

  it("the event's line items: a euro quote with no tax has no tax row, with VAT it keeps it", () => {
    setCountry('IT');
    render(<QuoteLineItems quote={quote({ currency: 'EUR' })} fallbackTotal={0} />);
    expect(document.body.textContent).not.toMatch(/VAT|tax/i);
    cleanup();
    render(<QuoteLineItems quote={quote({ currency: 'EUR', vatRate: 22 })} fallbackTotal={0} />);
    expect(screen.getByText('VAT 22%')).toBeTruthy();
  });

  it("the event's line items: a euro quote of a band whose country isn't known yet reads Tax, no VAT guessed", () => {
    setCountry(null);
    render(<QuoteLineItems quote={quote({ currency: 'EUR', vatRate: 22 })} fallbackTotal={0} />);
    expect(document.body.textContent).not.toMatch(/VAT|Sales tax/);
    expect(screen.getByText('Tax 22%')).toBeTruthy();
    cleanup();
    render(<QuoteLineItems quote={quote({ currency: 'EUR', vatExempt: true })} fallbackTotal={0} />);
    expect(screen.getByText('Tax exempt')).toBeTruthy();
  });

  it("the quote's page: a euro quote of a band whose country isn't known yet reads Tax, no VAT guessed", () => {
    setCountry(null);
    render(<QuoteDetailModal quote={quote({ currency: 'EUR', vatRate: 22 })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(document.body.textContent).not.toMatch(/VAT|Sales tax/);
    expect(screen.getByText('Tax 22%')).toBeTruthy();
  });

  it("the quote's page: the band's country, once its pricing answers, gives the word (no cache)", async () => {
    setCountry(null);
    pricingAnswer.country = 'IT';
    render(<QuoteDetailModal quote={quote({ currency: 'EUR', vatRate: 22 })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(screen.getByText('Tax 22%')).toBeTruthy();
    expect(await screen.findByText('VAT 22%')).toBeTruthy();
  });

  it("the band's pricing is asked for once per band, not on every screen that shows a quote", async () => {
    setCountry(null);
    const { getBandPricing } = await import('@/lib/services/pricing');
    const calls = vi.mocked(getBandPricing).mock.calls.length;
    render(<QuoteLineItems quote={quote({ bandId: 'b-once', currency: 'EUR', vatRate: 22 })} fallbackTotal={0} />);
    render(<QuoteLineItems quote={quote({ bandId: 'b-once', currency: 'EUR', vatRate: 22 })} fallbackTotal={0} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(vi.mocked(getBandPricing).mock.calls.length - calls).toBe(1);
  });

  it("the event's line items: a band in Italy billing in dollars reads VAT once its pricing answers", async () => {
    setCountry(null);
    pricingAnswer.country = 'IT';
    render(<QuoteLineItems quote={quote({ vatRate: 22 })} fallbackTotal={0} />);
    expect(await screen.findByText('VAT 22%')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Sales tax/);
  });

  it("the quote's page: a band in Italy reads VAT once its country is known", () => {
    setCountry('IT');
    render(<QuoteDetailModal quote={quote({ currency: 'EUR', vatRate: 22 })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(screen.getByText('VAT 22%')).toBeTruthy();
  });

  it("the quote's page: a US band reads Sales tax, never VAT 0%", () => {
    render(<QuoteDetailModal quote={quote({ vatExempt: true })} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(document.body.textContent).not.toMatch(/VAT/);
    expect(screen.getByText('Sales tax (exempt)')).toBeTruthy();
    cleanup();
    render(<QuoteDetailModal quote={quote()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    expect(document.body.textContent).not.toMatch(/VAT|Sales tax/);
  });

  it('the message to the client: no VAT for a US band, no "incl. 0% VAT" anywhere', () => {
    const tr = (s: string, vars?: Record<string, string | number>) => translate('en', s, vars);
    expect(shareTotalLine(tr, quote(), { country: 'US' }, '$3,200')).toBe('• Total Proposal: $3,200');
    expect(shareTotalLine(tr, quote({ vatRate: 8.875 }), { country: 'US' }, '$3,483')).toBe('• Total Proposal: $3,483 (incl. 8.875% sales tax)');
    expect(shareTotalLine(tr, quote({ currency: 'EUR' }), { country: 'IT' }, '€3.200')).toBe('• Total Proposal: €3.200');
    expect(shareTotalLine(tr, quote({ currency: 'EUR', vatRate: 22 }), { country: 'IT' }, '€3.904')).toBe('• Total Proposal: €3.904 (incl. 22% VAT)');
    expect(shareTotalLine(tr, quote({ currency: 'EUR', vatExempt: true }), { country: 'IT' }, '€3.200')).toBe('• Total Proposal: €3.200 (VAT Exempt)');
    // A reverse charge is a statement the client must see, in the message as on the PDF.
    expect(shareTotalLine(tr, quote({ currency: 'EUR', reverseCharge: true, vatRate: 22 }), { country: 'IT' }, '€3.200')).toBe('• Total Proposal: €3.200 (VAT reverse charge)');    // Codex r8 #10: the rate as kept (3 decimals), as on the PDF and the client's page.
    expect(shareTotalLine(tr, quote({ vatRate: 8.3125 }), { country: 'US' }, '$9,493.63')).toBe('• Total Proposal: $9,493.63 (incl. 8.313% sales tax)');
  });
});
