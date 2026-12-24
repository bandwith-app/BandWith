import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  file: '<score-partwise><part id="P1"/></score-partwise>' as string | null,
  online: true,
  on: true,
  asked: 0,
  downloads: 0,
  wait: null as Promise<void> | null,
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
        download: async () => {
          h.downloads++;
          return h.online && h.file ? { data: { arrayBuffer: async () => new TextEncoder().encode(h.file!).buffer }, error: null } : { data: null, error: new Error('x') };
        },
      }),
    },
  },
}));
vi.mock('@/lib/flags', () => ({ fetchBandFlags: async () => null, resolveFlag: () => h.on, useBandFlag: () => h.on }));
vi.mock('@/lib/offline/storage', () => ({
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => h.device.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => void h.device.set(k, v),
  removeOfflineItem: async (k: string) => void h.device.delete(k),
  listOfflineKeys: async (p: string) => [...h.device.keys()].filter((k) => k.startsWith(p)),
}));

import { dropScores, heldScore, keepScores, loadScores, resetScores, scoresSpace, scoreText } from '../store';

const row = (path: string) => ({ song_id: 's1', band_id: 'b', path, parts: [{ id: 'P1', name: 'Bass' }], form: null, song_score_players: [{ user_id: 'u', part_id: 'P1' }] });
const files = () => [...h.device.keys()].filter((k) => k.includes('score_file:'));

beforeEach(() => {
  Object.assign(h, { rows: [row('b/s1/one.mxl')], file: '<score-partwise><part id="P1"/></score-partwise>', online: true, on: true, wait: null, asked: 0, downloads: 0 });
  h.device.clear();
  resetScores();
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
