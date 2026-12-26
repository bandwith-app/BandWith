import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], online: true, on: true, asked: 0, downloads: [] as string[], big: 0, room: Infinity, native: false, packs: [] as unknown[], html: false, sizes: {} as Record<string, number>, inPack: [] as string[], device: new Map<string, unknown>() }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      select: () => ({
        in: async (_c: string, refs: string[]) => {
          h.asked++;
          return h.online ? { data: h.rows.filter((r) => refs.includes(r.chart_ref as string)), error: null } : { data: null, error: new Error('Failed to fetch') };
        },
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          h.downloads.push(`${bucket}/${path}`);
          if (!h.online) return { data: null, error: new Error('Failed to fetch') };
          return { data: new Blob([h.big ? new Uint8Array(h.big) : '%PDF-1.4'], { type: h.html ? 'text/html' : 'application/pdf' }), error: null };
        },
      }),
    },
  },
}));
vi.mock('@/lib/appFlags', () => ({ isFlagOn: () => h.on, useFlag: () => h.on }));
vi.mock('@/lib/livePackFiles', () => ({ packFilesAvailable: () => h.native, remoteFileSize: async (ref: string) => h.sizes[ref] ?? null }));
vi.mock('@/lib/livePackStore', () => ({ withPackSongs: async (_u: string, job: (songs: unknown[]) => Promise<unknown>) => job(h.packs.flatMap((p) => (p as { songs: unknown[] }).songs)), bandChartFromPacks: async (_u: string, _s: string, ref: string) => (h.inPack.includes(ref) ? { local: {} } : null) }));
vi.mock('@/lib/offline/storage', () => ({
  MY_SPACE_KEY: 'my_space',
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => h.device.get(k) ?? null,
  getOfflineItemStrict: async (k: string) => h.device.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown, ok: () => boolean = () => true) => {
    const size = (x: unknown) => (x instanceof ArrayBuffer ? x.byteLength : 0);
    if (!ok() || [...h.device].reduce((n, [key, x]) => n + (key === k ? 0 : size(x)), size(v)) > h.room) return false;
    return !!h.device.set(k, v);
  },
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));

import { setServerProbe, setDeviceNetworkState } from '@/lib/offline/networkState';
import { dropScores } from '@/lib/score/store';
import { bandOfRef, heldPaper, keepPages, pageFile, pagesMissing, resetPages, resetScoreTries, scoresToCome } from '../store';

const chart = 'sb://song-files/b/one.pdf';
const row = (path: string) => ({ song_id: 's', band_id: 'b', chart_ref: chart, files: [{ path, name: 'x' }], pages: [{ id: 'p', file: path, n: 1, w: 1, h: 1 }], starts: [], updated_at: 't' });

const MB = 1024 * 1024;
beforeEach(() => {
  Object.assign(h, { rows: [row('b/s/x.jpg')], online: true, on: true, asked: 0, downloads: [], big: 0, room: Infinity, native: false, packs: [], html: false, sizes: {}, inPack: [] });
  h.device.clear();
  resetPages();
  resetScoreTries();
  setServerProbe(null);
  setDeviceNetworkState(true);
});

