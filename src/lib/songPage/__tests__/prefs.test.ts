/** Repertoire 2.0, block 7: how a person reads their songs follows them (331); what is the device's stays. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: new Map<string, unknown>(), error: null as unknown, writes: 0 }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: (_: string, uid: string) => ({ maybeSingle: async () => (db.error ? { data: null, error: db.error } : { data: db.rows.has(uid) ? { prefs: db.rows.get(uid) } : null, error: null }) }) }),
      upsert: async (row: { user_id: string; prefs: unknown }) => {
        db.writes += 1;
        db.rows.set(row.user_id, JSON.parse(JSON.stringify(row.prefs)));
        return { error: null };
      },
    }),
  },
}));

import { CHORDS_KEY, HABIT_KEY, keepGuitarChords, keepOpenedByHand, OPENS_KEY, openedByHand, REST_MS, SONG_PREFS, songPrefsChanged, startSongPrefs } from '../prefs';

const T0 = Date.parse('2027-01-02T20:00:00Z');
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let stop: () => void = () => {};
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  localStorage.clear();
  db.rows.clear();
  db.error = null;
  db.writes = 0;
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});
/** Another device: nothing of this one's. */
const device = (uid = 'me') => {
  stop();
  localStorage.clear();
  stop = startSongPrefs(uid);
};
const choose = (tab: string) => {
  localStorage.setItem(OPENS_KEY, tab);
  songPrefsChanged();
};

describe('how I read my songs', () => {
  it('chosen on the phone, there on the tablet', async () => {
    device();
    choose('structure');
    localStorage.setItem(CHORDS_KEY, 'off');
    await wait(REST_MS + 10);
    const told = vi.fn();
    device();
    window.addEventListener(SONG_PREFS, told, { once: true });
    await wait(10);
    expect(localStorage.getItem(OPENS_KEY)).toBe('structure');
    expect(localStorage.getItem(CHORDS_KEY)).toBe('off');
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('the last choice wins; a no said anywhere stays, and so does knowing the menus', async () => {
    device();
    localStorage.setItem(HABIT_KEY, JSON.stringify({ songs: {}, no: ['structure'] }));
    keepOpenedByHand(2);
    choose('lyrics');
    await wait(REST_MS + 10);
    const phone = Object.fromEntries(Object.entries(localStorage));
    device();
    await wait(60_000);
    localStorage.setItem(HABIT_KEY, JSON.stringify({ songs: {}, no: ['score'] }));
    choose('structure');
    await wait(REST_MS + 10);
    // The phone again, with what it had.
    stop();
    localStorage.clear();
    Object.entries(phone).forEach(([k, v]) => localStorage.setItem(k, v as string));
    stop = startSongPrefs('me');
    await wait(10);
    expect(localStorage.getItem(OPENS_KEY)).toBe('structure');
    expect(JSON.parse(localStorage.getItem(HABIT_KEY)!).no.sort()).toEqual(['score', 'structure']);
    expect(openedByHand()).toBe(2);
  });

  it('chosen before the account kept them: they go up, never over a choice made since', async () => {
    localStorage.setItem(OPENS_KEY, 'lyrics');
    stop = startSongPrefs('me');
    await wait(10);
    expect(db.rows.get('me')).toMatchObject({ opens: 'lyrics' });
    db.rows.set('me', { opens: 'structure', at: T0 });
    stop();
    localStorage.clear();
    localStorage.setItem(OPENS_KEY, 'lyrics');
    stop = startSongPrefs('me');
    await wait(10);
    expect(localStorage.getItem(OPENS_KEY)).toBe('structure');
  });

  it('nothing chosen: nothing written', async () => {
    device();
    await wait(REST_MS + 10);
    expect(db.writes).toBe(0);
  });

  it('no answer (before 331): this device goes on with its own', async () => {
    db.error = { code: 'PGRST205' };
    device();
    choose('structure');
    await wait(REST_MS + 10);
    expect(localStorage.getItem(OPENS_KEY)).toBe('structure');
    expect(db.writes).toBe(0);
  });

  it('"Guitar chords" goes with the person', async () => {
    device();
    await wait(10);
    keepGuitarChords(true);
    await wait(REST_MS + 10);
    expect(db.rows.get('me')).toMatchObject({ guitar: 'on' });
  });

  it('somebody else on this device starts with theirs, not mine; a song’s own key stays on the device', async () => {
    device();
    choose('structure');
    localStorage.setItem('bw-transpose:s1', '2');
    await wait(REST_MS + 10);
    expect(JSON.stringify(db.rows.get('me'))).not.toContain('transpose');
    stop();
    stop = startSongPrefs('other');
    await wait(10);
    expect(localStorage.getItem(OPENS_KEY)).toBeNull();
    expect(db.rows.has('other')).toBe(false);
    expect(localStorage.getItem('bw-transpose:s1')).toBe('2');
  });
});
