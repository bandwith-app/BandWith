/**
 * Final audit #5: a four-night residency invite showed one date and checked conflicts on that date
 * only ("No schedule conflicts" with a booking on night two), while GOING answered every night.
 * The sheet shows every night, checks each for conflicts, says the answer covers them all, and
 * reads them all on send: a night moved since is shown, then answered for.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const eventRow = vi.fn();
const nightRows = vi.fn();
vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, in: () => nightRows(), maybeSingle: () => eventRow() };
  // The member's own fees (bw_event_member_money): none here (final total audit 12-18 #7).
  return { supabase: { from: () => chain, rpc: async () => ({ data: [], error: null }) } };
});
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventRSVPSheet } from '../EventRSVPSheet';
import { formatDayShort } from '@/app/components/event/format';
import type { Notification } from '@/lib/services/notifications';

afterEach(() => {
  cleanup();
  eventRow.mockReset();
  nightRows.mockReset();
});

const residency = {
  id: 'n1',
  user_id: 'u1',
  type: 'event_invite',
  title: 'Gig invitation',
  data: { residency: true, series_id: 's1', event_id: 'r1', event_ids: ['r1', 'r2', 'r3'], event_title: 'Blue Note Fridays', event_date: '2026-12-18', event_time: '20:00', event_type: 'gig' },
  read: false,
  created_at: '2026-12-10T10:00:00Z',
} as unknown as Notification;

const night = (n: number, date: string) => ({ id: n, eventId: `r${n}`, title: 'Blue Note Fridays', status: 'CONFIRMED', date, time: '20:00', timeSet: true, band_id: 'b1' });
const nights = [night(1, '2026-12-18'), night(2, '2026-12-25'), night(3, '2027-01-01')];
const otherGig = { id: 9, eventId: 'x9', title: 'Harbor Gala', status: 'CONFIRMED', date: '2026-12-25', time: '19:00', timeSet: true, band_id: 'b2' };
const rows = (moved?: string) => ({
  data: [
    { id: 'r1', event_date: '2026-12-18', start_time: '20:00:00' },
    { id: 'r2', event_date: moved ?? '2026-12-25', start_time: '20:00:00' },
    { id: 'r3', event_date: '2027-01-01', start_time: '20:00:00' },
  ],
  error: null,
});

describe('EventRSVPSheet: a residency invite answers all its nights', () => {
  it('shows every night and says the answer covers them all', () => {
    render(<EventRSVPSheet notification={residency} calendarEvents={nights} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    const list = screen.getByTestId('rsvp-nights');
    for (const d of ['2026-12-18', '2026-12-25', '2027-01-01']) expect(list.textContent).toContain(formatDayShort(d));
    expect(screen.getByTestId('rsvp-nights-scope').textContent).toBe('Your answer is for all 3 nights.');
  });

  it('a booking on night two is a conflict, named with its night; its own nights are not', () => {
    render(<EventRSVPSheet notification={residency} calendarEvents={[...nights, otherGig]} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.queryByText('No schedule conflicts in your calendar')).toBeNull();
    expect(screen.getByTestId('rsvp-conflict').textContent).toContain(`${formatDayShort('2026-12-25')} · Harbor Gala`);
    cleanup();
    render(<EventRSVPSheet notification={residency} calendarEvents={nights} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getByText('No schedule conflicts in your calendar')).toBeTruthy();
  });

  it('a night not on this phone is read to show it', async () => {
    nightRows.mockResolvedValue(rows());
    render(<EventRSVPSheet notification={residency} calendarEvents={[nights[0]]} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-nights').textContent).toContain(formatDayShort('2027-01-01')));
  });

  it('night two moved since: shown as the server has it, nothing sent, then answered for it', async () => {
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '20:00:00', is_recurring: false }, error: null });
    nightRows.mockResolvedValue(rows('2026-12-26'));
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={residency} calendarEvents={nights} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: 'GOING' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('The dates changed. Check them and answer again.');
    expect(onAccept).not.toHaveBeenCalled();
    expect(screen.getByTestId('rsvp-nights').textContent).toContain(formatDayShort('2026-12-26'));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalled());
  });

  it('the nights can\'t be read on send: nothing is sent', async () => {
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '20:00:00', is_recurring: false }, error: null });
    nightRows.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    const onDecline = vi.fn(async () => {});
    render(<EventRSVPSheet notification={residency} calendarEvents={nights} onAccept={vi.fn(async () => {})} onDecline={onDecline} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "CAN'T MAKE IT" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.');
    expect(onDecline).not.toHaveBeenCalled();
  });
});
