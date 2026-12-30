/**
 * Audit 12-15 D-21: in a basement, "Open chart" said "Could not open the
 * chart. Try again." Now, with no signal, the copy kept in the gig's live
 * pack opens; with none on the device, the screen is told it's offline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const st = vi.hoisted(() => ({ online: true, opensOnline: true, kept: null as null | { id: string; local?: object }, opensKept: true, native: true, onlineAsked: 0, copy: null as Blob | null, shown: [] as string[] }));
vi.mock('../offline/networkState', () => ({ getIsNetworkOnline: () => st.online }));
vi.mock('../services/songFiles', () => ({
  openSongResource: async () => (st.onlineAsked++, st.opensOnline),
}));
const keptAsked = vi.hoisted(() => [] as unknown[][]);
vi.mock('../livePackStore', () => ({ bandChartFromPacks: async (...a: unknown[]) => (keptAsked.push(a), st.kept) }));
vi.mock('../livePackFiles', () => ({ packFilesAvailable: () => st.native, openPackFile: async () => st.opensKept }));

vi.mock('../pages/store', () => ({ keptScore: async () => st.copy }));
vi.mock('../nativeFiles', () => ({ openFile: async (_: Blob, name: string) => (st.shown.push(name), 'opened') }));

const lock = vi.hoisted(() => ({ on: false }));
vi.mock('../liveLock', () => ({ lockGate: () => lock.on }));

import { openBandChart } from '../bandChartOpen';

const song = { id: 'song1', chart_url: 'sb://song-files/b1/chart/x-paper-boats.pdf' };

beforeEach(() => Object.assign(st, { online: true, opensOnline: true, kept: null, opensKept: true, native: true, onlineAsked: 0, copy: null, shown: [] }));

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

  // One from the band's files is kept beside the pack, on phones too (bb44aa377): this never looked there.
  it.each([true, false])('offline, kept beside the pack (phone: %s): it opens', async (native) => {
    Object.assign(st, { online: false, native, copy: new Blob(['%PDF']) });
    expect(await openBandChart('u1', { id: 'song1', chart_url: 'sb://band-files/b1/0b6f7c1e-2a3b-4c5d-8e9f-a0b1c2d3e4f5-real-book.pdf' })).toBe('opened');
    expect(st.shown).toEqual(['real-book.pdf']);
  });
});

describe('locked in Live', () => {
  it('no file leaves the app, the copy on this device neither', async () => {
    lock.on = true;
    st.online = false;
    st.kept = { id: 'chart-song1', local: { path: 'p', directory: 'd' } };
    st.copy = new Blob(['x']);
    keptAsked.length = 0;
    await openBandChart('u1', song);
    expect([keptAsked.length, st.shown.length, st.onlineAsked]).toEqual([0, 0, 0]);
    lock.on = false;
  });
});
