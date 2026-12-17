/**
 * Audit 12-15 D-21: in a basement, "Open chart" said "Could not open the
 * chart. Try again." Now, with no signal, the copy kept in the gig's live
 * pack opens; with none on the device, the screen is told it's offline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const st = vi.hoisted(() => ({ online: true, opensOnline: true, kept: null as null | { id: string; local?: object }, opensKept: true, native: true, onlineAsked: 0 }));
vi.mock('../offline/networkState', () => ({ getIsNetworkOnline: () => st.online }));
vi.mock('../services/songFiles', () => ({
  openSongResource: async () => (st.onlineAsked++, st.opensOnline),
}));
const keptAsked = vi.hoisted(() => [] as unknown[][]);
vi.mock('../livePackStore', () => ({ bandChartFromPacks: async (...a: unknown[]) => (keptAsked.push(a), st.kept) }));
vi.mock('../livePackFiles', () => ({ packFilesAvailable: () => st.native, openPackFile: async () => st.opensKept }));

import { openBandChart } from '../bandChartOpen';

const song = { id: 'song1', chart_url: 'sb://song-files/b1/chart/x-paper-boats.pdf' };

beforeEach(() => Object.assign(st, { online: true, opensOnline: true, kept: null, opensKept: true, native: true, onlineAsked: 0 }));

describe('Open chart (D-21)', () => {
  it('online: opens the band chart as before', async () => {
    expect(await openBandChart('u1', song)).toBe('opened');
    expect(st.onlineAsked).toBe(1);
  });

  it('offline with the chart saved for the gig: opens the copy on this device, without asking the server', async () => {
    st.online = false;
    st.kept = { id: 'chart-song1', local: { path: 'p', directory: 'd' } };
    expect(await openBandChart('u1', song)).toBe('opened');
    expect(st.onlineAsked).toBe(0);
  });

  // Codex delta 12-17 H13: a chart replaced since the pack was saved is not the copy on the device.
  it('offline: asks the pack for this chart (its stored file), not any chart of the song', async () => {
    st.online = false;
    keptAsked.length = 0;
    await openBandChart('u1', song);
    expect(keptAsked[0]).toEqual(['u1', 'song1', song.chart_url]);
  });

  it('offline and not on this device: says offline, not "try again"', async () => {
    st.online = false;
    expect(await openBandChart('u1', song)).toBe('offline-missing');
  });

  it('online but the link fails and no copy: failed', async () => {
    st.opensOnline = false;
    expect(await openBandChart('u1', song)).toBe('failed');
  });
});
