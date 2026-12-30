/**
 * Codex delta 12-17 H12: an invite sent for Friday 8 PM, the gig moved to Saturday 9 PM. The sheet
 * showed the notification's Friday and the answer kept offline was checked for Saturday: a yes
 * for Friday could confirm Saturday. The sheet shows the live event and hands that same day and
 * time to the handler, which keeps them with the answer.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const eventRow = vi.fn();
// A residency's nights, read together (final audit #5).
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
import { formatDayShort, formatTime12 } from '@/app/components/event/format';
import type { Notification } from '@/lib/services/notifications';

// Before the night asked about: one that is over asks nothing.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-11T12:00:00') }));
afterEach(() => void vi.useRealTimers());
afterEach(cleanup);

const invite = {
  id: 'n1',
  user_id: 'u1',
  type: 'event_invite',
  title: 'Gig invitation',
  data: { event_id: 'e1', event_title: 'Rooftop Session', venue: 'Brooklyn Bowl', event_date: '2026-12-18', event_time: '20:00', event_type: 'gig' },
  read: false,
  created_at: '2026-12-10T10:00:00Z',
} as unknown as Notification;

const moved = [{ id: 1, eventId: 'e1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2026-12-19', time: '21:00', timeSet: true, band_id: 'b1' }];

describe('EventRSVPSheet: the day and time answered for', () => {
  it('shows the moved date and time, not the notification copy', () => {
    render(<EventRSVPSheet notification={invite} calendarEvents={moved} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getAllByText(formatDayShort('2026-12-19')).length).toBeGreaterThan(0);
    expect(screen.queryByText(formatDayShort('2026-12-18'))).toBeNull();
    expect(screen.getAllByText(formatTime12('21:00')).length).toBeGreaterThan(0);
    expect(screen.queryByText(formatTime12('20:00'))).toBeNull();
  });

  it('hands the shown day and time to the answer', async () => {
    const onAccept = vi.fn(async () => {});
    const onDecline = vi.fn(async () => {});
    render(<EventRSVPSheet notification={invite} calendarEvents={moved} onAccept={onAccept} onDecline={onDecline} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I can't" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onDecline).toHaveBeenCalledWith(undefined, { date: '2026-12-19', time: '21:00', source: 'event', series: { repeats: false } }));
  });

  // Codex rev2 of #703 #1, rev3 #2: not in the calendar, sent before the first read came back. Read
  // on send: never answered for the copy, and never for a day the sheet didn't show.
  it('not in the calendar, read on send and moved: shown, nothing sent until answered again', async () => {
    let release!: (v: unknown) => void;
    eventRow.mockImplementationOnce(() => new Promise((res) => { release = res; }));
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-19', start_time: '21:00:00', is_recurring: false }, error: null });
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={invite} calendarEvents={[]} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('The date changed. Check it and answer again.');
    expect(onAccept).not.toHaveBeenCalled();
    expect(screen.getAllByText(formatDayShort('2026-12-19')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalledWith(undefined, expect.objectContaining({ date: '2026-12-19', time: '21:00:00', source: 'event' })));
    release({ data: null, error: null });
  });

  it('read on send and as shown: sent for it', async () => {
    let release!: (v: unknown) => void;
    eventRow.mockImplementationOnce(() => new Promise((res) => { release = res; }));
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '20:00:00', is_recurring: false }, error: null });
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={invite} calendarEvents={[]} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalledWith(undefined, expect.objectContaining({ date: '2026-12-18', time: '20:00:00', source: 'event' })));
    release({ data: null, error: null });
  });

  // Codex rev4 of #703 #3: online, the event can't be read on send (deleted, a residency's first
  // night gone): Date TBD is never answered, by either handler, a residency's neither.
  it('read on send finds nothing: neither answer is sent, said why', async () => {
    eventRow.mockResolvedValue({ data: null, error: null });
    const onAccept = vi.fn(async () => {});
    const onDecline = vi.fn(async () => {});
    const residency = { ...invite, data: { ...invite.data, event_date: undefined, event_time: undefined, residency: true, series_id: 's1' } } as unknown as Notification;
    for (const n of [invite, residency]) {
      render(<EventRSVPSheet notification={n} calendarEvents={[]} onAccept={onAccept} onDecline={onDecline} onClose={() => {}} currentUserId="u1" />);
      fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
      fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
      await screen.findByText('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.');
      cleanup();
    }
    expect(onAccept).not.toHaveBeenCalled();
    expect(onDecline).not.toHaveBeenCalled();
  });
});

// Codex rev4 of #703 #8: the invite's own event comes from every event on the phone (a declined one
// too), conflicts only from the member's calendar: a gig they declined that night is no conflict.
describe('EventRSVPSheet: conflicts from the calendar only', () => {
  const declinedThatNight = { id: 2, eventId: 'e2', title: 'Harbor Gala', status: 'CONFIRMED', date: '2026-12-19', time: '19:00', timeSet: true, band_id: 'b1' };
  // Codex rev5 of #703 #4: a residency's first night is still on this phone, deleted on the server.
  // The series answer doesn't check the night shown: it is read from the server first.
  it('a residency night in the phone\'s calendar is read on send: deleted, nothing is sent', async () => {
    const residency = { ...invite, data: { ...invite.data, residency: true, series_id: 's1', event_ids: ['e1', 'e2'] } } as unknown as Notification;
    eventRow.mockReset().mockResolvedValue({ data: null, error: null });
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={residency} calendarEvents={moved} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.');
    expect(onAccept).not.toHaveBeenCalled();
    cleanup();
    // Still on, as shown: sent.
    eventRow.mockReset().mockResolvedValue({ data: { event_date: '2026-12-19', start_time: '21:00:00', is_recurring: false }, error: null });
    nightRows.mockReset().mockResolvedValue({ data: [{ id: 'e1', event_date: '2026-12-19', start_time: '21:00:00' }, { id: 'e2', event_date: '2026-12-20', start_time: '21:00:00' }], error: null });
    render(<EventRSVPSheet notification={residency} calendarEvents={moved} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    // Night two isn't on this phone: answered once it is shown (final audit #5).
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-nights').textContent).toContain(formatDayShort('2026-12-20')));
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalledWith(undefined, expect.objectContaining({ date: '2026-12-19', source: 'event' })));
  });

  // Codex rev6 of #703 #8: the phone has the residency night on Friday, the server on Saturday: the
  // sheet shows Saturday from then on, and the next send is for it (it no longer stays stuck).
  it('rev6 #8: a residency night moved since: shown as the server has it, then answered for it', async () => {
    const residency = { ...invite, data: { ...invite.data, residency: true, series_id: 's1', event_ids: ['e1', 'e2'] } } as unknown as Notification;
    eventRow.mockReset().mockResolvedValue({ data: { event_date: '2026-12-20', start_time: '21:00:00', is_recurring: false }, error: null });
    nightRows.mockReset().mockResolvedValue({ data: [{ id: 'e1', event_date: '2026-12-20', start_time: '21:00:00' }, { id: 'e2', event_date: '2026-12-21', start_time: '21:00:00' }], error: null });
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={residency} calendarEvents={moved} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('The date changed. Check it and answer again.');
    expect(screen.getAllByText(formatDayShort('2026-12-20')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalledWith(undefined, expect.objectContaining({ date: '2026-12-20' })));
  });

  // rev6 #6: a residency invite with no time, shown as Time TBD; the night has 9 PM on the server.
  it('rev6 #6: a residency time first known on send is shown, not answered for unseen', async () => {
    const residency = { ...invite, data: { ...invite.data, event_time: undefined, residency: true, series_id: 's1', event_ids: ['e1'] } } as unknown as Notification;
    const tbd = [{ ...moved[0], date: '2026-12-18', time: '', timeSet: false }];
    eventRow.mockReset().mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '21:00:00', is_recurring: false }, error: null });
    const onAccept = vi.fn(async () => {});
    render(<EventRSVPSheet notification={residency} calendarEvents={tbd} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('The time changed. Check it and answer again.');
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('the invite\'s day from every event; a declined gig the same night is not "already booked"', () => {
    render(<EventRSVPSheet notification={invite} calendarEvents={[]} inviteEvents={[...moved, declinedThatNight]} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getAllByText(formatDayShort('2026-12-19')).length).toBeGreaterThan(0);
    expect(screen.getByText('No schedule conflicts in your calendar')).toBeTruthy();
    expect(screen.queryByText(/Harbor Gala/)).toBeNull();
  });

  it('a gig in the calendar that night is a conflict', () => {
    render(<EventRSVPSheet notification={invite} calendarEvents={[declinedThatNight]} inviteEvents={[...moved, declinedThatNight]} onAccept={async () => {}} onDecline={async () => {}} onClose={() => {}} currentUserId="u1" />);
    expect(screen.getByText(/Harbor Gala/)).toBeTruthy();
  });
});

