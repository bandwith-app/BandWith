import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  file: '<score-partwise><part id="P1"/></score-partwise>' as string | null,
  online: true,
  on: true,
  asked: 0,
  downloads: 0,
  wait: null as Promise<void> | null,
  hang: null as Promise<void> | null,
  missing: null as string | null,
  device: new Map<string, unknown>(),
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      select: () => ({
        in: async (_c: string, ids: string[]) => {
          h.asked++;
          await h.wait;
          return h.online ? { data: h.rows.filter((r) => ids.includes(r.song_id as string)), error: null } : { data: null, error: new Error('Failed to fetch') };
        },
      }),
    }),
    storage: {
      from: () => ({
        download: async (path: string) => {
          h.downloads++;
          await h.hang;
          return h.online && h.file && path !== h.missing ? { data: { arrayBuffer: async () => new TextEncoder().encode(h.file!).buffer }, error: null } : { data: null, error: new Error('x') };
        },
      }),
    },
  },
}));
vi.mock('@/lib/flags', () => ({ fetchBandFlags: async () => null, resolveFlag: () => h.on, useBandFlag: () => h.on }));
vi.mock('@/lib/offline/storage', () => ({
  MY_SPACE_KEY: 'my_space',
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => h.device.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown, ok: () => boolean = () => true) => ok() && !!h.device.set(k, v),
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));

import { setServerProbe, setDeviceNetworkState } from '@/lib/offline/networkState';
import { READ_SLOW_MS, resetReadDeadlineForTests } from '@/lib/readDeadline';
import { savedLiveSongs } from '@/lib/offline/keptLiveSetlist';
import { withScore } from '../stage';
import { keepRepertoireScores } from '../ahead';
import { dropScores, heldScore, keepScores, loadScores, resetScores, scoresSpace, scoreText } from '../store';

const row = (path: string) => ({ song_id: 's1', band_id: 'b', path, parts: [{ id: 'P1', name: 'Bass' }], form: null, song_score_players: [{ user_id: 'u', part_id: 'P1' }] });
const files = () => [...h.device.keys()].filter((k) => k.includes('score_file:'));

beforeEach(() => {
  Object.assign(h, { rows: [row('b/s1/one.mxl')], file: '<score-partwise><part id="P1"/></score-partwise>', online: true, on: true, wait: null, hang: null, missing: null, asked: 0, downloads: 0 });
  h.device.clear();
  resetScores();
  setServerProbe(null);
  setDeviceNetworkState(true);
  resetReadDeadlineForTests();
});

