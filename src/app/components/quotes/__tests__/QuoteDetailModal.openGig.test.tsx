/**
 * Review 4 M2: the quote page passes the id the deposit step (or the balance sheet) opened
 * through to onOpenGig(quote, eventId). The sheets are stand-ins here.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act } from '@testing-library/react';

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
    return <>{p.children as React.ReactNode}</>;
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
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => <p>who is free</p> }));
vi.setConfig({ testTimeout: 60_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';
import { setTravelCheck } from '@/lib/quoteTravelCheck';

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

// Money walk, Dec 25: with the gig confirmed the page still said "keep the date free until you confirm".
describe('QuoteDetailModal: who can keep the date free', () => {
  const held = { ...accepted, convertedToEventId: '00000000-0000-4000-8000-000000000999' };
  it('is asked while the date is on hold, no longer once the gig is confirmed', () => {
    render(<QuoteDetailModal quote={held} onClose={() => {}} />);
    act(() => (seen.link!.onGigStatus as (s: string) => void)('tentative'));
    expect(screen.queryByText('who is free')).toBeTruthy();
    act(() => (seen.link!.onGigStatus as (s: string) => void)('confirmed'));
    expect(screen.queryByText('who is free')).toBeNull();
    cleanup();
    render(<QuoteDetailModal quote={{ ...held, status: 'SENT' }} onClose={() => {}} />);
    expect(screen.queryByText('who is free')).toBeTruthy();
  });
});

// First full browser run of 2.0, Dec 25: More opened nothing when the tap came while the quote was still
// loading. React then runs the state updater after the tap is over, when the event no longer says which button.
describe('QuoteDetailModal: More', () => {
  it('opens its menu also when the tap comes together with something just loaded', () => {
    render(<QuoteDetailModal quote={accepted} onClose={() => {}} />);
    act(() => {
      (seen.link!.onGigStatus as (s: string) => void)('confirmed');
      screen.getByRole('button', { name: 'Options' }).click();
    });
    expect(screen.getByRole('dialog', { name: 'Options' })).toBeTruthy();
  });
});

// Dec 25: the place changed and the travel fee was not checked: said again before the quote is sent from here.
describe('QuoteDetailModal: travel fee to check', () => {
  it('says it on a quote still to send, with Edit quote beside it; not on one accepted', () => {
    setTravelCheck(accepted.id, true);
    const onEdit = vi.fn();
    const { rerender } = render(<QuoteDetailModal quote={{ ...accepted, status: 'DRAFT' }} onClose={() => {}} onEdit={onEdit} />);
    expect(screen.getByTestId('quote-travel-changed').textContent).toBe('Travel fee: check it, the place changed');
    fireEvent.click(screen.getByRole('button', { name: 'Edit quote' }));
    expect(onEdit).toHaveBeenCalled();
    rerender(<QuoteDetailModal quote={accepted} onClose={() => {}} onEdit={onEdit} />);
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
    setTravelCheck(accepted.id, false);
  });
});
