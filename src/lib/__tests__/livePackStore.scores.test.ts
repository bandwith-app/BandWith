// @vitest-environment jsdom
/**
 * The scores of a gig (on paper, and digital) as its pack is brought up to date: what is said to be here is here, the
 * words come first, and nothing large comes down again and again. (Read by someone else, 12-26: seven lows.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  asked: [] as string[],
  pages: [] as Record<string, unknown>[],
  silent: false,
}));
vi.mock('@/lib/supabase', () => {
  const answer = (table: string, eq: unknown, refs: unknown[]) => {
    if (table === 'setlist_songs') return (h.setlists[String(eq)] ?? []).map((s, i) => ({ id: `${eq}-${i}`, song_id: s.songId, set_number: 1, position: i + 1, song: { title: s.songId, lyrics: `words of ${s.songId}`, chart_url: s.chart } }));
    if (table === 'song_scores') return h.scores.filter((r) => refs.includes(r.song_id));
    if (table === 'song_pages') return h.pages.filter((r) => refs.includes(r.chart_ref));
    if (table === 'events') return refs.map((id) => ({ id, status: 'confirmed' }));
    return [];
  };
  const from = (table: string) => {
    let eq: unknown;
    let refs: unknown[] = [];
    const q: Record<string, unknown> = { then: (ok: (r: unknown) => unknown) => (h.asked.push(table), Promise.resolve(h.silent ? { data: null, error: new Error('Failed to fetch') } : { data: answer(table, eq, refs), error: null }).then(ok)) };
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

import { askTonight, LIVE_PACK_CHANGED, packKey, readPack, refreshPack, resetLivePackMemory, runLivePackPrefetch } from '../livePackStore';
import { __resetAppFlagsForTest, __setAppFlagsForTest } from '../appFlags';
import { holdSound } from '../liveMode';
import { noteRoomMade } from '../deviceRoom';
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
  Object.assign(h, { setlists: {}, scores: [], size: {}, downloads: [], onDownload: null, room: Infinity, unreadable: '', asked: [], pages: [], silent: false });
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
  it('an entry that reads but is no gig needs nothing: room is made, the others keep theirs', async () => {
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }], 'sl-e2': [{ songId: 's2', chart: ref('two') }] };
    h.size = { [ref('one')]: 10 * MB, [ref('two')]: 10 * MB };
    h.room = 25 * MB;
    expect((await bring('e1'))?.partial).toBeFalsy();
    h.device.set(here('nobodys'), new ArrayBuffer(10 * MB));
    h.device.set(packKey('u1', 'b1', 'e0'), { v: 0, half: true });
    expect((await bring('e2'))?.partial).toBeFalsy();
    expect([here('one'), here('two'), here('nobodys')].map((k) => h.device.has(k))).toEqual([true, true, false]);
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
  it('asked by hand behind a run that fails: it is tried at once all the same', async () => {
    h.room = 10 * MB;
    const [, byHand] = await Promise.all([bring('e1', { byItself: true }), bring('e1')]);
    expect(byHand?.partial).toBe(true);
    expect(h.downloads).toHaveLength(2);
  });
  it('given up on a slow line, then the app is opened again: tried at once', async () => {
    h.onDownload = () => Promise.reject(new Error('given up'));
    await bring('e1', { byItself: true });
    h.onDownload = null;
    expect((await bring('e1', { byItself: true }))?.partial).toBe(true);
    expect(h.downloads).toHaveLength(1);
    await runLivePackPrefetch({ userId: 'u1', bandIds: ['b1'], events: [{ eventId: 'e1', bandId: 'b1', setlistId: 'sl-e1', date: inDays(1), eventType: 'gig', status: 'confirmed', row: gig('e1') } as never], online: true });
    expect(h.downloads).toHaveLength(2);
    expect((await readPack('u1', 'b1', 'e1'))?.partial).toBeFalsy();
  });
  it('no room, then something is removed: it waits no longer', async () => {
    h.room = 10 * MB;
    await bring('e1', { byItself: true });
    h.room = Infinity;
    expect((await bring('e1', { byItself: true }))?.partial).toBe(true);
    noteRoomMade();
    expect((await bring('e1', { byItself: true }))?.partial).toBeFalsy();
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

describe('the app in front all evening', () => {
  const MIN = 60_000;
  const score = (path: string) => ({ song_id: 's1', band_id: 'b1', path, parts: [], form: null, song_score_players: [] });
  const file = (p: string) => h.device.has(`bw:u1:b1:score_file:${p}`);
  const night = (over: Record<string, unknown> = {}) => ({ ...gig('e1'), event_date: '2026-12-26', start_time: '20:00', end_time: '23:00', ...over });
  const event = (row = night()) => ({ eventId: row.id, bandId: 'b1', setlistId: row.setlist_id, date: row.event_date, eventType: 'gig', status: 'confirmed', row }) as never;
  const ask = (...rows: ReturnType<typeof night>[]) => askTonight({ userId: 'u1', events: (rows.length ? rows : [night()]).map((r) => event(r)) });
  const at = (time: string) => vi.setSystemTime(new Date(`2026-12-26T${time}:00`));
  const reads = async (job: () => Promise<unknown>) => ((h.asked = []), await job(), h.asked);
  const ready = async () => !(await readPack('u1', 'b1', 'e1'))?.partial;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('18:00');
    __setAppFlagsForTest({ song_pages: true });
    localStorage.setItem('bw-flags:b1', JSON.stringify({ platform: {}, band: { digital_scores: true } }));
    h.setlists = { 'sl-e1': [{ songId: 's1', chart: ref('one') }] };
    expect((await bring('e1', { event: night() }))?.partial).toBeFalsy();
    h.downloads = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    __resetAppFlagsForTest(null);
  });

  it('asks every 10 minutes, with two small reads', async () => {
    expect(await reads(ask)).toEqual([]);
    at('18:11');
    expect((await reads(ask)).sort()).toEqual(['song_pages', 'song_scores']);
    vi.setSystemTime(Date.now() + 5 * MIN);
    expect(await reads(ask)).toEqual([]);
    vi.setSystemTime(Date.now() + 5 * MIN);
    expect(await reads(ask)).toHaveLength(2);
    expect(await ready()).toBe(true);
  });
  it('only from 6 hours before until the end, and only for a gig kept here', async () => {
    at('13:59');
    resetLivePackMemory();
    expect(await reads(ask)).toEqual([]);
    at('14:00');
    expect(await reads(ask)).toHaveLength(2);
    at('22:59');
    expect(await reads(ask)).toHaveLength(2);
    at('23:11');
    expect(await reads(ask)).toEqual([]);
    at('21:00');
    expect(await reads(() => ask(night({ id: 'e7', setlist_id: 'sl-e7' })))).toEqual([]);
  });
  it('a corrected score, an added one, pages added: they come', async () => {
    h.scores = [score('b1/s1/one.mxl')];
    at('18:11');
    await ask();
    expect([file('b1/s1/one.mxl'), await ready()]).toEqual([true, true]);
    h.scores = [score('b1/s1/two.mxl')];
    at('18:22');
    await ask();
    expect([file('b1/s1/one.mxl'), file('b1/s1/two.mxl'), await ready()]).toEqual([false, true, true]);
    h.pages = [{ song_id: 's1', band_id: 'b1', chart_ref: ref('one'), files: [{ path: 'b1/s1/more.jpg', name: 'more' }], pages: [], starts: [], updated_at: 't' }];
    at('18:33');
    await ask();
    expect(h.downloads).toContain('sb://song-pages/b1/s1/more.jpg');
    expect(await ready()).toBe(true);
  });
  it('the row is told at once that it isn’t ready, before the file is here', async () => {
    h.scores = [score('b1/s1/one.mxl')];
    let told: boolean | undefined;
    const row = () => void readPack('u1', 'b1', 'e1').then((p) => (told ??= !!p?.partial));
    window.addEventListener(LIVE_PACK_CHANGED, row);
    h.onDownload = () => new Promise((r) => setTimeout(r, 20)).then(() => expect(told).toBe(true));
    at('18:11');
    await ask();
    window.removeEventListener(LIVE_PACK_CHANGED, row);
    expect(told).toBe(true);
    expect(await ready()).toBe(true);
  });
  it('no answer: still ready, and nothing else is asked', async () => {
    h.silent = true;
    at('18:11');
    expect(await reads(ask)).toHaveLength(2);
    expect(await ready()).toBe(true);
  });
  it('"Wi-Fi only" on mobile data: it says not ready, brings nothing, and doesn’t go on trying', async () => {
    writeChoice('u1', { auto: true, events: [], wifiOnly: true });
    Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { type: 'cellular' }), configurable: true });
    h.scores = [score('b1/s1/one.mxl')];
    at('18:11');
    await ask();
    expect([h.downloads, await ready()]).toEqual([[], false]);
    at('18:22');
    expect(await reads(ask)).toHaveLength(2);
    Reflect.deleteProperty(navigator, 'connection');
    at('18:33');
    await ask();
    expect(await ready()).toBe(true);
  });
  it('never while something plays; what was coming then comes at the next pause', async () => {
    at('18:11');
    const stop = holdSound();
    expect(await reads(ask)).toEqual([]);
    stop();
    h.scores = [score('b1/s1/one.mxl')];
    h.setlists['sl-e1'].push({ songId: 's2', chart: ref('two') });
    let song: (() => void) | undefined;
    h.onDownload = () => void (song ??= holdSound());
    await ask();
    expect([h.downloads, await ready()]).toEqual([['sb://song-scores/b1/s1/one.mxl'], false]);
    song!();
    h.onDownload = null;
    at('18:12');
    await ask();
    expect([h.downloads.length, await ready()]).toEqual([2, true]);
  });
  it('one question at a time', async () => {
    at('18:11');
    expect(await reads(() => Promise.all([ask(), ask(), ask()]))).toHaveLength(2);
  });
});