describe('the scores of a gig on the device', () => {
  it('are kept, and open with no signal in a new session', async () => {
    expect(await keepScores('u', 'b', ['s1', 's2'])).toBe(true);
    resetScores();
    h.online = false;
    expect(await scoreText('u', 'b/s1/one.mxl')).toBe(h.file);
    // Asked again and not answered: not complete, and nothing lost.
    expect(await keepScores('u', 'b', ['s1'])).toBe(false);
    expect(files()).toHaveLength(1);
  });
  it('are downloaded once, and a corrected one takes the place of the old', async () => {
    await keepScores('u', 'b', ['s1']);
    await keepScores('u', 'b', ['s1']);
    expect(h.downloads).toBe(1);
    h.rows = [row('b/s1/two.mxl')];
    expect(await keepScores('u', 'b', ['s1'])).toBe(true);
    expect(files()).toEqual(['bw:u:b:score_file:b/s1/two.mxl']);
  });
  it('are not complete while a file is missing', async () => {
    h.file = null;
    expect(await keepScores('u', 'b', ['s1'])).toBe(false);
  });
  it('corrected by an admin: the new one comes down at once, and until then the old one stays', async () => {
    await keepScores('u', 'b', ['s1']);
    h.rows = [row('b/s1/two.mxl')];
    const good = h.file;
    h.file = null;
    // The signal goes before the new file is here.
    expect(await loadScores('u', 'b', ['s1'])).toBe(false);
    expect(files()).toEqual(['bw:u:b:score_file:b/s1/one.mxl']);
    expect(h.device.get('bw:u:b:score:s1')).toMatchObject({ path: 'b/s1/one.mxl' });
    h.file = good;
    expect(await loadScores('u', 'b', ['s1'])).toBe(true);
    expect(files()).toEqual(['bw:u:b:score_file:b/s1/two.mxl']);
    expect(h.device.get('bw:u:b:score:s1')).toMatchObject({ path: 'b/s1/two.mxl' });
  });
  it('show from the device before a slow answer', async () => {
    await keepScores('u', 'b', ['s1']);
    resetScores();
    let answer = () => {};
    h.wait = new Promise<void>((r) => (answer = r));
    const done = loadScores('u', 'b', ['s1']);
    await vi.waitFor(() => expect(heldScore('u', 's1')?.path).toBe('b/s1/one.mxl'));
    answer();
    await done;
  });
  it('go with the band left, and with everything kept offline', async () => {
    await keepScores('u', 'b', ['s1']);
    await dropScores('u', ['b']);
    expect(files()).toHaveLength(1);
    await dropScores('u', ['other']);
    expect(h.device.size).toBe(0);
    resetScores();
    await keepScores('u', 'b', ['s1']);
    await dropScores('u');
    expect(h.device.size).toBe(0);
  });
  it('my own songs\' scores are no band\'s: they stay when the bands are looked over', async () => {
    h.device.set('bw:u:global:my_space', 'b');
    await keepScores('u', 'b', ['s1']);
    await dropScores('u', ['other']);
    expect(files()).toHaveLength(1);
    await dropScores('u'); // "Delete all"
    expect(files()).toHaveLength(0);
  });
  it('count in the space used, for this person only', async () => {
    expect(await scoresSpace('u')).toBe(0);
    await keepScores('u', 'b', ['s1']);
    h.device.set('bw:u:b:repertoire', { songs: [] });
    const row = JSON.stringify(heldScore('u', 's1')).length;
    expect(await scoresSpace('u')).toBe(h.file!.length + row);
    expect(await scoresSpace('someone')).toBe(0);
  });
  it('go when the score is removed', async () => {
    await keepScores('u', 'b', ['s1']);
    h.rows = [];
    resetScores();
    expect(await keepScores('u', 'b', ['s1'])).toBe(true);
    expect(h.device.size).toBe(0);
  });
  it('never keep a Wi-Fi sign-in page as a score, and try again', async () => {
    const good = h.file;
    h.file = '<html><body>Welcome to the venue’s Wi-Fi</body></html>';
    await expect(scoreText('u', 'b/s1/one.mxl')).rejects.toThrow('offline');
    expect(files()).toHaveLength(0);
    h.file = good;
    expect(await scoreText('u', 'b/s1/one.mxl')).toBe(good);
  });
  it('ask nothing while the feature is off', async () => {
    h.on = false;
    expect(await keepScores('u', 'b', ['s1'])).toBe(true);
    expect(h.asked + h.downloads).toBe(0);
  });
});

