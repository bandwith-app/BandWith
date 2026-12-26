import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], online: true, on: true, asked: 0, downloads: [] as string[], big: false, html: false, device: new Map<string, unknown>() }));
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
          return { data: new Blob([h.big ? new Uint8Array(6 * 1024 * 1024) : '%PDF-1.4'], { type: h.html ? 'text/html' : 'application/pdf' }), error: null };
        },
      }),
    },
  },
}));
vi.mock('@/lib/appFlags', () => ({ isFlagOn: () => h.on, useFlag: () => h.on }));
vi.mock('@/lib/livePackFiles', () => ({ packFilesAvailable: () => false }));
vi.mock('@/lib/offline/storage', () => ({
  MY_SPACE_KEY: 'my_space',
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => h.device.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown, ok: () => boolean = () => true) => ok() && !!h.device.set(k, v),
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));

import { setServerProbe, setDeviceNetworkState } from '@/lib/offline/networkState';
import { dropScores } from '@/lib/score/store';
import { bandOfRef, heldPaper, keepPages, pageFile, resetPages } from '../store';

const chart = 'sb://song-files/b/one.pdf';
const row = (path: string) => ({ song_id: 's', band_id: 'b', chart_ref: chart, files: [{ path, name: 'x' }], pages: [{ id: 'p', file: path, n: 1, w: 1, h: 1 }], starts: [], updated_at: 't' });

beforeEach(() => {
  Object.assign(h, { rows: [row('b/s/x.jpg')], online: true, on: true, asked: 0, downloads: [], big: false, html: false });
  h.device.clear();
  resetPages();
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
  it('a book is not kept by itself in a browser, nor brought down again to find out', async () => {
    h.rows = [];
    h.big = true;
    await keepPages('u', [{ songId: 's', chart }]);
    await keepPages('u', [{ songId: 's', chart }]);
    expect(h.downloads).toHaveLength(1);
    expect((await pageFile('u', chart))?.size).toBe(6 * 1024 * 1024);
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
    await dropScores('u', 'b');
    expect([...h.device.keys()]).toEqual([]);
  });
  it('an old link to the same storage says its band; another site has none', () => {
    expect(bandOfRef('https://x.supabase.co/storage/v1/object/public/song-files/b/one.pdf')).toBe('b');
    expect(bandOfRef('https://example.com/one.pdf')).toBeNull();
  });
});
