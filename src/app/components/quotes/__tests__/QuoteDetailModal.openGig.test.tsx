/**
 * Review 4 M2: the quote page passes the id the deposit step (or the balance sheet) opened
 * through to onOpenGig(quote, eventId). The sheets are stand-ins here.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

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
vi.mock('@/app/components/quotes/DepositReceivedSheet', () => ({
  DepositReceivedSheet: (p: { onOpenGig?: (id: string) => void }) => (
    <button type="button" onClick={() => p.onOpenGig?.('evt-deposit')}>deposit step: open gig</button>
  ),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: (p: { onOpenGig?: (id: string) => void }) => (
    <button type="button" onClick={() => p.onOpenGig?.('evt-balance')}>balance step: open gig</button>
  ),
}));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));
vi.setConfig({ testTimeout: 60_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';

const accepted = {
  id: '00000000-0000-4000-8000-000000000156', bandId: 'b1', quoteNumber: 'Q-2026-0009', status: 'ACCEPTED',
  eventTitle: 'Birthday party', eventDate: '2027-01-09', currency: 'USD', total: 1800, subtotal: 1800,
  clientName: 'Olivia Reed', musicians: [], convertedToEventId: 'evt-quote',
} as any;

afterEach(cleanup);

describe('QuoteDetailModal: Open gig passes its id (review 4 M2)', () => {
  it('the client link\'s Open gig opens the quote\'s gig (no id of its own)', () => {
    const onOpenGig = vi.fn();
    render(<QuoteDetailModal quote={accepted} onClose={() => {}} onOpenGig={onOpenGig} />);
    (seen.link!.onOpenGig as (id?: string) => void)();
    expect(onOpenGig).toHaveBeenCalledWith(accepted);
  });

  it('the deposit step passes the id it has', () => {
    const onOpenGig = vi.fn();
    render(<QuoteDetailModal quote={accepted} onClose={() => {}} onOpenGig={onOpenGig} />);
    fireEvent.click(screen.getByRole('button', { name: 'deposit step: open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith(accepted, 'evt-deposit');
  });

  it('the balance sheet\'s deposit step passes the id it has', () => {
    const onOpenGig = vi.fn();
    render(<QuoteDetailModal quote={accepted} onClose={() => {}} onOpenGig={onOpenGig} />);
    fireEvent.click(screen.getByRole('button', { name: 'balance step: open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith(accepted, 'evt-balance');
  });
});
