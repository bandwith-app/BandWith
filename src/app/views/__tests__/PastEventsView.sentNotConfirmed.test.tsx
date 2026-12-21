/**
 * Block 7 (186 follow-up): a member's "Received" total counts only the payouts
 * they confirmed (My money's rule), but the gig's row said "Paid to you" as
 * soon as the band marked it sent. The row now reads "Sent, not confirmed"
 * until the member confirms it, so the row and the total agree.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';

const reads = vi.hoisted(() => ({ receipts: [] as { event_id: string; user_id: string }[], supported: true }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }) },
}));
// Whose receipts count: the signed-in member's own.
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/payouts', () => ({
  getPayoutReceipts: async (ids: string[]) => ({ data: reads.receipts.filter((r) => ids.includes(r.event_id)), error: null, supported: reads.supported }),
}));

vi.setConfig({ testTimeout: 60_000 });

import { PastEventsView } from '../PastEventsView';
import { setActiveCurrency } from '@/lib/currency';
import type { EventData } from '@/app/components/dashboard/EventCard';

const ev = (over: Partial<EventData>): EventData =>
  ({ id: 1, band_id: 'b1', title: 'Gig', status: 'COMPLETED', date: '2026-11-10', time: '20:00', location: 'Hoboken', price: '0', members: [], color: '', ...over }) as EventData;
const events: EventData[] = [
  ev({ id: 1, eventId: 'fest', title: 'Summer Fest Opening', date: '2026-11-10', price: '1500' }),
  ev({ id: 2, eventId: 'montauk', title: 'Private party Montauk', date: '2026-10-28', price: '2200' }),
  ev({ id: 3, eventId: 'club', title: 'Club night', date: '2026-10-20', price: '800' }),
];

beforeEach(() => {
  reads.receipts = [];
  reads.supported = true;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 10, 0));
  setActiveCurrency('USD', 'b1', true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const renderMember = () =>
  render(
    <PastEventsView
      onClose={() => {}}
      allEvents={events}
      onEventClick={() => {}}
      isAdmin={false}
      isAdminOfBand={() => false}
      userFeeMap={{ fest: 300, montauk: 300, club: 200 }}
      userPaidMap={{ fest: true, montauk: true, club: false }}
    />,
  );
const row = (title: string) => screen.getByRole('button', { name: new RegExp(title) });
const img = (name: RegExp) => screen.getByRole('img', { name });

describe('a member’s row agrees with “Received”', () => {
  it('sent and confirmed: “Paid to you”; sent, not confirmed: “Sent, not confirmed”; not sent: “Not paid yet”', async () => {
    reads.receipts = [{ event_id: 'fest', user_id: 'me' }];
    renderMember();
    // Only the confirmed one is received.
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $300'));
    await waitFor(() => expect(row('Private party Montauk').textContent).toContain('Sent, not confirmed'));
    expect(row('Private party Montauk').textContent).not.toContain('Paid to you');
    expect(row('Summer Fest Opening').textContent).toContain('Paid to you');
    expect(row('Club night').textContent).toContain('Not paid yet');
  });

  // Review M1: the filters and the "Not paid yet" count follow the same rule as the rows.
  it('“Paid to you” lists only confirmed payouts; “Not paid yet” and its count include the ones sent, not confirmed', async () => {
    reads.receipts = [{ event_id: 'fest', user_id: 'me' }];
    renderMember();
    await waitFor(() => expect(row('Private party Montauk').textContent).toContain('Sent, not confirmed'));
    const unpaid = screen.getByRole('button', { name: /^Not paid yet/ });
    // Montauk (sent, not confirmed) and the club night (not sent).
    expect(unpaid.textContent).toContain('2');
    fireEvent.click(screen.getByRole('button', { name: /^Paid to you/ }));
    expect(screen.queryByRole('button', { name: /Private party Montauk/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Summer Fest Opening/ })).toBeTruthy();
    fireEvent.click(unpaid);
    expect(screen.getByRole('button', { name: /Private party Montauk/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Club night/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Summer Fest Opening/ })).toBeNull();
  });

  it('receipts not known (older server): rows as before, as the total counts them', async () => {
    reads.supported = false;
    renderMember();
    await waitFor(() => expect(img(/^Received in 2026: /).getAttribute('aria-label')).toBe('Received in 2026: $600'));
    expect(row('Private party Montauk').textContent).toContain('Paid to you');
    expect(screen.queryByText('Sent, not confirmed')).toBeNull();
  });
});
