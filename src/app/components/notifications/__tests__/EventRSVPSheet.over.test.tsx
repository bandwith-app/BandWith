/**
 * Walk 11, L1: an old notice still opened "Can you make it?" for a gig already played, and the answer was saved.
 * Its date passed: the sheet says so, offers no answer and saves nothing. A show still on after midnight is not over.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const eventRow = vi.fn();
const updated = vi.fn();
vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, in: async () => ({ data: [], error: null }), update: (p: unknown) => { updated(p); return chain; }, maybeSingle: () => eventRow(), then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: 'm' }], error: null }).then(ok) };
  return { supabase: { from: () => chain, rpc: async () => ({ data: [], error: null }) } };
});
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { EventRSVPSheet } from '../EventRSVPSheet';
import { setBandZones } from '@/lib/gigTiming';
import type { Notification } from '@/lib/services/notifications';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 20, 0, 30) });
  eventRow.mockReset();
  updated.mockReset();
  setBandZones([{ id: 'b1' }]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setBandZones([]);
});

const invite = (data: Record<string, unknown> = {}) => ({
  id: 'n1', user_id: 'u1', band_id: 'b1', type: 'event_invite', title: 'Gig invitation', read: false, created_at: '2026-12-10T10:00:00Z',
  data: { event_id: 'e1', event_title: 'Rooftop Session', venue: 'Harbor Hall', event_date: '2026-12-18', event_time: '20:00', event_type: 'gig', ...data },
}) as unknown as Notification;
const mine = (over: Record<string, unknown> = {}) => [{ id: 1, eventId: 'e1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2026-12-18', time: '20:00', endTime: '23:00', timeSet: true, band_id: 'b1', ...over }];
const open = (n: Notification, calendarEvents: unknown[] = []) => {
  const said = vi.fn(async () => {});
  const onClose = vi.fn();
  render(<EventRSVPSheet notification={n} calendarEvents={calendarEvents as any[]} onAccept={said} onDecline={said} onClose={onClose} currentUserId="u1" />);
  return { said, onClose };
};
const asked = () => screen.queryByText('Can you make it?') !== null;

describe('a night that is over', () => {
  it('in my calendar: it says so, nothing to answer, only Close', () => {
    const { onClose } = open(invite(), mine());
    expect(screen.getByText('This date has passed')).toBeTruthy();
    expect([asked(), screen.queryAllByRole('radio').length, screen.queryByRole('button', { name: 'Send RSVP' }), screen.queryByLabelText('Note for the band (optional)')]).toEqual([false, 0, null, null]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).pop()!);
    expect(onClose).toHaveBeenCalled();
  });

  it('read from the event; and with no signal, by the notice’s own day', async () => {
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '20:00:00', end_time: '23:00:00', is_recurring: false }, error: null });
    open(invite({ event_date: '2026-12-25' }));
    expect(await screen.findByText('This date has passed')).toBeTruthy();
    cleanup();
    eventRow.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    open(invite());
    expect(await screen.findByText('This date has passed')).toBeTruthy();
  });

  it('answered before the event was read: neither the answer nor the note is saved', async () => {
    let release!: (v: unknown) => void;
    eventRow.mockImplementationOnce(() => new Promise((res) => { release = res; }));
    eventRow.mockResolvedValue({ data: { event_date: '2026-12-18', start_time: '20:00:00', end_time: '23:00:00', is_recurring: false }, error: null });
    const { said } = open(invite());
    fireEvent.change(screen.getByLabelText('Note for the band (optional)'), { target: { value: 'Running a bit late' } });
    fireEvent.click(screen.getByRole('radio', { name: "I'm in" }));
    fireEvent.click(screen.getByRole('button', { name: 'Send RSVP' }));
    expect(await screen.findByText('This date has passed')).toBeTruthy();
    expect(said).not.toHaveBeenCalled();
    expect(updated).not.toHaveBeenCalled();
    release({ data: null, error: null });
  });
});

describe('still asked', () => {
  // Review of walk 11: with the bands not read yet the band's clock isn't known, and its night may still be on.
  it('a night just gone on this phone, its band not read yet; two days later it is over whatever the band', () => {
    setBandZones([]);
    open(invite({ event_date: '2026-12-19' }), mine({ date: '2026-12-19' }));
    expect(asked()).toBe(true);
    cleanup();
    vi.setSystemTime(new Date(2026, 11, 21, 12));
    open(invite(), mine());
    expect(asked()).toBe(false);
  });
  it('a gig moved ahead since the notice', async () => {
    eventRow.mockResolvedValue({ data: { event_date: '2027-01-08', start_time: '20:00:00', is_recurring: false }, error: null });
    open(invite());
    await screen.findAllByText(/Jan 8/);
    expect(asked()).toBe(true);
  });
  it('last night’s show, on until 1:30 AM', () => {
    open(invite({ event_date: '2026-12-19' }), mine({ date: '2026-12-19', time: '22:00', endTime: '01:30' }));
    expect(asked()).toBe(true);
  });
  it('a rehearsal that repeats, and a residency', () => {
    open(invite(), mine({ is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, status: 'REHEARSAL' }));
    expect(asked()).toBe(true);
    cleanup();
    open(invite({ residency: true, series_id: 's1', event_ids: ['e1', 'e2'] }), mine());
    expect(asked()).toBe(true);
  });
});
