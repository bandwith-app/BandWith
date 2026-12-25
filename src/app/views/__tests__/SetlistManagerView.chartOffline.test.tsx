/**
 * Audit 12-15 D-21: "Open chart" in a basement said "Could not open the
 * chart. Try again." Now it opens the copy the gig's pack keeps, and with
 * none on the device it says it's offline instead of asking to try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn() }));
const chart = vi.hoisted(() => ({ result: 'offline-missing' as 'opened' | 'offline-missing' | 'failed', calls: [] as unknown[] }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ data: [], error: null }) }) }) }, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/services/songs', () => ({
  ...svc,
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), getSongUsage: vi.fn(async () => null),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
vi.mock('@/lib/bandChartOpen', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandChartOpen')>()),
  openBandChart: async (...a: unknown[]) => (chart.calls.push(a), chart.result),
}));
// The song page itself is another session's: a stand-in with its "Open chart".
vi.mock('@/app/components/songs/SongPage', () => ({
  SongPage: ({ song, onOpenChart }: { song: { id: string } | null; onOpenChart: (s: unknown) => void }) =>
    song ? <button type="button" onClick={() => onOpenChart(song)}>Open chart</button> : null,
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

afterEach(() => {
  cleanup();
  chart.calls.length = 0;
});
const song = { id: 'song-a', band_id: 'band-1', title: 'Harlem Nocturne', artist: 'Trad.', duration_seconds: 200, status: 'ready', genre: null, chart_url: 'sb://song-files/band-1/chart/x.pdf' };

const openChart = async () => {
  svc.getSongs.mockResolvedValue({ data: [song], error: null });
  svc.getSetlists.mockResolvedValue({ data: [], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByText('Harlem Nocturne'));
  fireEvent.click(await screen.findByRole('button', { name: 'Open chart' }));
};

describe('Open chart with no signal', () => {
  it('no copy on this device: says offline, not "Try again"', async () => {
    chart.result = 'offline-missing';
    await openChart();
    expect(await screen.findByText(/You’re offline and this chart isn’t on this device/)).toBeTruthy();
    expect(screen.queryByText('Could not open the chart. Try again.')).toBeNull();
    expect(chart.calls[0]).toEqual(['me', expect.objectContaining({ id: 'song-a' })]);
  });

  it('opened from the pack: no message', async () => {
    chart.result = 'opened';
    await openChart();
    await screen.findByRole('button', { name: 'Open chart' });
    expect(chart.calls).toHaveLength(1);
    expect(screen.queryByText(/offline|Try again/)).toBeNull();
  });
});
