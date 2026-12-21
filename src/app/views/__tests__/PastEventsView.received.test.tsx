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
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));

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
    // Montauk's 1500 left; never the euros, never last year.
    expect(img(/^Still to collect in 2026: /).getAttribute('aria-label')).toBe('Still to collect in 2026: $1.5K');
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
    expect(img(/^Still to collect in 2026: /).getAttribute('aria-label')).toBe('Still to collect in 2026: $300');
  });
});
