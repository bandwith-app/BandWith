/**
 * 12-20 case 8: Quotes → a quote → the phone's Back (or Escape) closed the
 * whole Quotes page and showed Home. One step at a time: Back closes the
 * quote (back to the list), and the next Back closes Quotes.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, act, cleanup, screen, fireEvent } from '@testing-library/react';

const band = { id: 'b1', name: 'Velvet Static' };
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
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

import { QuoteDetailModal } from '../QuoteDetailModal';
import { backDepth, handleBackFromStack } from '@/lib/backStack';

const quote: any = {
  id: 'q1',
  bandId: 'b1',
  quoteNumber: 'Q-2026-014',
  status: 'SENT',
  eventTitle: 'Year-End Gala',
  eventType: 'corporate',
  eventDate: '2026-12-19',
  currency: 'USD',
  subtotal: 4700,
  lineItems: [{ id: 'li1', description: 'Band fee', quantity: 1, unitPrice: 4700 }],
  discount: 0,
  vatRate: 0,
  depositPercent: 0,
};

afterEach(cleanup);

describe('Back from a quote (case 8)', () => {
  it('the system Back closes the quote, not the page beneath', () => {
    // The Quotes page's floor: what was registered before the quote opened.
    const floor = backDepth();
    const onClose = vi.fn();
    render(<QuoteDetailModal quote={quote} onClose={onClose} />);
    expect(handleBackFromStack(floor)).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closed, it no longer takes Back', () => {
    const floor = backDepth();
    const { unmount } = render(<QuoteDetailModal quote={quote} onClose={vi.fn()} />);
    unmount();
    expect(handleBackFromStack(floor)).toBe(false);
  });

  it('with the More menu open, Back closes the menu and the quote stays', () => {
    const floor = backDepth();
    const onClose = vi.fn();
    render(<QuoteDetailModal quote={quote} onClose={onClose} onEdit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('true');
    act(() => { expect(handleBackFromStack(floor)).toBe(true); });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    act(() => { handleBackFromStack(floor); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
