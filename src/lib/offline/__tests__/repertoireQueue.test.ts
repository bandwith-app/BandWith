// @vitest-environment jsdom
// Case 317: songs and setlists made with no signal (or a weak one) are kept on
// the phone with ids made there, and sent once when the signal is back.
import { lyricsHash, validLineTiming } from '@/lib/lineTiming';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createSong: vi.fn(),
  createSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(),
  notifySongAdded: vi.fn(),
  notifySetlistSaved: vi.fn(),
  order: [] as string[],
  updates: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  createSong: mocks.createSong,
  createSetlist: mocks.createSetlist,
  replaceSetlistSongs: mocks.replaceSetlistSongs,
}));
vi.mock('@/lib/services/notifications', () => ({ notifySongAdded: mocks.notifySongAdded }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: mocks.notifySetlistSaved }));
vi.mock('@/lib/services/events', () => ({}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
    from: () => ({
      update: (fields: Record<string, unknown>) => {
        mocks.updates.push(fields);
        const chain = { eq: () => chain, select: async () => ({ data: [{ id: 'x' }], error: null }) };
        return chain;
      },
    }),
  },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
  getSessionOfflineSafe: async () => ({ session: { user: { id: 'me' } } }),
}));

type Q = typeof import('../syncQueue');
type R = typeof import('../repertoireQueue');
let q: Q;
let r: R;

const USER = 'me';
const queued = () => JSON.parse(localStorage.getItem(`bw:offline_queue:${USER}`) || '[]') as { type: string; payload: any }[];
const refused = () => JSON.parse(localStorage.getItem(`bw:live_refused:${USER}`) || '[]') as any[];
const pg = (code: string, message = `pg ${code}`) => Object.assign(new Error(message), { code });
const offline = () => new TypeError('Failed to fetch');
const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  Object.values(mocks).forEach((m) => typeof m === 'function' && (m as any).mockReset());
  mocks.order.length = 0;
  mocks.createSong.mockImplementation(async (row: any) => {
    mocks.order.push(`song:${row.title}`);
    return { data: { ...row }, error: null };
  });
  mocks.createSetlist.mockImplementation(async (row: any) => {
    mocks.order.push(`setlist:${row.name}`);
    return { data: { ...row }, error: null };
  });
  mocks.replaceSetlistSongs.mockImplementation(async (id: string, songs: any[]) => {
    mocks.order.push(`songs:${id}:${songs.map((s) => s.song_id).join(',')}`);
    return { error: null, previous: [] };
  });
  mocks.notifySongAdded.mockResolvedValue({ error: null });
  mocks.notifySetlistSaved.mockResolvedValue(undefined);
  setOnline(true);
  q = await import('../syncQueue');
  r = await import('../repertoireQueue');
  q.setOfflineQueueUser(USER);
});
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

const song = (title: string) => ({ band_id: 'band-1', title, status: 'ready' as const, priority: 'medium' as const });

