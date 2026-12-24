/** Case 4 (offline, Dec 24): a row for each near date, ready or what it misses, and one button for all of it. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const m = vi.hoisted(() => ({ states: {} as Record<string, { state: string; missing: string[] }>, download: vi.fn(), online: true }));
vi.mock('@/lib/offline/nearbyReady', async (original) => ({ ...(await original<typeof import('@/lib/offline/nearbyReady')>()), readinessOf: async (d: { eventId: string }) => m.states[d.eventId], downloadDate: m.download }));
vi.mock('@/lib/offline/useOnline', () => ({ useOnline: () => m.online }));
vi.mock('@/lib/livePackStore', () => ({ LIVE_PACK_CHANGED: 'bw:live-pack-changed' }));
import { NearbyReady } from '../NearbyReady';
import { localToday } from '@/lib/audioPrefetch';

const date = (eventId: string, title: string) => ({ eventId, bandId: 'b', title, date: localToday(), setlistId: 'sl', plays: true, row: {} });
const dates = [date('a', 'Rooftop Session'), date('b', 'Harbor Hall')];

beforeEach(() => {
  m.online = true;
  m.states = { a: { state: 'ready', missing: [] }, b: { state: 'recordings', missing: ['x', 'y'] } };
  m.download.mockReset().mockImplementation(async (d: { eventId: string }) => ((m.states[d.eventId] = { state: 'ready', missing: [] }), true));
});
afterEach(cleanup);

describe('Offline & live: the next dates', () => {
  it('says which are ready and what is missing; one tap downloads only what is missing', async () => {
    render(<NearbyReady dates={dates} userId="u" />);
    expect(await screen.findByText(/Today · Ready with no signal/)).toBeTruthy();
    expect(screen.getByText(/2 recordings missing/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Download what’s missing' }));
    await waitFor(() => expect(screen.getAllByText(/Ready with no signal/)).toHaveLength(2));
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Download what’s missing' })).toBeNull();
  });
  it('something did not come down: said, and it can be tried again', async () => {
    m.download.mockResolvedValue(false);
    render(<NearbyReady dates={dates} userId="u" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download what’s missing' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Try again');
    expect(screen.getByRole('button', { name: 'Download what’s missing' })).toBeTruthy();
  });
  it('offline: what is missing is still said, with no button that can’t work', async () => {
    m.online = false;
    render(<NearbyReady dates={dates} userId="u" />);
    expect(await screen.findByText(/2 recordings missing/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Connect to the internet to download what’s missing.')).toBeTruthy();
  });
  it('no date in the next 7 days: nothing is shown', () => {
    const { container } = render(<NearbyReady dates={[]} userId="u" />);
    expect(container.innerHTML).toBe('');
  });
});
