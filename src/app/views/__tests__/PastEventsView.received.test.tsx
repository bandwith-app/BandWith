/**
 * Case 186 (feedback 12-20): "Earned" in Past events counted every past gig of
 * the year, paid or not. Now the year is two figures: "Received" (what the
 * client paid: the whole fee once the gig is paid, else the deposit received,
 * the rule of the money overview) and "Still to collect". A member's figures
 * are their own payouts (paid to them or not). A gig saved in another
 * currency is never added in: it is listed apart (180).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const reads = vi.hoisted(() => ({ links: [] as { quote_id: string; deposit_received_amount: number | null }[], receipts: [] as { event_id: string; user_id: string }[] }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: reads.links, error: null }) }) }) },
}));
vi.mock('@/lib/services/payouts', () => ({
  getPayoutReceipts: async (ids: string[]) => ({ data: reads.receipts.filter((r) => ids.includes(r.event_id)), error: null, supported: true }),
}));

import { PastEventsView } from '../PastEventsView';
import { setActiveCurrency } from '@/lib/currency';
import type { EventData } from '@/app/components/dashboard/EventCard';

const ev = (over: Partial<EventData>): EventData =>
  ({ id: 1, band_id: 'b1', title: 'Gig', status: 'COMPLETED', date: '2026-11-10', time: '20:00', location: 'Hoboken', price: '0', members: [], color: '', ...over }) as EventData;
const events: EventData[] = [
  ev({ id: 1, eventId: 'fest', title: 'Summer Fest Opening', date: '2026-11-10', price: '1500', paymentStatus: 'paid' }),
  ev({ id: 2, eventId: 'montauk', title: 'Private party — Montauk', date: '2026-10-28', price: '2200', paymentStatus: 'partial', depositPaid: true, depositAmount: 700 }),
  ev({ id: 3, eventId: 'lyon', title: 'Festival Lyon', date: '2026-10-17', price: '2100', currency: 'EUR', paymentStatus: 'pending' }),
  ev({ id: 4, eventId: 'old', title: 'Last year club night', date: '2025-10-10', price: '800', paymentStatus: 'pending' }),
  ev({ id: 5, eventId: 'reh', title: 'Weekly rehearsal', status: 'REHEARSAL', date: '2026-11-09', price: '0' }),
];

beforeEach(() => {
  reads.links = [];
  reads.receipts = [{ event_id: 'fest', user_id: 'me', received_at: '2026-11-12T10:00:00Z' } as never];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 10, 0));
  setActiveCurrency('USD', 'b1', true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const img = (name: RegExp) => screen.getByRole('img', { name });

describe('186: Past events counts only the money received', () => {
  it('admin: Received is what clients paid this year; the rest is still to collect', () => {
    render(<PastEventsView onClose={() => {}} allEvents={events} onEventClick={() => {}} isAdmin bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);
    // 1500 paid + the 700 deposit of Montauk.
    expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $2.2K');
    // Montauk's 1500 left and (review L8) last year's unpaid $800; never the euros.
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $2.3K');
    expect(screen.queryByRole('img', { name: /^Earned/ })).toBeNull();
    expect(screen.getByTestId('past-other-currencies').textContent).toContain('€2,100');
  });

  it('member: their own payouts, paid to them or not', () => {
    render(
      <PastEventsView
        onClose={() => {}}
        allEvents={events}
        onEventClick={() => {}}
        isAdmin={false}
        isAdminOfBand={() => false}
        userFeeMap={{ fest: 300, montauk: 300 }}
        userPaidMap={{ fest: true, montauk: false }}
      />,
    );
    expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $300');
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $300');
  });
});

describe('block 7 review: Past events counts as the overview and My money do', () => {
  it('L8: on January 1, December’s unpaid gig is still to collect', () => {
    vi.setSystemTime(new Date(2027, 0, 1, 10, 0));
    render(<PastEventsView onClose={() => {}} allEvents={events} onEventClick={() => {}} isAdmin bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);
    expect(img(/^Received in 2027: /).getAttribute('aria-label')).toBe('Received in 2027: $0');
    // Montauk's 1500 and the 2025 club night's 800: nothing vanished at midnight.
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $2.3K');
  });

  it('L2: the deposit recorded as received counts, not the deposit asked', async () => {
    reads.links = [{ quote_id: 'q-montauk', deposit_received_amount: 500 }];
    const withQuote = events.map((e) => (e.eventId === 'montauk' ? { ...e, quoteId: 'q-montauk' } : e));
    render(<PastEventsView onClose={() => {}} allEvents={withQuote} onEventClick={() => {}} isAdmin bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);
    // 1500 paid + the 500 recorded (700 was asked).
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $2K'));
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $2.5K');
  });

  it('L2: a payout sent but not confirmed is not received yet (My money: NOT CONFIRMED)', async () => {
    reads.receipts = [];
    render(
      <PastEventsView
        onClose={() => {}}
        allEvents={events}
        onEventClick={() => {}}
        isAdmin={false}
        isAdminOfBand={() => false}
        userFeeMap={{ fest: 300, montauk: 300 }}
        userPaidMap={{ fest: true, montauk: false }}
      />,
    );
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $0'));
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $600');
  });

  it('L1: another band’s gig with no currency saved reads in that band’s currency', () => {
    const night = ev({ id: 9, eventId: 'paris', band_id: 'b2', title: 'Night in Paris', date: '2026-11-02', price: '900', paymentStatus: 'paid' });
    render(
      <PastEventsView
        onClose={() => {}}
        allEvents={[night]}
        onEventClick={() => {}}
        isAdmin
        bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }, { id: 'b2', name: 'Les Nuits', currency: 'EUR' }]}
      />,
    );
    const row = screen.getByText('Night in Paris').closest('button')!;
    expect(row.textContent).toContain('€900');
    expect(row.textContent).not.toContain('$900');
  });
});
