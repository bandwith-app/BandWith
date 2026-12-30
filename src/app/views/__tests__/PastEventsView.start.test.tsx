/** Past events on two columns: the right side says what the latest row says, and no more. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

// Two columns side by side (bw/StartPage.tsx).
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<typeof import('@/lib/deviceRegions')>()), useRailLayout: () => ({ rail: false, twoPane: true, wide: true, navDock: 'left', railEdge: 'right' }) }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }) } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/payouts', () => ({ getPayoutReceipts: async () => ({ data: [], error: null, supported: true }) }));

import { PastEventsView } from '../PastEventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';

const ev = (over: Partial<EventData>): EventData =>
  ({ id: 1, band_id: 'b1', eventId: 'e1', title: 'Club night', status: 'COMPLETED', date: '2026-11-10', time: '20:00', location: 'Hoboken', price: '800', members: [], color: '', ...over }) as EventData;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 10, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = (events: EventData[]) => render(<PastEventsView onClose={() => {}} allEvents={events} onEventClick={() => {}} isAdmin resting />);
const right = () => within(screen.getByTestId('past-start'));

describe('the right side of Past events', () => {
  it('a date called off says so, as its row does', () => {
    show([ev({ status: 'CANCELLED', cancelled: true } as Partial<EventData>)]);
    expect(right().getByText('CANCELED')).toBeTruthy();
    expect(right().queryByText(/800/)).toBeNull();
  });

  it('money only for what the row shows money for', () => {
    show([ev({ status: 'DRAFT' } as Partial<EventData>)]);
    expect(right().queryByText(/800/)).toBeNull();
  });

  it('a filter that matches nothing is said in the filter’s words, not as no history', () => {
    show([ev({ paymentStatus: 'paid' } as Partial<EventData>)]);
    fireEvent.click(screen.getByRole('button', { name: /^Client unpaid/ }));
    expect(right().getByText('Every past gig is paid.')).toBeTruthy();
    expect(right().queryByText('No completed gigs or rehearsals recorded yet.')).toBeNull();
  });

  it('no past date: said on the right only', () => {
    show([]);
    expect(right().getByText('No past events found')).toBeTruthy();
    expect(screen.getAllByText('No past events found')).toHaveLength(1);
  });

  it('not loaded: the right column stays, with the one message and Try again', () => {
    const onRetry = vi.fn();
    render(<PastEventsView onClose={() => {}} allEvents={[]} onEventClick={() => {}} isAdmin resting loadFailed onRetry={onRetry} />);
    fireEvent.click(right().getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
    expect(screen.getAllByText('Couldn’t load your dates')).toHaveLength(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});