describe('the pages of a gig on the device', () => {
  it('open with no signal in a new session, brought down once', async () => {
    expect(await keepPages('u', [{ songId: 's', chart }])).toBe(true);
    expect(await keepPages('u', [{ songId: 's', chart }])).toBe(true);
    expect(h.downloads).toEqual(['song-files/b/one.pdf', 'song-pages/b/s/x.jpg']);
    resetPages();
    h.online = false;
    expect(await keepPages('u', [{ songId: 's', chart }])).toBe(false);
    expect(heldPaper('u', chart, 's')?.pages).toHaveLength(1);
    expect((await pageFile('u', 'sb://song-pages/b/s/x.jpg'))?.size).toBeGreaterThan(0);
    expect((await pageFile('u', chart, 's'))?.size).toBeGreaterThan(0);
  });
  it('a page taken out leaves the device', async () => {
    await keepPages('u', [{ songId: 's', chart }]);
    h.rows = [row('b/s/y.jpg')];
    await keepPages('u', [{ songId: 's', chart }]);
    expect([...h.device.keys()].filter((k) => k.includes('/s/'))).toEqual(['bw:u:b:score_page:sb://song-pages/b/s/y.jpg']);
  });
  // Over 5 MB the first file wasn't kept, and the gig was said to be ready (12-26).
  it.each([7, 20])('a first file of %i MB is kept with the gig like any other page, and brought down once', async (mb) => {
    h.rows = [];
    h.big = mb * MB;
    const songs = [{ songId: 's', chart }];
    expect(await pagesMissing('u', songs)).toEqual([chart]);
    expect(await keepPages('u', songs)).toBe(true);
    expect(await keepPages('u', songs)).toBe(true);
    expect(h.downloads).toHaveLength(1);
    expect(await pagesMissing('u', songs)).toEqual([]);
    h.online = false;
    expect((await pageFile('u', chart, 's'))?.size).toBe(mb * MB);
  });
  it('one only looked at, over 5 MB, opens and takes no room', async () => {
    h.rows = [];
    h.big = 7 * MB;
    expect((await pageFile('u', chart))?.size).toBe(7 * MB);
    expect([...h.device.keys()]).toEqual([]);
  });
  it('the device is full: not said to be here, and nothing broken in its place', async () => {
    h.rows = [];
    h.big = 20 * MB;
    h.room = 10 * MB;
    expect(await keepPages('u', [{ songId: 's', chart }])).toBe(false);
    expect(await pagesMissing('u', [{ songId: 's', chart }])).toEqual([chart]);
    expect([...h.device.keys()]).toEqual([]);
  });
  it('full of scores of gigs gone by: those go, the ones of a gig kept here stay', async () => {
    h.rows = [];
    h.big = 20 * MB;
    h.room = 50 * MB;
    const at = (n: string) => `bw:u:b:score_page:sb://song-files/b/${n}.pdf`;
    h.device.set(at('past'), new ArrayBuffer(20 * MB));
    h.device.set(at('sunday'), new ArrayBuffer(20 * MB));
    h.packs = [{ songs: [{ songId: 'x', score: 'sb://song-files/b/sunday.pdf' }] }];
    expect(await keepPages('u', [{ songId: 's', chart }])).toBe(true);
    expect([...h.device.keys()].sort()).toEqual([at('one'), at('sunday')]);
  });
  it('on a phone the pack keeps the song’s own file; one from the band’s files, or an older link, is kept here', async () => {
    h.native = true;
    h.rows = [];
    const from = 'sb://band-files/b/real-book.pdf';
    const old = 'https://x.supabase.co/storage/v1/object/public/song-files/b/one.pdf';
    const songs = [{ songId: 's', chart }, { songId: 't', chart: from }, { songId: 'o', chart: old }];
    expect(await pagesMissing('u', songs)).toEqual([from, old]);
    await keepPages('u', [songs[0], songs[1]]);
    expect(h.downloads).toEqual(['band-files/b/real-book.pdf']);
    expect(await pagesMissing('u', [songs[0], songs[1]])).toEqual([]);
  });
  it('full, with the pages switched off since: the ones added for a gig kept here stay', async () => {
    h.native = true;
    await keepPages('u', [{ songId: 's', chart }]);
    h.packs = [{ songs: [{ songId: 's', score: chart }] }];
    resetPages();
    h.on = false;
    h.device.set('bw:u:b:score_page:sb://song-files/b/past.pdf', new ArrayBuffer(20 * MB));
    h.big = 20 * MB;
    h.room = 30 * MB;
    expect(await keepPages('u', [{ songId: 't', chart: 'sb://band-files/b/two.pdf' }])).toBe(true);
    expect([...h.device.keys()].filter((k) => k.includes(':score_page:')).sort()).toEqual(['bw:u:b:score_page:sb://band-files/b/two.pdf', 'bw:u:b:score_page:sb://song-pages/b/s/x.jpg']);
  });
  it('what is still to come of a gig’s scores, and how much it weighs', async () => {
    const two = 'sb://band-files/b/two.pdf';
    const songs = [{ songId: 's', chart }, { songId: 't', chart: two }];
    h.sizes = { [chart]: 7 * MB, 'sb://song-pages/b/s/x.jpg': MB };
    expect(await scoresToCome('u', songs)).toEqual({ bytes: 8 * MB, unknown: 1 });
    await keepPages('u', [songs[1]]);
    expect(await scoresToCome('u', songs)).toEqual({ bytes: 8 * MB, unknown: 0 });
    // On a phone the pack keeps the song's own file: counted until it is there.
    h.native = true;
    expect(await scoresToCome('u', songs)).toEqual({ bytes: 8 * MB, unknown: 0 });
    h.inPack = [chart];
    expect(await scoresToCome('u', songs)).toEqual({ bytes: MB, unknown: 0 });
  });
  it('a page added since: missing until it is here', async () => {
    const songs = [{ songId: 's', chart }];
    await keepPages('u', songs);
    h.device.delete('bw:u:b:score_page:sb://song-pages/b/s/x.jpg');
    resetPages();
    expect(await pagesMissing('u', songs)).toEqual(['sb://song-pages/b/s/x.jpg']);
  });
  it('a link to another site is no file of ours: nothing is asked for it', async () => {
    expect(await pagesMissing('u', [{ songId: 's', chart: 'https://example.com/one.pdf' }])).toEqual([]);
  });
  it('a hotel’s sign-in page is not a page of the song', async () => {
    h.html = true;
    expect(await pageFile('u', chart)).toBeNull();
    expect(h.device.size).toBe(0);
  });
  it('without 336 nothing is asked, and the first file opens', async () => {
    h.on = false;
    expect((await pageFile('u', chart))?.size).toBeGreaterThan(0);
    await keepPages('u', [{ songId: 's', chart }]);
    expect(h.asked).toBe(0);
  });
  it('leave with the band', async () => {
    await keepPages('u', [{ songId: 's', chart }]);
    await dropScores('u');
    expect([...h.device.keys()]).toEqual([]);
  });
  it('an old link to the same storage says its band; another site has none', () => {
    expect(bandOfRef('https://x.supabase.co/storage/v1/object/public/song-files/b/one.pdf')).toBe('b');
    expect(bandOfRef('https://example.com/one.pdf')).toBeNull();
  });
});
