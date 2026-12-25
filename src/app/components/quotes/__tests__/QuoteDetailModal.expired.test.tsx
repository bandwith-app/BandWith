/**
 * Case 156 (Dec 20 feedback): a sent quote past its date read "EXPIRED" in the
 * list and "SENT" once opened, with Remind client. The quote's page shows the
 * same Expired, and the client link offers "Send with a new date" (the editor,
 * which renews the date before it goes out).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

const seen = vi.hoisted(() => ({ link: null as Record<string, unknown> | null }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/quotes/QuoteClientLink', () => ({
  QuoteClientLink: (p: Record<string, unknown>) => {
    seen.link = p;
    return null;
  },
}));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));
vi.setConfig({ testTimeout: 60_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';

const quote = {
  id: '00000000-0000-4000-8000-000000000156', bandId: 'b1', quoteNumber: 'Q-2026-0009', status: 'SENT',
  eventTitle: 'Birthday party', eventDate: '2027-01-09', currency: 'USD', total: 1800, subtotal: 1800,
  clientName: 'Olivia Reed', validUntil: '2026-11-30', musicians: [],
} as any;

afterEach(cleanup);

describe('QuoteDetailModal: one status everywhere (156)', () => {
  it('past its date: Expired at the top, never Sent; Send with a new date opens the editor', () => {
    const onEdit = vi.fn();
    render(<QuoteDetailModal quote={quote} onClose={() => {}} onEdit={onEdit} />);
    expect(screen.queryByText('Sent')).toBeNull();
    expect(screen.getAllByText('Expired').length).toBeGreaterThan(0);
    expect(typeof seen.link?.onRenew).toBe('function');
    (seen.link!.onRenew as () => void)();
    expect(onEdit).toHaveBeenCalledWith(quote);
  });

  it.each([['ACCEPTED', 'Accepted'], ['DECLINED', 'Declined']])('%s: how long it was valid is not said any more, before or after that date', (status, word) => {
    for (const validUntil of ['2026-11-30', '2099-01-01']) {
      render(<QuoteDetailModal quote={{ ...quote, status, validUntil }} onClose={() => {}} />);
      expect(screen.getAllByText(word).length).toBeGreaterThan(0);
      expect(screen.queryByText('Expired')).toBeNull();
      expect(screen.queryByText(/^Valid /)).toBeNull();
      cleanup();
    }
  });
});