describe('317: a song added with no signal', () => {
  it('is kept on the phone with an id made there, shown as waiting, nothing sent', async () => {
    setOnline(false);
    const res = await r.createSongOrQueue(song('Brooklyn Bridge Blues'), { bandId: 'band-1', owner: USER });
    expect(mocks.createSong).not.toHaveBeenCalled();
    expect(res.queued?.title).toBe('Brooklyn Bridge Blues');
    expect(typeof res.queued?.id).toBe('string');
    const items = queued();
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe('create_song');
    expect(items[0].payload.row.id).toBe(res.queued?.id);
    const pending = await r.pendingRepertoire('band-1');
    expect(pending.songs.map((s) => s.title)).toEqual(['Brooklyn Bridge Blues']);
  });

  it('is sent once when the signal is back, with that id, and the band is told once', async () => {
    setOnline(false);
    const res = await r.createSongOrQueue(song('Brooklyn Bridge Blues'), { bandId: 'band-1', owner: USER });
    setOnline(true);
    await q.processSyncQueue();
    await q.processSyncQueue();
    expect(mocks.createSong).toHaveBeenCalledTimes(1);
    expect(mocks.createSong.mock.calls[0][0].id).toBe(res.queued?.id);
    expect(queued()).toEqual([]);
    expect(mocks.notifySongAdded).toHaveBeenCalledTimes(1);
  });

  it('a reply lost after the server saved it: the retry meets its id (23505) and counts as saved', async () => {
    setOnline(false);
    await r.createSongOrQueue(song('Hoboken Hustle'), { bandId: 'band-1', owner: USER });
    setOnline(true);
    mocks.createSong.mockResolvedValueOnce({ data: null, error: pg('23505', 'duplicate key value violates unique constraint "songs_pkey"') });
    const res = await q.processSyncQueue();
    expect(res.dropped).toBe(0);
    expect(queued()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it('a 23505 on another rule than its id (not its own row): not saved, listed, the band not told (review 12-21 #2)', async () => {
    setOnline(false);
    await r.createSongOrQueue(song('Twin Title'), { bandId: 'band-1', owner: USER });
    setOnline(true);
    mocks.notifySongAdded.mockClear();
    mocks.createSong.mockResolvedValueOnce({ data: null, error: pg('23505', 'duplicate key value violates unique constraint "songs_band_title_key"') });
    await q.processSyncQueue();
    expect(queued()).toEqual([]);
    expect(refused()[0]).toMatchObject({ kind: 'repertoire', what: 'song', title: 'Twin Title' });
    expect(mocks.notifySongAdded).not.toHaveBeenCalled();
  });

  it('a waiting new setlist reopened and saved again keeps no made-up row ids (review 12-21 #3)', async () => {
    setOnline(false);
    const list = await r.createSetlistOrQueue({ bandId: 'band-1', name: 'Jersey Night', owner: USER });
    await r.saveSetlistOrQueue({ setlistId: list.queued!.id, bandId: 'band-1', name: 'Jersey Night', songs: [{ song_id: 'song-a', set_number: 1 }], owner: USER });
    const pending = await r.pendingRepertoire('band-1', USER);
    const rows = (pending.setlists[0] as any).rows as { id?: string }[];
    expect(rows.every((x) => !x.id || !x.id.includes(':'))).toBe(true);
  });

  it('editing a waiting song: only the fields emptied are named to clear (a bandmate\'s others stay)', async () => {
    setOnline(false);
    const added = await r.createSongOrQueue({ ...song('Pier Lights'), key: 'G', lyrics: 'Line one' } as never, { bandId: 'band-1', owner: USER });
    await r.editQueuedSong(added.queued!.id, { title: 'Pier Lights', lyrics: 'Line one' } as never, USER);
    const p = queued()[0].payload;
    expect(p.cleared).toEqual(['key']);
    expect(p.row.key).toBeUndefined();
  });

  it('a waiting song timed by a .lrc, a word corrected: its times follow the lines', async () => {
    setOnline(false);
    const lyrics = 'Lanterns on the water\nHold the light';
    const line_timing = { v: 1, hash: lyricsHash(lyrics), at: [12, 40], mode: 'tap', from: 'lrc' };
    const added = await r.createSongOrQueue({ ...song('Paper Boats'), bpm: 60, lyrics, line_timing } as never, { bandId: 'band-1', owner: USER });
    const words = 'Lanterns on the river\nHold the light';
    await r.editQueuedSong(added.queued!.id, { title: 'Paper Boats', bpm: 60, lyrics: words } as never, USER);
    expect(validLineTiming(queued()[0].payload.row.line_timing, words)?.at).toEqual([12, 40]);
  });

  it('saved already (23505) and edited meanwhile: only the emptied field is cleared on the server', async () => {
    setOnline(false);
    const added = await r.createSongOrQueue({ ...song('Ferry Fog'), key: 'G', lyrics: '' } as never, { bandId: 'band-1', owner: USER });
    await r.editQueuedSong(added.queued!.id, { title: 'Ferry Fog', status: 'ready', key: '', lyrics: '  ' } as never, USER);
    setOnline(true);
    mocks.updates.length = 0;
    mocks.createSong.mockResolvedValueOnce({ data: null, error: pg('23505', 'duplicate key value violates unique constraint "songs_pkey"') });
    await q.processSyncQueue();
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].key).toBeNull();
    // Never had lyrics here: a bandmate's lyrics on the saved song stay.
    expect('lyrics' in mocks.updates[0]).toBe(false);
    expect(queued()).toEqual([]);
  });

  it('weak signal: no answer within 4 s, the song is kept on the phone', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mocks.createSong.mockImplementation(() => new Promise(() => {}));
    const p = r.createSongOrQueue(song('Lie-fi Lullaby'), { bandId: 'band-1', owner: USER });
    await vi.advanceTimersByTimeAsync(4100);
    const res = await p;
    expect(res.queued?.title).toBe('Lie-fi Lullaby');
    expect(res.timedOut).toBe(true);
    expect(queued()).toHaveLength(1);
  });

  it('a network error with signal shown: kept on the phone, not an error', async () => {
    mocks.createSong.mockResolvedValueOnce({ data: null, error: offline() });
    const res = await r.createSongOrQueue(song('Jersey Shore Shuffle'), { bandId: 'band-1', owner: USER });
    expect(res.error).toBeUndefined();
    expect(res.queued?.title).toBe('Jersey Shore Shuffle');
    expect(queued()).toHaveLength(1);
  });

  it('editing a waiting song changes the waiting copy: still one, sent once with the new words', async () => {
    setOnline(false);
    const res = await r.createSongOrQueue(song('Brooklyn Brige Blues'), { bandId: 'band-1', owner: USER });
    expect(await r.editQueuedSong(res.queued!.id, { ...song('Brooklyn Bridge Blues'), artist: 'The Ferries' })).toBe(true);
    expect(queued()).toHaveLength(1);
    setOnline(true);
    await q.processSyncQueue();
    expect(mocks.createSong).toHaveBeenCalledTimes(1);
    expect(mocks.createSong.mock.calls[0][0]).toMatchObject({ id: res.queued!.id, title: 'Brooklyn Bridge Blues', artist: 'The Ferries' });
  });
});

