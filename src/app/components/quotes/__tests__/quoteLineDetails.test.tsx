/**
 * Review 12-20 L6: a custom line's description shows under its name, as on the client's page,
 * in the event's line items and the Duo quote desk too; and in the quote's page the line's name
 * has the colour of the other rows.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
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
import { quoteDeskLinesFromQuote } from '@/app/components/duo/modes/QuoteDeskMode';

const CEREMONY = {
  id: 'srv-ceremony', name: 'Ceremony Live Music', description: 'Entrance, ceremony highlights & exit (30-45 mins)', amount: 900, price: 900, quantity: 1,
};
const quote = (customItems: unknown[]): any => ({
  id: 'q1', bandId: 'b1', quoteNumber: 'Q-2026-014', status: 'SENT', eventTitle: 'Hudson Valley Wedding', eventType: 'wedding',
  eventDate: '2026-12-19', currency: 'USD', subtotal: 900, discount: 0, vatRate: 0, depositPercent: 0, customItems,
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('review L6: a custom line’s description under its name', () => {
  it('the event’s line items show the name, and the description under it', () => {
    render(<QuoteLineItems quote={quote([CEREMONY])} fallbackTotal={0} />);
    expect(screen.getByText('Ceremony Live Music')).toBeTruthy();
    expect(screen.getByText('Entrance, ceremony highlights & exit (30-45 mins)')).toBeTruthy();
  });

  it('a line with no description of its own shows its name alone', () => {
    render(<QuoteLineItems quote={quote([{ id: 'x', name: 'Confetti cannon', amount: 300, quantity: 1 }])} fallbackTotal={0} />);
    expect(screen.getByText('Confetti cannon')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Confetti cannon.*Confetti cannon/);
  });

  it('the Duo quote desk lines carry the description apart from the name', () => {
    expect(quoteDeskLinesFromQuote({ customItems: [CEREMONY] } as any)).toEqual([
      { id: 'c-srv-ceremony', description: 'Ceremony Live Music', detail: CEREMONY.description, quantity: 1, unitPrice: 900 },
    ]);
  });

  it('the quote’s page: the name of a line with a description is in the colour of the other rows', () => {
    render(<QuoteDetailModal quote={quote([CEREMONY])} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Prices/ }));
    const name = screen.getByText('CEREMONY LIVE MUSIC');
    const subtotal = screen.getByText('Subtotal');
    expect(name.className).toContain('text-muted-foreground');
    expect(subtotal.className).toContain('text-muted-foreground');
    expect(screen.getByText('Entrance, ceremony highlights & exit (30-45 mins)')).toBeTruthy();
  });
});
