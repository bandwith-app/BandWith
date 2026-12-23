// @vitest-environment jsdom
// Dec 23 (partner): "Ready to Learning offline blocks the app". Changes to a song
// of the band wait on the phone, and go field by field over the song as it is then.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  row: null as Record<string, any> | null,
  writes: [] as Record<string, any>[],
  /** 'ok' | 'down' | 'hung' | 'refused' */
  net: 'ok' as string,
  /** Runs once right before the next write lands. */
  before: null as null | (() => void),
  /** Runs before a read answers. */
  onRead: null as null | (() => Promise<void>),
}));

vi.mock('@/lib/supabase', () => {
  const answer = async (fn: () => { data: any; error: any }) => {
    if (db.net === 'down') return { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    if (db.net === 'hung') return new Promise<never>(() => {});
    return fn();
  };
  const from = () => {
    const eqs: [string, unknown][] = [];
    let fields: Record<string, any> | null = null;
    const run = () =>
      answer(() => {
        if (!fields) return { data: db.row ? { ...db.row } : null, error: null };
        if (db.net === 'refused') return { data: [], error: null };
        const go = db.before;
        db.before = null;
        go?.();
        if (!db.row || eqs.some(([k, v]) => (db.row![k] ?? null) !== v)) return { data: [], error: null };
        db.writes.push(fields);
        db.row = { ...db.row, ...fields, updated_at: `t${db.writes.length + 1}` };
        return { data: [{ ...db.row }], error: null };
      });
    const chain: any = {
      select: () => chain,
      update: (f: Record<string, any>) => ((fields = f), chain),
      eq: (k: string, v: unknown) => (eqs.push([k, v]), chain),
      is: (k: string, v: unknown) => (eqs.push([k, v]), chain),
      maybeSingle: async () => {
        await db.onRead?.();
        return run();
      },
      single: async () => {
        const r = await run();
        return Array.isArray(r.data) ? (r.data.length ? { data: r.data[0], error: r.error } : { data: null, error: { code: 'PGRST116', message: '0 rows' } }) : r;
      },
      then: (yes: any, no: any) => run().then(yes, no),
    };
    return chain;
  };
  return {
    isDemoMode: false,
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
    getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  };
});
vi.mock('@/lib/services/notifications', () => ({ notifySongAdded: vi.fn() }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/events', () => ({}));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => ({ error: null })) }));

type Q = typeof import('../syncQueue');
type R = typeof import('../repertoireQueue');
type D = typeof import('@/lib/songDraft');
let q: Q;
let r: R;
let d: D;

const SONG = {
  id: 'song-a', band_id: 'band-1', title: 'Harlem Nocturne', artist: 'Trad.', status: 'ready', key: 'Gm', bpm: 90,
  lyrics: 'Late lights on Lenox', notes: 'Slow start', genre: null, duration_seconds: 200, updated_at: 't1', line_timing: null,
};
const queued = () => JSON.parse(localStorage.getItem('bw:offline_queue:me') || '[]') as { type: string; payload: any }[];
const refused = () => JSON.parse(localStorage.getItem('bw:live_refused:me') || '[]') as any[];
const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

/** Saves `change` on `song` the way the editor does. */
const save = async (change: Record<string, unknown>, song: any = SONG) => {
  const { saveSongDraft } = await import('@/lib/songDraftSave');
  const loaded = d.asEdited(song);
  const draft = { ...d.draftOf(loaded), ...change } as any;
  return r.saveSongEditOrQueue({ loaded, draft, owner: 'me', chordsLabel: 'Chords', send: () => saveSongDraft(loaded, draft, 'Chords', d.asEdited) });
};
/** The song as the phone shows it now. */
const shown = async () => r.songsWithEdits([{ ...db.row } as any], (await r.pendingRepertoire('band-1', 'me')).edits)[0];

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.assign(db, { row: { ...SONG }, writes: [], net: 'ok', before: null, onRead: null });
  setOnline(true);
  q = await import('../syncQueue');
  r = await import('../repertoireQueue');
  d = await import('@/lib/songDraft');
  q.setOfflineQueueUser('me');
});
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

describe('a song changed with no signal', () => {
  it('waits on the phone, shows the new values, and is sent once', async () => {
    setOnline(false);
    expect(await save({ status: 'learning', key: 'Am' })).toEqual({ queued: true });
    expect(db.writes).toEqual([]);
    expect(await shown()).toMatchObject({ status: 'learning', key: 'Am', title: SONG.title });
    expect((await r.pendingRepertoire('band-1', 'me')).waiting.has('song-a')).toBe(true);
    setOnline(true);
    await q.processSyncQueue();
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ status: 'learning', key: 'Am' });
    expect(db.writes).toHaveLength(2); // the fields, then the status
    expect(queued()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it('two changes make one, the last value wins, one put back is put back', async () => {
    setOnline(false);
    await save({ status: 'learning', bpm: '96' });
    const now = await shown();
    await save({ status: 'ready', key: 'Am' }, now);
    expect(queued()).toHaveLength(1);
    setOnline(true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ status: 'ready', key: 'Am', bpm: 96 });
    expect(queued()).toEqual([]);
  });

  it('a bandmate changed another field meanwhile: theirs stays', async () => {
    setOnline(false);
    await save({ key: 'Am' });
    Object.assign(db.row!, { title: 'Harlem Nocturne (live)', updated_at: 'theirs' });
    setOnline(true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Am', title: 'Harlem Nocturne (live)' });
  });

  it('the same field changed by both is never written over: kept as not saved, then Use mine', async () => {
    setOnline(false);
    await save({ key: 'Am', bpm: '96' });
    Object.assign(db.row!, { key: 'Bbm', updated_at: 'theirs' });
    setOnline(true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Bbm', bpm: 90 });
    expect(queued()).toEqual([]);
    expect(refused()).toHaveLength(1);
    expect(refused()[0]).toMatchObject({ what: 'songEdit', reason: 'changed', title: 'Harlem Nocturne' });
    expect(refused()[0].words).toContain('Key: Am');
    await r.queueRefusedAgain(refused()[0].mutation, 'me', true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Am', bpm: 96 });
  });

  it('someone saves between the read and the write: looked at again', async () => {
    setOnline(false);
    await save({ key: 'Am' });
    setOnline(true);
    db.before = () => Object.assign(db.row!, { artist: 'Earle Hagen', updated_at: 'theirs' });
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Am', artist: 'Earle Hagen' });
  });

  it('no longer allowed, or the song gone: in the not-saved list, not tried for ever', async () => {
    setOnline(false);
    await save({ status: 'learning' });
    setOnline(true);
    db.net = 'refused';
    await q.processSyncQueue();
    expect(refused()).toHaveLength(1);
    expect(refused()[0].reason).toBeUndefined();
    expect(queued()).toEqual([]);
  });

  it('still no network at the next try: it goes on waiting', async () => {
    setOnline(false);
    await save({ status: 'learning' });
    setOnline(true);
    db.net = 'down';
    for (let i = 0; i < 7; i++) await q.processSyncQueue(undefined, { force: true });
    expect(queued()).toHaveLength(1);
    expect(refused()).toEqual([]);
  });

  it('songs with no change waiting show as they are', () => {
    const other = { ...SONG, id: 'song-b' } as any;
    expect(r.songsWithEdits([other], {})[0]).toBe(other);
  });
});

describe('review of Dec 23', () => {
  it('what the server stores a little differently is still mine: a space after the title, a Spotify share link', async () => {
    vi.useFakeTimers();
    db.net = 'hung';
    const change = { title: 'Harlem Nocturne (live) ', spotify: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc123' };
    const saving = save(change);
    await vi.advanceTimersByTimeAsync(r.SEND_CUTOFF_MS + 50);
    expect(await saving).toEqual({ queued: true, timedOut: true });
    vi.useRealTimers();
    Object.assign(db.row!, { title: 'Harlem Nocturne (live)', spotify_id: '4uLU6hMCjMI75M1A2tKUQC', updated_at: 'late' });
    db.net = 'ok';
    await q.processSyncQueue(undefined, { force: true });
    expect(refused()).toEqual([]);
    expect(db.writes).toEqual([]);
  });

  it('changed again while its older copy is being refused: nothing is lost, "Not saved" has both', async () => {
    setOnline(false);
    await save({ key: 'Am' });
    Object.assign(db.row!, { key: 'Bbm', updated_at: 'theirs' });
    const now = await shown();
    setOnline(true);
    const read = db.onRead;
    db.onRead = async () => {
      db.onRead = read;
      setOnline(false);
      await save({ bandNotes: 'Slow start, sax solo' }, { ...now, key: 'Am' });
      setOnline(true);
    };
    await q.processSyncQueue(undefined, { force: true });
    await q.processSyncQueue(undefined, { force: true });
    expect(queued()).toEqual([]);
    expect(refused()).toHaveLength(1);
    expect(refused()[0].words).toContain('Key: Am');
    expect(refused()[0].words).toContain('sax solo');
  });

  /** Refused for the key, with a note added meanwhile that still waits. */
  const refusedWithNewer = async () => {
    setOnline(false);
    await save({ key: 'Am' });
    Object.assign(db.row!, { key: 'Bbm', updated_at: 'theirs' });
    const now = await shown();
    setOnline(true);
    db.onRead = async () => {
      db.onRead = null;
      setOnline(false);
      await save({ bandNotes: 'NEW' }, { ...now, key: 'Am' });
      setOnline(true);
    };
    await q.processSyncQueue(undefined, { force: true });
    expect(queued()).toHaveLength(1);
    expect(refused()).toHaveLength(1);
  };

  it('refused, then sent after all: no longer "Not saved"', async () => {
    await refusedWithNewer();
    Object.assign(db.row!, { key: 'Gm', updated_at: 'back' });
    await q.processSyncQueue(undefined, { force: true });
    expect(db.row).toMatchObject({ key: 'Am', notes: 'NEW' });
    expect(refused()).toEqual([]);
  });

  it('Use mine while the newer one waits: once is enough', async () => {
    await refusedWithNewer();
    await r.queueRefusedAgain(refused()[0].mutation, 'me', true);
    await q.processSyncQueue(undefined, { force: true });
    expect(db.row).toMatchObject({ key: 'Am', notes: 'NEW' });
    expect(queued()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it('Use mine covers the field shown, not one a bandmate changed later', async () => {
    setOnline(false);
    await save({ key: 'Am' });
    Object.assign(db.row!, { key: 'Bbm', updated_at: 'theirs' });
    setOnline(true);
    await q.processSyncQueue();
    const mine = refused()[0].mutation;
    localStorage.removeItem('bw:live_refused:me');
    setOnline(false);
    await r.queueRefusedAgain(mine, 'me', true);
    await save({ bpm: '96' }, await shown());
    Object.assign(db.row!, { bpm: 120, updated_at: 'theirs2' });
    setOnline(true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Bbm', bpm: 120 });
    expect(refused()).toHaveLength(1);
  });

  it('times from a file with no BPM: said at once, not after days in the queue', async () => {
    setOnline(false);
    db.row = { ...SONG, bpm: null };
    await expect(save({ lineTimes: { lines: [] } as never }, { ...SONG, bpm: null })).rejects.toThrow('Write the BPM');
    expect(queued()).toEqual([]);
  });

  it('online with no answer is never said as "you’re offline"', () => {
    const say = (k: string) => k;
    expect(r.keptOnPhoneText(say, false)).toContain('No answer from the server');
    setOnline(false);
    expect(r.keptOnPhoneText(say, false)).toContain('back online');
  });
});

describe('a change kept by another version of the app', () => {
  it('without some of the fields: shown and sent with the ones it has, never a broken screen', async () => {
    setOnline(false);
    await q.enqueueMutation('edit_song', { songId: 'song-a', bandId: 'band-1', title: SONG.title, base: { key: 'Gm' }, draft: { key: 'Am' }, mine: [{}] }, undefined, { owner: 'me' });
    expect(await shown()).toMatchObject({ key: 'Am', title: SONG.title, status: 'ready' });
    setOnline(true);
    await q.processSyncQueue();
    expect(db.row).toMatchObject({ key: 'Am', title: SONG.title, bpm: 90, status: 'ready' });
    expect(queued()).toEqual([]);
  });
});

describe('a phone that says it is online', () => {
  it('no answer in 4 s: kept on the phone, never a stuck screen', async () => {
    vi.useFakeTimers();
    db.net = 'hung';
    const saving = save({ key: 'Am' });
    await vi.advanceTimersByTimeAsync(r.SEND_CUTOFF_MS + 50);
    expect(await saving).toEqual({ queued: true, timedOut: true });
    vi.useRealTimers();
    // It had landed after all: met again, nothing is written twice.
    Object.assign(db.row!, { key: 'Am', updated_at: 'late' });
    db.net = 'ok';
    await q.processSyncQueue(undefined, { force: true });
    expect(db.writes).toEqual([]);
    expect(queued()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it('a network error: kept; a real refusal: thrown, nothing kept', async () => {
    db.net = 'down';
    expect(await save({ key: 'Am' })).toEqual({ queued: true });
    localStorage.clear();
    db.net = 'refused';
    await expect(save({ key: 'Am' })).rejects.toThrow();
    expect(queued()).toEqual([]);
  });

  it('answered: saved now, nothing waits', async () => {
    const res = (await save({ key: 'Am' })) as any;
    expect(res.sent.saved.key).toBe('Am');
    expect(queued()).toEqual([]);
  });
});
