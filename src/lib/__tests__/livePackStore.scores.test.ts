// @vitest-environment jsdom
/**
 * The scores of a gig (on paper, and digital) as its pack is brought up to date: what is said to be here is here, the
 * words come first, and nothing large comes down again and again. (Read by someone else, 12-26: seven lows.)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const MB = 1024 * 1024;
const h = vi.hoisted(() => ({
  setlists: {} as Record<string, { songId: string; chart: string }[]>,
  scores: [] as Record<string, unknown>[],
  size: {} as Record<string, number>,
  downloads: [] as string[],
  onDownload: null as null | ((ref: string) => unknown),
  room: Infinity,
  device: new Map<string, unknown>(),
  unreadable: '',
}));
vi.mock('@/lib/supabase', () => {
  const answer = (table: string, eq: unknown, refs: unknown[]) => {
    if (table === 'setlist_songs') return (h.setlists[String(eq)] ?? []).map((s, i) => ({ id: `${eq}-${i}`, song_id: s.songId, set_number: 1, position: i + 1, song: { title: s.songId, lyrics: `words of ${s.songId}`, chart_url: s.chart } }));
    if (table === 'song_scores') return h.scores.filter((r) => refs.includes(r.song_id));
    if (table === 'events') return refs.map((id) => ({ id, status: 'confirmed' }));
    return [];
  };
  const from = (table: string) => {
    let eq: unknown;
    let refs: unknown[] = [];
    const q: Record<string, unknown> = { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: answer(table, eq, refs), error: null }).then(ok) };
    for (const k of ['select', 'order', 'limit', 'neq']) q[k] = () => q;
    q.eq = (_: string, v: unknown) => ((eq = v), q);
    q.in = (_: string, v: unknown[]) => ((refs = v), q);
    return q;
  };
  const storage = {
    from: (bucket: string) => ({
      download: async (path: string) => {
        const ref = `sb://${bucket}/${path}`;
        h.downloads.push(ref);
        await h.onDownload?.(ref);
        if (bucket === 'song-scores') return { data: { arrayBuffer: async () => new TextEncoder().encode('<score-partwise/>').buffer }, error: null };
        return { data: new Blob([new Uint8Array(h.size[ref] ?? 10)], { type: 'application/pdf' }), error: null };
      },
    }),
  };
  return { isDemoMode: false, supabase: { from, storage, rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) } };
});
vi.mock('@/lib/offline/storage', async (orig) => ({
  ...(await orig<object>()),
  getOfflineItem: async (k: string) => (k === h.unreadable ? null : (h.device.get(k) ?? null)),
  getOfflineItemStrict: async (k: string) => {
    if (k === h.unreadable) throw new Error('not read');
    return h.device.get(k) ?? null;
  },
  setOfflineItem: async (k: string, v: unknown, ok: () => boolean = () => true) => {
    const size = (x: unknown) => (x instanceof ArrayBuffer ? x.byteLength : 0);
    if (!ok() || [...h.device].reduce((n, [key, x]) => n + (key === k ? 0 : size(x)), size(v)) > h.room) return false;
    return !!h.device.set(k, v);
  },
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));
vi.mock('@/lib/livePackFiles', async (orig) => ({ ...(await orig<object>()), remoteFileSize: async (ref: string) => h.size[ref] ?? null }));
vi.mock('@/lib/stageBleNative', () => ({ stageBleAvailable: () => false, fetchStageKey: async () => null, forgetStageKeys: () => undefined }));
vi.mock('@/lib/livePackStatus', () => ({ reportPackStatus: async () => undefined, forgetPackStatus: async () => undefined, saveProfileChoice: async () => undefined }));

import { packKey, readPack, refreshPack, resetLivePackMemory, runLivePackPrefetch } from '../livePackStore';
import { writeChoice } from '../livePackConsent';
import { pagesMissing, resetPages, resetScoreTries } from '../pages/store';
import { loadScores, resetScores } from '../score/store';
import { __resetFlagCache } from '../flags';
import { setDeviceNetworkState, setServerProbe } from '../offline/networkState';

const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ref = (n: string) => `sb://band-files/b1/${n}.pdf`;
const gig = (id: string) => ({ id, band_id: 'b1', title: 'The Loft, Brooklyn', event_type: 'gig', status: 'confirmed', event_date: inDays(1), setlist_id: `sl-${id}` });
const bring = (id: string, over: Partial<Parameters<typeof refreshPack>[0]> = {}) => refreshPack({ userId: 'u1', event: gig(id), withFiles: true, ...over });
const here = (n: string) => `bw:u1:b1:score_page:${ref(n)}`;

beforeEach(() => {
  localStorage.clear();
  Object.assign(h, { setlists: {}, scores: [], size: {}, downloads: [], onDownload: null, room: Infinity, unreadable: '' });
  h.device.clear();
  resetLivePackMemory();
  resetPages();
  resetScoreTries();
  resetScores();
  __resetFlagCache();
  setServerProbe(null);
  setDeviceNetworkState(true);
  writeChoice('u1', { auto: true, events: [], wifiOnly: false });
});

describe('two gigs on a device with room for one', () => {
  it('neither takes away what the other has just brought down, and none is said to be here without its score', async () => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }], 'sl-e2': [{ songId: 's2', chart: ref('two') }] };
    h.size = { [ref('one')]: 20 * MB, [ref('two')]: 20 * MB };
    h.room = 30 * MB;
    const packs = await Promise.all([bring('e1'), bring('e2')]);
    expect(packs.filter((p) => p && !p.partial)).toHaveLength(1);
    for (const p of packs) expect((await pagesMissing('u1', p!.songs.map((s) => ({ songId: s.songId!, chart: s.score })))).length > 0).toBe(!!p!.partial);
  });
  it('one gone while the next came down: not complete', async () => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }, { songId: 's2', chart: ref('two') }] };
    h.onDownload = (r) => r === ref('two') && h.device.delete(here('one'));
    expect((await bring('e1'))?.partial).toBe(true);
  });
  it('a gig kept here that can’t be read now: nothing is taken away', async () => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }], 'sl-e2': [{ songId: 's2', chart: ref('two') }] };
    h.size = { [ref('one')]: 20 * MB, [ref('two')]: 20 * MB };
    h.room = 30 * MB;
    expect((await bring('e1'))?.partial).toBeFalsy();
    h.unreadable = packKey('u1', 'b1', 'e1');
    expect((await bring('e2'))?.partial).toBe(true);
    expect(h.device.has(here('one'))).toBe(true);
  });
});

describe('a score that can’t be kept', () => {
  beforeEach(() => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }] };
    h.size = { [ref('one')]: 20 * MB };
  });
  it('no room: it isn’t brought down again at every open, or when the signal is back; asked by hand it is', async () => {
    h.room = 10 * MB;
    for (let i = 0; i < 3; i++) await bring('e1', { byItself: true });
    window.dispatchEvent(new Event('online'));
    expect((await bring('e1', { byItself: true }))?.partial).toBe(true);
    expect(h.downloads).toHaveLength(1);
    resetScoreTries();
    h.room = Infinity;
    expect((await bring('e1'))?.partial).toBeFalsy();
  });
  it('waits longer each time', async () => {
    h.room = 10 * MB;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const after = async (min: number) => (vi.setSystemTime(Date.now() + min * 60_000), await bring('e1', { byItself: true }), h.downloads.length);
      expect([await after(0), await after(3), await after(3), await after(2)]).toEqual([1, 2, 2, 3]);
    } finally {
      vi.useRealTimers();
    }
  });
  it('the line stalls: the words are here already, the other scores aren’t waited for, and it is tried again when the signal is back', async () => {
    h.setlists['sl-e1'].push({ songId: 's2', chart: ref('two') });
    vi.useFakeTimers();
    try {
      setServerProbe(async () => true);
      h.onDownload = () => new Promise(() => {});
      const going = bring('e1', { byItself: true });
      await vi.advanceTimersByTimeAsync(1000);
      expect((await readPack('u1', 'b1', 'e1'))?.songs.map((s) => s.lyrics)).toEqual(['words of s1', 'words of s2']);
      expect((await readPack('u1', 'b1', 'e1'))?.partial).toBe(true);
      await vi.advanceTimersByTimeAsync(400_000);
      expect((await going)?.partial).toBe(true);
      expect(h.downloads).toEqual([ref('one')]);
      h.onDownload = null;
      window.dispatchEvent(new Event('online'));
      const next = bring('e1', { byItself: true });
      await vi.advanceTimersByTimeAsync(1000);
      expect((await next)?.partial).toBeFalsy();
    } finally {
      vi.useRealTimers();
    }
  });
  it('a gig whose words are here as they are isn’t called unfinished while it is looked at again', async () => {
    await bring('e1');
    const seen: unknown[] = [];
    h.device.delete(here('one'));
    h.onDownload = () => seen.push((h.device.get(packKey('u1', 'b1', 'e1')) as { partial?: boolean }).partial);
    await bring('e1');
    expect(seen).toEqual([undefined]);
  });
});

describe('in a browser, a gig only opened', () => {
  beforeEach(() => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('small') }, { songId: 's2', chart: ref('large') }, { songId: 's3', chart: ref('unsaid') }] };
    h.size = { [ref('small')]: 5 * MB, [ref('large')]: 7 * MB };
    writeChoice('u1', { auto: false, events: [], wifiOnly: false });
  });
  it('a score over 5 MB, or that doesn’t say, waits for the yes; the others come', async () => {
    const p = await bring('e1', { withFiles: false, byItself: true });
    expect(h.downloads).toEqual([ref('small')]);
    expect(p?.partial).toBe(true);
    writeChoice('u1', { auto: false, events: ['e1'], wifiOnly: false });
    expect((await bring('e1'))?.partial).toBeFalsy();
    expect(h.downloads).toEqual([ref('small'), ref('large'), ref('unsaid')]);
  });
});

describe('a digital score added or changed after the gig was ready', () => {
  const score = (path: string) => ({ song_id: 's1', band_id: 'b1', path, parts: [], form: null, song_score_players: [] });
  const open = () => runLivePackPrefetch({ userId: 'u1', bandIds: ['b1'], events: [{ eventId: 'e1', bandId: 'b1', setlistId: 'sl-e1', date: inDays(1), eventType: 'gig', status: 'confirmed', row: gig('e1') } as never], online: true });
  beforeEach(async () => {
    localStorage.setItem('bw-flags:b1', JSON.stringify({ platform: {}, band: { digital_scores: true } }));
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }] };
    expect((await bring('e1'))?.partial).toBeFalsy();
  });
  it('known here without its file: not ready', async () => {
    h.scores = [score('b1/s1/one.mxl')];
    await loadScores('u1', 'b1', ['s1']);
    expect((await readPack('u1', 'b1', 'e1'))?.partial).toBe(true);
  });
  it('switched off for the band: it doesn’t count', async () => {
    h.scores = [score('b1/s1/one.mxl')];
    await loadScores('u1', 'b1', ['s1']);
    localStorage.setItem('bw-flags:b1', JSON.stringify({ platform: {}, band: { digital_scores: false } }));
    expect((await readPack('u1', 'b1', 'e1'))?.partial).toBeFalsy();
  });
  it('the app opened again a minute later: it comes, then the corrected one too', async () => {
    const file = (p: string) => h.device.has(`bw:u1:b1:score_file:${p}`);
    h.scores = [score('b1/s1/one.mxl')];
    await open();
    expect(file('b1/s1/one.mxl')).toBe(true);
    expect((await readPack('u1', 'b1', 'e1'))?.partial).toBeFalsy();
    h.scores = [score('b1/s1/two.mxl')];
    await open();
    expect([file('b1/s1/one.mxl'), file('b1/s1/two.mxl')]).toEqual([false, true]);
  });
});
