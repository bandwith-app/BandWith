/**
 * Final total audit 12-18, a residency invite answered from the sheet:
 * #6 nights at different times each show their own start, never one shared time;
 * #7 the pay is read as it is now (the invite keeps the fee it was sent with), night by night
 *    when it differs, in the nights' currency, and a change since it was shown stops the answer;
 * #5 nights the member already declined stay declined (263 confirms only nights still waiting):
 *    with all of them declined Going is off, with a reason.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

const db = vi.hoisted(() => ({
  events: [] as Record<string, unknown>[],
  fees: [] as Record<string, unknown>[],
  own: [] as Record<string, unknown>[],
  event: null as Record<string, unknown> | null,
}));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const res = () => Promise.resolve({ data: table === 'events' ? db.events.map((r) => ({ ...r })) : db.own.map((r) => ({ ...r })), error: null });
    const chain: any = { select: () => chain, eq: () => chain, in: () => res(), maybeSingle: () => Promise.resolve({ data: db.event, error: null }) };
    return chain;
  };
  return { supabase: { from, rpc: async () => ({ data: db.fees.map((r) => ({ ...r })), error: null }) } };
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

const residency = {
  id: 'n1',
  user_id: 'u1',
  type: 'event_invite',
  title: 'Gig invitation',
  data: { residency: true, series_id: 's1', event_id: 'r1', event_ids: ['r1', 'r2', 'r3'], event_title: 'Blue Note Fridays', event_date: '2026-12-18', event_time: '21:00', event_type: 'gig', member_fee: 300 },
  read: false,
  created_at: '2026-12-10T10:00:00Z',
} as unknown as Notification;

const DAYS = ['2026-12-18', '2026-12-25', '2027-01-01'];
const night = (n: number, time = '21:00') => ({ id: n, eventId: `r${n}`, title: 'Blue Note Fridays', status: 'CONFIRMED', date: DAYS[n - 1], time, timeSet: true, band_id: 'b1' });
const setDb = (o: { times?: string[]; fees?: number[]; currency?: string; status?: string[] } = {}) => {
  const times = o.times ?? ['21:00', '21:00', '21:00'];
  db.events = DAYS.map((d, i) => ({ id: `r${i + 1}`, event_date: d, start_time: `${times[i]}:00`, currency: o.currency ?? 'EUR' }));
  db.fees = (o.fees ?? [300, 300, 300]).map((fee, i) => ({ event_id: `r${i + 1}`, user_id: 'u1', fee, paid_at: null }));
  db.own = (o.status ?? ['pending', 'pending', 'pending']).map((status, i) => ({ event_id: `r${i + 1}`, status }));
  db.event = { event_date: DAYS[0], start_time: `${times[0]}:00`, is_recurring: false };
};
const open = (calendar = [night(1), night(2), night(3)], onAccept = vi.fn(async () => {})) => {
  render(<EventRSVPSheet notification={residency} calendarEvents={calendar} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
  return onAccept;
};

beforeEach(() => setDb());
afterEach(() => cleanup());

describe('EventRSVPSheet: a residency invite as it is now', () => {
  it('#6: nights at different times each show their start; no shared time', async () => {
    setDb({ times: ['21:00', '18:00', '21:00'] });
    open([night(1), night(2, '18:00'), night(3)]);
    const list = screen.getByTestId('rsvp-nights');
    expect(list.textContent).toContain(`${formatDayShort(DAYS[1])} · 6 PM`);
    expect(list.textContent).toContain(`${formatDayShort(DAYS[0])} · 9 PM`);
    expect(screen.queryByText('Time')).toBeNull();
  });

  it('#6: the same time on every night stays one Time row', () => {
    open();
    expect(screen.getByText('Time')).toBeTruthy();
    expect(screen.getByTestId('rsvp-nights').textContent).not.toContain('PM');
  });

  it('#7: the pay read now, not the invite\'s copy, in the nights\' currency', async () => {
    setDb({ fees: [150, 150, 150] });
    open();
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee').textContent).toBe('€150'));
  });

  it('#7: a fee that differs by night is shown night by night', async () => {
    setDb({ fees: [300, 150, 300] });
    open();
    const fees = await screen.findByTestId('rsvp-night-fees');
    expect(fees.textContent).toContain(`${formatDayShort(DAYS[1])} · €150`);
    expect(fees.textContent).toContain(`${formatDayShort(DAYS[0])} · €300`);
  });

  it('#7: lowered after the sheet showed it: nothing is sent, the new pay is shown, then answered', async () => {
    const onAccept = open();
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee').textContent).toBe('€300'));
    setDb({ fees: [150, 150, 150] });
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('Your pay changed. Check it and answer again.');
    expect(onAccept).not.toHaveBeenCalled();
    expect(screen.getByTestId('rsvp-fee').textContent).toBe('€150');
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalled());
  });

  // Re-review of #734, low 2: the inbox sent only the invited night as seen (289).
  it('103: the answer carries the day of every night it showed', async () => {
    const onAccept = open();
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee').textContent).toBe('€300'));
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await vi.waitFor(() => expect(onAccept).toHaveBeenCalled());
    expect((onAccept.mock.calls[0] as unknown[])[1]).toMatchObject({ nightsSeen: { r1: DAYS[0], r2: DAYS[1], r3: DAYS[2] } });
  });

  it('#5: every night declined: Going is off, with the reason', async () => {
    setDb({ status: ['declined', 'declined', 'declined'] });
    open();
    expect((await screen.findByTestId('rsvp-declined-note')).textContent).toBe('You said you can’t make these nights, so Going isn’t available here. Ask an admin to add you back.');
    expect((screen.getByRole('radio', { name: "I'm in" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('radio', { name: "I can't" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('sim gate 12-18 #4: opened from Going with every night declined: Going is not left chosen', async () => {
    setDb({ status: ['declined', 'declined', 'declined'] });
    render(<EventRSVPSheet notification={residency} calendarEvents={[night(1), night(2), night(3)]} onAccept={vi.fn(async () => {})} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" initialStatus="confirmed" />);
    await screen.findByTestId('rsvp-declined-note');
    expect(screen.getByRole('radio', { name: "I'm in" }).getAttribute('aria-checked')).toBe('false');
  });

  it('sim gate 12-18 #4: opened from Going: Going is chosen', async () => {
    render(<EventRSVPSheet notification={residency} calendarEvents={[night(1), night(2), night(3)]} onAccept={vi.fn(async () => {})} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" initialStatus="confirmed" />);
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee')).toBeTruthy());
    expect(screen.getByRole('radio', { name: "I'm in" }).getAttribute('aria-checked')).toBe('true');
  });

  it('#5: some nights declined: Going is for the others, and the sheet says so', async () => {
    setDb({ status: ['pending', 'declined', 'pending'] });
    open();
    expect((await screen.findByTestId('rsvp-declined-note')).textContent).toBe('Going is for the nights you haven’t declined. For the 1 you said you can’t make, ask an admin to add you back.');
    // Its own line under the night's date, kept whole: on a phone it never breaks as "Can't make / it".
    const marks = screen.getAllByTestId('rsvp-night-declined');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe("Can't make it");
    expect(marks[0].className).toContain('whitespace-nowrap');
    expect(marks[0].parentElement!.textContent).toBe(`${formatDayShort(DAYS[1])}Can't make it`);
    expect((screen.getByRole('radio', { name: "I'm in" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('EventRSVPSheet: a one-night residency invite (Codex 12-18 F2)', () => {
  const one = { ...residency, data: { ...residency.data, event_ids: ['r1'] } } as unknown as Notification;
  const openOne = (onAccept = vi.fn(async () => {})) => {
    render(<EventRSVPSheet notification={one} calendarEvents={[night(1)]} onAccept={onAccept} onDecline={vi.fn(async () => {})} onClose={() => {}} currentUserId="u1" />);
    return onAccept;
  };
  const oneNight = (o: { fee?: number; status?: string } = {}) => {
    setDb({ fees: [o.fee ?? 300], status: [o.status ?? 'pending'] });
    db.events = db.events.slice(0, 1);
  };

  it('shows the pay read now, not the invite\'s copy', async () => {
    oneNight({ fee: 150 });
    openOne();
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee').textContent).toBe('€150'));
  });

  it('pay lowered after the sheet showed it: nothing is sent', async () => {
    oneNight();
    const onAccept = openOne();
    await vi.waitFor(() => expect(screen.getByTestId('rsvp-fee').textContent).toBe('€300'));
    oneNight({ fee: 150 });
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    await screen.findByText('Your pay changed. Check it and answer again.');
    expect(onAccept).not.toHaveBeenCalled();
  });

  it('already declined: Going is off, with the reason', async () => {
    oneNight({ status: 'declined' });
    openOne();
    await screen.findByTestId('rsvp-declined-note');
    expect((screen.getByRole('radio', { name: "I'm in" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('rsvp-nights-scope')).toBeNull();
  });
});