describe('no signal, and the file is not on this device', () => {
  it('the read ends at once, without asking for the file', async () => {
    setDeviceNetworkState(false);
    await expect(scoreText('u', 'b/s1/one.mxl')).rejects.toThrow('offline');
    expect(h.downloads).toBe(0);
    // Back: the next look has it.
    setDeviceNetworkState(true);
    expect(await scoreText('u', 'b/s1/one.mxl')).toBe(h.file);
  });
  it('one kept here opens all the same', async () => {
    await keepScores('u', 'b', ['s1']);
    resetScores();
    setDeviceNetworkState(false);
    expect(await scoreText('u', 'b/s1/one.mxl')).toBe(h.file);
  });
  it('a Wi-Fi with no internet behind it: a file that never comes is given up; a slow server is waited for', async () => {
    vi.useFakeTimers();
    try {
      let arrive = () => {};
      h.hang = new Promise<void>((r) => (arrive = r));
      let there = true;
      setServerProbe(async () => there);
      const slow = scoreText('u', 'b/s1/one.mxl');
      await vi.advanceTimersByTimeAsync(READ_SLOW_MS * 3);
      arrive();
      expect(await slow).toBe(h.file);
      resetScores();
      h.device.clear();
      h.hang = new Promise<void>(() => {});
      there = false;
      const never = expect(scoreText('u', 'b/s1/one.mxl')).rejects.toThrow('offline');
      await vi.advanceTimersByTimeAsync(READ_SLOW_MS + 100);
      await never;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the setlist changed after the gig was downloaded', () => {
  it('Live has the new order, and every song its score, with no signal', async () => {
    const song = (id: string) => ({ id, band_id: 'b', title: id, status: 'ready' });
    const at = (id: string, position: number) => ({ id: `r-${id}`, setlist_id: 'sl', song_id: id, position, set_number: 1, created_at: '' });
    const of = (id: string) => ({ ...row(`b/${id}/one.mxl`), song_id: id });
    h.rows = [of('s1'), of('s2'), of('s3')];
    // The gig, downloaded with two songs; then a third goes first, and the repertoire kept by itself has it.
    const pack = { setlistId: 'sl', savedAt: '2026-12-24T12:00:00Z', songs: ['s1', 's2'].map((songId) => ({ songId, title: songId, setNumber: 1 })) };
    await keepScores('u', 'b', ['s1', 's2']);
    h.device.set('bw:u:b:repertoire', { songs: ['s1', 's2', 's3'].map(song), setlists: [{ id: 'sl', band_id: 'b', name: 'Friday', rows: [at('s3', 1), at('s2', 2), at('s1', 3)] }], savedAt: Date.parse('2026-12-24T18:00:00Z') });
    expect(await keepRepertoireScores('u', 'b', () => true)).toBe(true);
    // A new session at the venue.
    resetScores();
    h.online = false;
    setDeviceNetworkState(false);
    const live = (await savedLiveSongs(pack, 'u', 'b', 'sl', '?'))!.songs;
    expect(live.map((s) => s.songId)).toEqual(['s3', 's2', 's1']);
    await loadScores('u', 'b', live.map((s) => s.songId!));
    const scores = new Map(live.flatMap((s) => { const x = heldScore('u', s.songId!); return x ? [[s.songId!, x] as const] : []; }));
    for (const s of live) {
      const { digital } = withScore(s, scores);
      expect(digital?.songId).toBe(s.songId);
      expect(digital?.players.u).toBe('P1');
      expect(await scoreText('u', digital!.path)).toBe(h.file);
    }
  });
});

describe('scores kept ahead', () => {
  const two = () => (h.rows = ['s1', 's2'].map((id) => ({ ...row(`b/${id}/one.mxl`), song_id: id })));
  it('stop as soon as they may not come down any more; the ones here count', async () => {
    two();
    expect(await keepScores('u', 'b', ['s1', 's2'], () => h.downloads < 1)).toBe(false);
    expect(h.downloads).toBe(1);
    expect(await keepScores('u', 'b', ['s1'], () => false)).toBe(true);
    expect(await keepScores('u', 'b', ['s1', 's2'], () => false)).toBe(false);
    expect(h.downloads).toBe(1);
  });
  it('a corrected one waits too, and the old one stays', async () => {
    await keepScores('u', 'b', ['s1']);
    h.rows = [row('b/s1/two.mxl')];
    expect(await keepScores('u', 'b', ['s1'], () => false)).toBe(false);
    expect(files()).toEqual(['bw:u:b:score_file:b/s1/one.mxl']);
    expect(h.downloads).toBe(1);
  });
  it('nothing comes back after "Delete all", though it was on its way', async () => {
    two();
    let arrive = () => {};
    h.hang = new Promise<void>((r) => (arrive = r));
    const going = keepScores('u', 'b', ['s1', 's2']);
    await vi.waitFor(() => expect(h.downloads).toBe(1));
    await dropScores('u');
    arrive();
    expect(await going).toBe(false);
    expect(h.device.size).toBe(0);
    expect(h.downloads).toBe(1);
  });
  it('looking after the bands I am in stops nothing of theirs', async () => {
    let arrive = () => {};
    h.hang = new Promise<void>((r) => (arrive = r));
    const going = keepScores('u', 'b', ['s1']);
    await vi.waitFor(() => expect(h.downloads).toBe(1));
    h.device.set('bw:u:left:score:x', {});
    await dropScores('u', ['b']);
    arrive();
    expect(await going).toBe(true);
    expect(files()).toHaveLength(1);
  });
  it('a score opened again after "Delete all" is kept again', async () => {
    await scoreText('u', 'b/s1/one.mxl');
    await dropScores('u');
    expect(files()).toHaveLength(0);
    await scoreText('u', 'b/s1/one.mxl');
    await vi.waitFor(() => expect(files()).toHaveLength(1));
  });
  it('a file that never ends, the server being there, is given up too', async () => {
    vi.useFakeTimers();
    try {
      h.hang = new Promise<void>(() => {});
      setServerProbe(async () => true);
      const never = expect(scoreText('u', 'b/s1/one.mxl')).rejects.toThrow('offline');
      await vi.advanceTimersByTimeAsync(61_000);
      await never;
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('a corrected one that does not come leaves the others coming', async () => {
    await keepScores('u', 'b', ['s1']);
    h.rows = [row('b/s1/two.mxl'), { ...row('b/s2/one.mxl'), song_id: 's2' }];
    h.missing = 'b/s1/two.mxl';
    expect(await keepScores('u', 'b', ['s1', 's2'])).toBe(false);
    expect(files().sort()).toEqual(['bw:u:b:score_file:b/s1/one.mxl', 'bw:u:b:score_file:b/s2/one.mxl']);
  });
  it('a line that stalls is waited for once, not for every song', async () => {
    vi.useFakeTimers();
    try {
      two();
      h.hang = new Promise<void>(() => {});
      setServerProbe(async () => true);
      const going = keepScores('u', 'b', ['s1', 's2']);
      await vi.advanceTimersByTimeAsync(61_000);
      expect(await going).toBe(false);
      expect(h.downloads).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it('the kept setlists: not looked at again for 3 hours, but at once with another song or after "Delete all"', async () => {
    two();
    const setlist = (...ids: string[]) => h.device.set('bw:v:b:repertoire', { songs: [], setlists: [{ id: 'sl', rows: ids.map((song_id) => ({ song_id })) }], savedAt: 1 });
    const look = async () => ((h.asked = 0), await keepRepertoireScores('v', 'b', () => true), h.asked);
    setlist('s1');
    expect(await look()).toBe(1);
    expect(await look()).toBe(0);
    setlist('s1', 's2');
    expect(await look()).toBe(1);
    expect(await look()).toBe(0);
    await dropScores('v');
    expect(await look()).toBe(1);
    expect(files()).toHaveLength(2);
    // A sign-out or a change of role takes every copy, and the repertoire is read again.
    h.device.clear();
    h.device.set('bw:v:b:repertoire', { songs: [], setlists: [{ id: 'sl', rows: [{ song_id: 's1' }, { song_id: 's2' }] }], savedAt: 2 });
    expect(await look()).toBe(1);
    expect(files()).toHaveLength(2);
    // The band left, and joined again: its scores went, the repertoire's copy did not.
    await dropScores('v', ['other']);
    expect(files()).toHaveLength(0);
    expect(await look()).toBe(1);
    expect(files()).toHaveLength(2);
    vi.useFakeTimers({ now: Date.now() + 4 * 60 * 60 * 1000, toFake: ['Date'] });
    expect(await look()).toBe(1);
    vi.useRealTimers();
  });
  it('a band left while its score is on its way: nothing of it stays', async () => {
    let arrive = () => {};
    h.hang = new Promise<void>((r) => (arrive = r));
    const going = keepScores('u', 'b', ['s1']);
    await vi.waitFor(() => expect(h.downloads).toBe(1));
    await dropScores('u', ['other']);
    arrive();
    expect(await going).toBe(false);
    expect(h.device.size).toBe(0);
  });
});
