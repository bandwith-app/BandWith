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

const reads = vi.hoisted(() => ({ links: [] as { quote_id: string; deposit_received_amount: number | null }[], receipts: [] as { event_id: string; user_id: string }[], overview: null as unknown, asked: [] as unknown[][] }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: reads.links, error: null }) }) }) },
}));
// What came in, by the day (Analytics' read). null: it failed, and the gigs' own dates stand in.
vi.mock('@/lib/services/moneyOverview', () => ({
  getMoneyOverviewRows: async (...args: unknown[]) => {
    reads.asked.push(args);
    return { data: reads.overview, missing: false, error: reads.overview ? null : new Error('down') };
  },
}));
vi.mock('@/lib/services/payouts', () => ({
  getPayoutReceipts: async (ids: string[]) => ({ data: reads.receipts.filter((r) => ids.includes(r.event_id)), error: null, supported: true }),
}));

import { PastEventsView } from '../PastEventsView';
import { parseOverviewRows } from '@/lib/moneyOverview';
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
  reads.overview = null;
  reads.asked = [];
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

describe('Received is the money that came in this year, as Analytics counts it', () => {
  const paidIn = (over: Record<string, unknown>) => ({ title: 'Gig', event_date: '2026-11-10', status: 'completed', event_type: 'gig', currency: 'USD', fee: 1500, payment_status: 'pending', ...over });
  const kept = ev({ id: 7, eventId: 'kept', title: 'Hoboken wedding', status: 'DRAFT', cancelled: true, date: '2026-11-07', price: '3000', paymentStatus: 'partial', depositPaid: true, depositAmount: 900 });
  const show = (allEvents: EventData[]) =>
    render(<PastEventsView onClose={() => {}} allEvents={allEvents} onEventClick={() => {}} isAdmin bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);

  it('counts the deposit kept from a cancelled gig and the one of a gig still to play, on the day each came in', async () => {
    reads.overview = parseOverviewRows({
      gigs: [
        paidIn({ id: 'fest', payment_status: 'paid', paid_on: '2026-11-11' }),
        paidIn({ id: 'kept', status: 'cancelled', fee: 3000, deposit_paid: true, deposit_amount: 900, deposit_paid_on: '2026-09-01' }),
        paidIn({ id: 'upcoming', status: 'confirmed', event_date: '2027-02-06', deposit_paid: true, deposit_amount: 600, deposit_paid_on: '2026-11-02' }),
        // Last year's deposit of a gig played this year.
        paidIn({ id: 'montauk', fee: 2200, deposit_paid: true, deposit_amount: 700, deposit_paid_on: '2025-12-30' }),
      ],
    });
    show([...events, kept]);
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $3K'));
    // Montauk's 1500 and last year's 800, nothing of the cancelled gig.
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $2.3K');
    expect(reads.asked).toEqual([['b1', '2026-01-01', '2026-12-31']]);
  });

  it('a failed read still counts the deposit kept, by the gig’s year', async () => {
    show([...events, kept]);
    await waitFor(() => expect(reads.asked).toHaveLength(1));
    expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $3.1K');
    expect(img(/^Still to collect: /).getAttribute('aria-label')).toBe('Still to collect: $2.3K');
  });

  const two = [{ id: 'b1', name: 'Velvet Static', currency: 'USD' }, { id: 'b2', name: 'Harbor Lights', currency: 'USD' }];
  it('with the calendar on one band, only that band’s money (review 2)', async () => {
    reads.overview = parseOverviewRows({ gigs: [paidIn({ id: 'fest', payment_status: 'paid', paid_on: '2026-11-11' })] });
    const view = (bandFilter: string, allEvents: EventData[]) => <PastEventsView onClose={() => {}} allEvents={allEvents} onEventClick={() => {}} isAdmin bands={two} bandFilter={bandFilter} />;
    const { rerender } = render(view('all', events));
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $3K'));
    rerender(view('b1', events));
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $1.5K'));
    rerender(view('personal', []));
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $0'));
  });

  it('a payment recorded from the list, still open under the gig, is in it at once (review 2)', async () => {
    reads.overview = parseOverviewRows({ gigs: [] });
    const view = (allEvents: EventData[]) => <PastEventsView onClose={() => {}} allEvents={allEvents} onEventClick={() => {}} isAdmin bands={[two[0]]} />;
    const { rerender } = render(view(events));
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $0'));
    reads.overview = parseOverviewRows({ gigs: [paidIn({ id: 'montauk', fee: 2200, payment_status: 'paid', paid_on: '2026-11-16' })] });
    rerender(view(events.map((e) => (e.eventId === 'montauk' ? { ...e, paymentStatus: 'paid' } : e)) as EventData[]));
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $2.2K'));
    // The same payments again (a reload of the list): not read again.
    const asked = reads.asked.length;
    rerender(view(events.map((e) => (e.eventId === 'montauk' ? { ...e, paymentStatus: 'paid' } : { ...e })) as EventData[]));
    await new Promise((r) => setTimeout(r, 20));
    expect(reads.asked).toHaveLength(asked);
  });

  it('a member never asks for the band’s payments', () => {
    render(<PastEventsView onClose={() => {}} allEvents={events} onEventClick={() => {}} isAdmin={false} isAdminOfBand={() => false} bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);
    expect(reads.asked).toEqual([]);
  });
});

// 2.0 review, 12-25: "Riverside Bandshell · $…": the amount was cut with a long venue.
describe('the amount is always whole', () => {
  it('a long venue gives way; the fee has its own place', () => {
    render(<PastEventsView onClose={() => {}} allEvents={[ev({ id: 9, eventId: 'long', title: 'Summer Fest', price: '1500', location: 'The Riverside Park Bandshell and Gardens, Hoboken' })]} onEventClick={() => {}} isAdmin bands={[{ id: 'b1', name: 'Velvet Static', currency: 'USD' }]} />);
    const fee = screen.getByText(/^· \$1[.,]5/);
    expect(fee.className).toContain('shrink-0');
    expect(fee.className).not.toContain('truncate');
    expect(screen.getByText('The Riverside Park Bandshell and Gardens').className).toContain('truncate');
  });
});
