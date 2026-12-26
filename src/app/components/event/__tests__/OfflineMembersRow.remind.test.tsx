/**
 * 12-20 #247: "Remind" appears only when it can work. More than 7 days
 * before the gig: "Remind from Jan 8" and no button. After a reminder within
 * 6 hours: "Reminded at 3:10 PM". The server's "no" for its own rule reads
 * as already reminded, never "Try again"; only a real failure offers it.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const m = vi.hoisted(() => ({
  status: [] as Array<{ userId: string; version: string; downloadedAt: string }> | null,
  remind: vi.fn(async (): Promise<'sent' | 'refused' | 'error'> => 'sent'),
}));
vi.mock('@/lib/livePackStatus', () => ({
  fetchEventPackStatus: vi.fn(async () => m.status),
  remindPackDownload: m.remind,
}));
vi.mock('@/lib/livePackStore', () => ({ LIVE_PACK_CHANGED: 'bw:live-pack-changed' }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { OfflineMembersRow } from '../OfflineMembersRow';
import { recordRemind } from '@/lib/livePackRemind';
import { nextDayOf } from '@/lib/recurrenceSkips';

const member = (userId: string, name: string) => ({ userId, name, status: 'confirmed' }) as never;
const lineup = [member('u-1', 'Maya Chen'), member('u-2', 'Luis Ortiz'), member('u-4', 'Ava Brooks')];
const ready = (userId: string) => ({ userId, version: 'v1', downloadedAt: '2026-12-01T20:00:00Z' });

/** 3:10 PM on Jan 10, 2027, in the test's own time zone. */
const NOW = new Date(2027, 0, 10, 15, 10);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
  localStorage.clear();
  m.status = [ready('u-1')];
  m.remind.mockReset();
  m.remind.mockResolvedValue('sent');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const open = async () => fireEvent.click(await screen.findByRole('button', { name: /Offline: 1 of 3 members ready/ }));

describe('Remind only when it can work (#247)', () => {
  it('more than 7 days before the gig: "Remind from Jan 8", no button', async () => {
    vi.setSystemTime(new Date(2026, 11, 21, 12, 0));
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.getByText('Remind from Jan 8')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remind / })).toBeNull();
    expect(screen.queryByText('Try again')).toBeNull();
  });

  it('early, and only the viewer is not ready: no "Remind from" (nobody to remind)', async () => {
    vi.setSystemTime(new Date(2026, 11, 21, 12, 0));
    m.status = [ready('u-1'), ready('u-2')];
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online currentUserId="u-4" />);
    await screen.findByRole('button', { name: /Offline: 2 of 3 members ready/ });
    expect(screen.queryByText(/^Remind from /)).toBeNull();
  });

  it('"Reminded at" gives way to Remind when its 6 hours are up, with the list left open', async () => {
    recordRemind('ev-1', 'u-2', new Date(NOW.getTime() - 6 * 3_600_000 + 90_000));
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.queryByRole('button', { name: 'Remind Luis Ortiz' })).toBeNull();
    vi.advanceTimersByTime(120_000);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remind Luis Ortiz' })).toBeTruthy());
  });

  it('a reminder sent: "Reminded at 3:10 PM", kept when the gig is opened again', async () => {
    const { unmount } = render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remind Luis Ortiz' }));
    expect(m.remind).toHaveBeenCalledWith('ev-1', 'u-2');
    await waitFor(() => expect(screen.getByText('Reminded at 3:10 PM')).toBeTruthy());
    unmount();

    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.getByText('Reminded at 3:10 PM')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remind Luis Ortiz' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remind Ava Brooks' })).toBeTruthy();
  });

  it('reminded within 6 hours on this device: no button until the 6 hours pass', async () => {
    recordRemind('ev-1', 'u-2', new Date(2027, 0, 10, 12, 5));
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.getByText('Reminded at 12:05 PM')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remind Luis Ortiz' })).toBeNull();
    cleanup();

    vi.setSystemTime(new Date(2027, 0, 10, 18, 6));
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.getByRole('button', { name: 'Remind Luis Ortiz' })).toBeTruthy();
  });

  it('the server says no (reminded from another device): a calm "already reminded", never Try again', async () => {
    m.remind.mockResolvedValue('refused');
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remind Luis Ortiz' }));
    await waitFor(() => expect(screen.getByText('Already reminded in the last 6 hours')).toBeTruthy());
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remind Luis Ortiz' })).toBeNull();
  });

  it('a real failure (no answer): Try again', async () => {
    m.remind.mockResolvedValue('error');
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remind Luis Ortiz' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remind Luis Ortiz' }).textContent).toContain('Try again'));
  });

  it('after the gig day: no Remind at all', async () => {
    vi.setSystemTime(new Date(Date.UTC(2027, 0, 16, 12, 0)));
    render(<OfflineMembersRow eventId="ev-1" eventDate="2027-01-15" members={lineup} online />);
    await open();
    expect(screen.queryByRole('button', { name: /^Remind / })).toBeNull();
    expect(screen.queryByText(/Remind from/)).toBeNull();
  });
});

describe('a rehearsal that repeats (339)', () => {
  // Every Tuesday from December 1; now it is Sunday, January 10.
  const nightFrom = (day: string) => nextDayOf({ event_date: '2026-12-01', is_recurring: true, recurrence_rule: { freq: 'weekly', interval: 1 } }, day);
  const row = (eventDate: string) => render(<OfflineMembersRow eventId="ev-1" eventDate={eventDate} nightFrom={nightFrom} members={lineup} online />);
  const copy = (userId: string, at: Date) => ({ userId, version: 'v1', downloadedAt: at.toISOString() });

  it('last week’s copy is not ready for this week’s night, before the server marks it too', async () => {
    m.status = [copy('u-1', new Date(2027, 0, 4, 20, 0)), copy('u-2', new Date(2027, 0, 6, 9, 0))];
    row('2027-01-12');
    fireEvent.click(await screen.findByRole('button', { name: /Offline: 1 of 3 members ready/ }));
    expect(screen.getByRole('button', { name: 'Remind Maya Chen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remind Luis Ortiz' })).toBeNull();
  });

  it('opened on a later night: Remind is for the next one, so it says from when', async () => {
    m.status = [copy('u-1', new Date(2027, 0, 6, 9, 0))];
    vi.setSystemTime(new Date(2027, 0, 12, 12, 0));
    row('2027-01-19');
    fireEvent.click(await screen.findByRole('button', { name: /Offline: 0 of 3 members ready/ }));
    expect(screen.getByText('Remind from Jan 13')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remind / })).toBeNull();
  });
});