describe('317: setlists with no signal', () => {
  it('a new setlist with a waiting song is sent right after that song', async () => {
    setOnline(false);
    const list = await r.createSetlistOrQueue({ bandId: 'band-1', name: 'Asbury Park Friday', owner: USER });
    expect(list.queued?.name).toBe('Asbury Park Friday');
    const added = await r.createSongOrQueue(song('Boardwalk Blues'), { bandId: 'band-1', owner: USER });
    const saved = await r.saveSetlistOrQueue({
      setlistId: list.queued!.id,
      bandId: 'band-1',
      name: 'Asbury Park Friday',
      songs: [{ song_id: 'song-a', set_number: 1 }, { song_id: added.queued!.id, set_number: 1 }],
      owner: USER,
    });
    expect(saved.queued).toBe(true);
    // The setlist's songs went into its waiting create: one item for it.
    expect(queued().map((m) => m.type)).toEqual(['create_setlist', 'create_song']);
    setOnline(true);
    await q.processSyncQueue();
    expect(mocks.order).toEqual([
      'song:Boardwalk Blues',
      'setlist:Asbury Park Friday',
      `songs:${list.queued!.id}:song-a,${added.queued!.id}`,
    ]);
    expect(queued()).toEqual([]);
  });

  it('a waiting song the server refuses: the setlist goes without it, the song is kept as not saved', async () => {
    setOnline(false);
    const added = await r.createSongOrQueue(song('Refused Reel'), { bandId: 'band-1', owner: USER });
    const list = await r.createSetlistOrQueue({ bandId: 'band-1', name: 'Rooftop late', owner: USER });
    await r.saveSetlistOrQueue({
      setlistId: list.queued!.id, bandId: 'band-1', name: 'Rooftop late',
      songs: [{ song_id: added.queued!.id, set_number: 1 }, { song_id: 'song-a', set_number: 1 }], owner: USER,
    });
    setOnline(true);
    mocks.createSong.mockResolvedValue({ data: null, error: pg('42501', 'new row violates row-level security policy') });
    await q.processSyncQueue();
    expect(mocks.order).toEqual(['setlist:Rooftop late', `songs:${list.queued!.id}:song-a`]);
    expect(queued()).toEqual([]);
    const kept = refused();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ kind: 'repertoire', what: 'song', title: 'Refused Reel', bandId: 'band-1' });
  });

  it('an existing setlist saved offline is saved over what was loaded; met already saved, it counts as saved', async () => {
    setOnline(false);
    const expected = { name: 'Rooftop Session', songs: [{ id: 'row-1', song_id: 'song-a', set_number: 1 }] };
    const res = await r.saveSetlistOrQueue({
      setlistId: 'sl-a', bandId: 'band-1', name: 'Rooftop Session (late)',
      songs: [{ id: 'row-1', song_id: 'song-a', set_number: 1 }, { song_id: 'song-b', set_number: 1 }], expected, owner: USER,
    });
    expect(res.queued).toBe(true);
    expect(queued().map((m) => m.type)).toEqual(['save_setlist']);
    // Saved twice offline: the second replaces the first, over the same loaded setlist.
    await r.saveSetlistOrQueue({
      setlistId: 'sl-a', bandId: 'band-1', name: 'Rooftop Session (late)',
      songs: [{ song_id: 'song-b', set_number: 1 }, { id: 'row-1', song_id: 'song-a', set_number: 1 }], expected: { name: 'x', songs: [] }, owner: USER,
    });
    expect(queued()).toHaveLength(1);
    setOnline(true);
    // The first try reached the server before the reply was lost: it already is this.
    mocks.replaceSetlistSongs.mockResolvedValueOnce({
      error: null,
      conflict: { name: 'Rooftop Session (late)', songs: [{ id: 'row-9', song_id: 'song-b', set_number: 1 }, { id: 'row-1', song_id: 'song-a', set_number: 1 }] },
    });
    await q.processSyncQueue();
    expect(mocks.replaceSetlistSongs.mock.calls[0][2]).toMatchObject({ name: 'Rooftop Session (late)', expected });
    expect(queued()).toEqual([]);
    expect(refused()).toEqual([]);
  });

  it('someone else changed it meanwhile: not written over, kept as not saved with its words', async () => {
    setOnline(false);
    await r.saveSetlistOrQueue({
      setlistId: 'sl-a', bandId: 'band-1', name: 'Rooftop Session',
      songs: [{ song_id: 'song-b', set_number: 1, title: 'Jersey Shore Shuffle' }], expected: { name: 'Rooftop Session', songs: [{ song_id: 'song-a', set_number: 1 }] }, owner: USER,
    });
    setOnline(true);
    mocks.replaceSetlistSongs.mockResolvedValueOnce({ error: null, conflict: { name: 'Rooftop Session', songs: [{ song_id: 'song-c', set_number: 1 }] } });
    await q.processSyncQueue();
    expect(queued()).toEqual([]);
    expect(refused()[0]).toMatchObject({ kind: 'repertoire', what: 'setlist', title: 'Rooftop Session' });
    expect(refused()[0].words).toContain('Jersey Shore Shuffle');
  });

  // Final audit H3: a new setlist whose first send landed with no answer. The band may have worked on it
  // before this phone sends it again.
  describe('a new setlist sent again after a lost answer', () => {
    const s = (...ids: string[]) => ids.map((song_id) => ({ song_id, set_number: 1 }));
    type Stored = { name: string; songs: { song_id: string; set_number: number }[] };
    /** The server's setlist: `answerLost` = the next create or songs write lands, its reply doesn't. */
    let stored: Stored | null;
    let lose: 'create' | 'songs' | null;
    let writes: Stored[];
    beforeEach(() => {
      stored = null;
      lose = null;
      writes = [];
      mocks.createSetlist.mockImplementation(async (row: any) => {
        if (stored) return { data: null, error: pg('23505', 'duplicate key value violates unique constraint "setlists_pkey"') };
        stored = { name: row.name, songs: [] };
        if (lose === 'create') { lose = null; return { data: null, error: offline() }; }
        return { data: { ...row }, error: null };
      });
      mocks.replaceSetlistSongs.mockImplementation(async (_id: string, songs: any[], opts?: any) => {
        const plain = (x: any) => JSON.stringify([x.name, x.songs.map((y: any) => [y.song_id, y.set_number ?? 1])]);
        if (opts?.expected && plain(opts.expected) !== plain(stored)) return { error: null, conflict: stored };
        const previous = stored!.songs;
        stored = { name: opts?.name ?? stored!.name, songs: songs.map((x) => ({ song_id: x.song_id, set_number: x.set_number ?? 1 })) };
        writes.push(stored);
        if (lose === 'songs') { lose = null; return { error: offline() }; }
        return { error: null, previous };
      });
    });
    const make = async (name = 'Montclair Friday') => {
      setOnline(false);
      const list = await r.createSetlistOrQueue({ bandId: 'band-1', name, owner: USER });
      setOnline(true);
      return list.queued!.id;
    };
    const save = async (setlistId: string, name: string, songs: { song_id: string; set_number: number }[]) => {
      setOnline(false);
      const res = await r.saveSetlistOrQueue({ setlistId, bandId: 'band-1', name, songs, owner: USER });
      setOnline(true);
      expect(res.queued).toBe(true);
    };
    const send = () => q.processSyncQueue(undefined, { force: true });

    it('left empty here, filled by the band meanwhile: not touched, and it counts as saved', async () => {
      await make();
      lose = 'create';
      await send();
      expect(queued()).toHaveLength(1);
      stored = { name: 'Montclair Friday', songs: s('song-a', 'song-b') };
      await send();
      expect(stored.songs).toEqual(s('song-a', 'song-b'));
      expect(writes).toEqual([]);
      expect(queued()).toEqual([]);
      expect(refused()).toEqual([]);
    });

    it('songs added here too, filled by the band meanwhile: theirs stay, mine are kept as not saved', async () => {
      const id = await make();
      lose = 'create';
      await send();
      stored = { name: 'Montclair Friday', songs: s('song-a', 'song-b') };
      await save(id, 'Montclair Friday', [{ song_id: 'song-c', set_number: 1 }]);
      await send();
      expect(stored.songs).toEqual(s('song-a', 'song-b'));
      expect(queued()).toEqual([]);
      expect(refused()).toHaveLength(1);
      expect(refused()[0]).toMatchObject({ kind: 'repertoire', what: 'newSetlist', itemId: id, reason: 'changed' });
    });

    it('still empty on the server: the songs added here go in', async () => {
      const id = await make();
      lose = 'create';
      await send();
      await save(id, 'Montclair late', s('song-c'));
      await send();
      expect(stored).toEqual({ name: 'Montclair late', songs: s('song-c') });
      expect(queued()).toEqual([]);
      expect(refused()).toEqual([]);
      expect(mocks.notifySetlistSaved).toHaveBeenCalledTimes(1);
    });

    it('an earlier version of mine is there: the newer one goes over it', async () => {
      const id = await make();
      await save(id, 'Montclair Friday', s('song-a'));
      lose = 'songs';
      await send();
      expect(stored!.songs).toEqual(s('song-a'));
      await save(id, 'Montclair Friday', s('song-a', 'song-c'));
      await send();
      expect(stored!.songs).toEqual(s('song-a', 'song-c'));
      expect(refused()).toEqual([]);
    });

    it('all of it already there: saved, nothing written again, the band is told once', async () => {
      const id = await make();
      await save(id, 'Montclair Friday', s('song-a'));
      lose = 'songs';
      await send();
      expect(mocks.notifySetlistSaved).not.toHaveBeenCalled();
      await send();
      expect(writes).toHaveLength(1);
      expect(queued()).toEqual([]);
      expect(mocks.notifySetlistSaved).toHaveBeenCalledTimes(1);
    });

    it('still empty but renamed by someone: my songs go in, their name stays', async () => {
      const id = await make();
      lose = 'create';
      await send();
      stored = { name: 'Hoboken Friday', songs: [] };
      await save(id, 'Montclair Friday', s('song-c'));
      await send();
      expect(stored).toEqual({ name: 'Hoboken Friday', songs: s('song-c') });
      expect(refused()).toEqual([]);
    });

    it('a song refused after an earlier version was sent without it: still my version', async () => {
      setOnline(false);
      const added = await r.createSongOrQueue({ title: 'Refused Reel' } as never, { bandId: 'band-1', owner: USER });
      const id = await make();
      await save(id, 'Montclair Friday', [{ song_id: added.queued!.id, set_number: 1 }, { song_id: 'song-a', set_number: 1 }]);
      mocks.createSong.mockResolvedValue({ data: null, error: pg('42501', 'no') });
      lose = 'songs';
      await send();
      expect(stored!.songs).toEqual(s('song-a'));
      await save(id, 'Montclair Friday', [{ song_id: added.queued!.id, set_number: 1 }, { song_id: 'song-a', set_number: 1 }, { song_id: 'song-b', set_number: 1 }]);
      await send();
      expect(stored!.songs).toEqual(s('song-a', 'song-b'));
      expect(refused().filter((o) => o.what !== 'song')).toEqual([]);
    });
  });
});

describe('a gig’s setlist changed on its page', () => {
  it('sent later, it tells that gig’s lineup, not the whole band', async () => {
    setOnline(false);
    await r.saveSetlistOrQueue({ setlistId: 'sl-1', bandId: 'band-1', name: 'Rooftop setlist', keepName: true, eventId: 'g1', songs: [{ song_id: 'song-a', set_number: 1 }], owner: USER });
    setOnline(true);
    mocks.replaceSetlistSongs.mockResolvedValue({ previous: [], rows: [] });
    await q.processSyncQueue();
    expect(mocks.notifySetlistSaved).toHaveBeenCalledWith(expect.objectContaining({ setlistId: 'sl-1', eventId: 'g1' }));
  });
});

describe('the repertoire kept on this device (final review of 1.2.0)', () => {
  const load = async () => {
    const [kept, account] = [await import('../repertoire'), await import('../../deviceAccount')];
    account.setDeviceAccount(USER);
    await kept.keepRepertoire(USER, 'band-1', {
      savedAt: 1,
      songs: [{ id: 's1', title: 'Valerie' }, { id: 's2', title: 'Superstition' }],
      setlists: [{ id: 'sl', name: 'Hoboken Set', rows: [{ song_id: 's1', position: 1 }, { song_id: 's2', position: 2 }] }],
    } as never);
    return async () => {
      const now = await kept.readRepertoire(USER, 'band-1');
      return { songs: now!.songs.map((s) => s.title), order: now!.setlists.map((l) => (l.rows ?? []).map((x) => x.song_id)) };
    };
  };
  const save = () => r.saveSetlistOrQueue({ setlistId: 'sl', bandId: 'band-1', name: 'Rooftop', keepName: true, songs: [{ song_id: 's2', set_number: 1, title: 'Superstition' }, { song_id: 's1', set_number: 1, title: 'Valerie' }], owner: USER });

  it('a setlist and a song that waited are in it as soon as they are sent', async () => {
    const now = await load();
    setOnline(false);
    await save();
    await r.createSongOrQueue(song('Hoboken Hustle'), { bandId: 'band-1', owner: USER });
    expect(await now()).toEqual({ songs: ['Valerie', 'Superstition'], order: [['s1', 's2']] });
    setOnline(true);
    await q.processSyncQueue();
    expect(queued()).toEqual([]);
    expect(await now()).toEqual({ songs: ['Valerie', 'Superstition', 'Hoboken Hustle'], order: [['s2', 's1']] });
  });
  it('a setlist saved with a signal from the gig’s page too', async () => {
    const now = await load();
    expect((await save()).saved).toBeTruthy();
    await vi.waitFor(async () => expect((await now()).order).toEqual([['s2', 's1']]));
  });
});
