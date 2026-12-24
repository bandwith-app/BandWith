/** Review of the setlist from the website: what Undo keeps, what a failed save remembers, what the app already has. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, siteTitleKey, waitingSiteSetlist } from '@/lib/siteSetlist';

vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  const supabase = createDemoClient();
  return { supabase, getSafeUser: () => supabase.auth.getUser(), isDemoMode: true };
});

import { supabase } from '@/lib/supabase';
import { setDeviceAccount } from '@/lib/deviceAccount';
import * as songs from '@/lib/services/songs';
import { applySiteSetlist, previewSiteSetlist, siteUndoAlone, undoSiteSetlist } from '../siteSetlistApply';

type Row = Record<string, any>;
const db = () => supabase as any;
const rows = async (table: string, column: string, value: unknown) =>
  ((await db().from(table).select('*').eq(column, value)).data ?? []) as Row[];

let bandId = '';
const library = () => rows('songs', 'band_id', bandId);
const setlists = () => rows('setlists', 'band_id', bandId);
const song = async (title: string) => (await library()).find((s) => s.title === title)!;
const TITLES = ['Superstition', 'Valerie', 'Caffè Città', 'September'];
const faults = window as unknown as { __bwDemoReads?: Record<string, string> };

beforeEach(async () => {
  vi.restoreAllMocks();
  delete faults.__bwDemoReads;
  await supabase.auth.signOut();
  localStorage.clear();
  localStorage.setItem('bw-demo-session', '1');
  clearSiteSetlist();
  bandId = (await db().from('bands').select('*').eq('name', 'Velvet Static')).data[0].id;
  // A clean slate for the four titles: nothing of the list is in the repertoire.
  for (const title of TITLES) await db().from('songs').delete().eq('band_id', bandId).eq('title', title);
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
  await alone();
});
afterEach(() => delete faults.__bwDemoReads);

/** Only the signed-in person left as an active member. */
async function alone() {
  const me = (await supabase.auth.getUser()).data.user!.id;
  await (supabase as any).from('band_members').update({ is_active: false }).eq('band_id', bandId).neq('user_id', me);
}

async function added(options?: Parameters<typeof applySiteSetlist>[1]) {
  const res = await applySiteSetlist(bandId, options);
  if (!res.ok) throw res.error;
  return res;
}

describe('H1: Undo keeps what is in use', () => {
  it('a song put in another setlist since is kept', async () => {
    const res = await added();
    await songs.createSetlist({ id: 'other', band_id: bandId, name: 'Friday' } as never, [{ song_id: (await song('Valerie')).id as string, position: 1 }]);
    expect(await undoSiteSetlist(res, 'me')).toEqual({ error: null, keptSongs: 1, keptSetlist: false });
    expect((await library()).map((s) => s.title).filter((x) => TITLES.includes(x))).toEqual(['Valerie']);
  });

  it.each([
    ['lyrics', { lyrics: 'Words' }],
    ['a chart', { chart_url: 'https://example.com/c.pdf' }],
    ['a recording', { audio_url: 'https://example.com/a.mp3' }],
    ['a changed tempo', { bpm: 111 }],
    ['a status of its own', { status: 'ready' }],
  ])('a song with %s is kept', async (_, change) => {
    const res = await added();
    await db().from('songs').update(change).eq('id', (await song('September')).id);
    expect(await undoSiteSetlist(res, 'me')).toMatchObject({ error: null, keptSongs: 1 });
    expect((await song('September'))).toBeTruthy();
    expect(await song('Valerie')).toBeFalsy();
  });

  it('a song with something hanging on it (a personal note) is kept', async () => {
    const res = await added();
    await db().from('song_personal_notes').insert({ song_id: (await song('Valerie')).id, user_id: 'me', body: 'capo' });
    expect(await undoSiteSetlist(res, 'me')).toMatchObject({ keptSongs: 1 });
  });

  it('a setlist edited since is kept, with its songs', async () => {
    const res = await added();
    await db().from('setlists').update({ name: 'Ours now' }).eq('id', res.setlistId);
    expect(await undoSiteSetlist(res, 'me')).toEqual({ error: null, keptSongs: 4, keptSetlist: true });
    expect((await setlists()).some((s) => s.id === res.setlistId)).toBe(true);
  });

  it('a setlist on a gig or rehearsal is kept', async () => {
    const res = await added();
    const gig = (await rows('events', 'band_id', bandId))[0];
    await db().from('events').update({ setlist_id: res.setlistId }).eq('id', gig.id);
    expect(await undoSiteSetlist(res, 'me')).toMatchObject({ keptSetlist: true, keptSongs: 4 });
  });

  it('when what is in use can’t be read, nothing is deleted', async () => {
    const res = await added();
    const was = [(await library()).length, (await setlists()).length];
    faults.__bwDemoReads = { setlist_songs: 'fail' };
    const out = await undoSiteSetlist(res, 'me');
    expect(out.error).toBeTruthy();
    delete faults.__bwDemoReads;
    expect([(await library()).length, (await setlists()).length]).toEqual(was);
  });
});

describe('H2: what was taken off and typed is kept before anything is sent', () => {
  const options = () => ({
    include: new Set([siteTitleKey('September')]),
    own: new Map([[siteTitleKey('September'), { artist: 'EWF', lyrics: 'Lanterns on the pier', chordChart: { sections: [] } as never }]]),
  });

  it('even offline, and the later save honours them', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect((await applySiteSetlist(bandId, options())).ok).toBe(false);
    vi.restoreAllMocks();
    expect(waitingSiteSetlist()!.progress[bandId].include).toEqual([siteTitleKey('September')]);
    expect((await previewSiteSetlist(bandId, waitingSiteSetlist()!)).total).toBe(1);
    const res = await added();
    expect(res.keys).toHaveLength(1);
    expect(await song('September')).toMatchObject({ artist: 'EWF', lyrics: 'Lanterns on the pier', chord_chart: { sections: [] } });
  });
});

describe('M2: rows that fail leave no empty setlist behind', () => {
  it('the setlist just made is removed', async () => {
    const was = (await setlists()).length;
    vi.spyOn(songs, 'replaceSetlistSongs').mockResolvedValueOnce({ error: new Error('boom') });
    const res = await applySiteSetlist(bandId);
    expect(res).toMatchObject({ ok: false, songsAdded: true });
    expect((res as Row).emptyLeft).toBeUndefined();
    expect((await setlists()).length).toBe(was);
  });

  it('if that fails too it is named, and the retry fills it', async () => {
    const was = (await setlists()).length;
    vi.spyOn(songs, 'replaceSetlistSongs').mockResolvedValueOnce({ error: new Error('boom') });
    vi.spyOn(songs, 'deleteSetlist').mockResolvedValueOnce({ error: new Error('boom') });
    expect(await applySiteSetlist(bandId)).toMatchObject({ ok: false, emptyLeft: 'Spring Fair · Montclair' });
    await added();
    expect((await setlists()).length).toBe(was + 1);
  });
});

describe('M4: archived and suggested songs', () => {
  const seed = () => db().from('songs').insert([
    { band_id: bandId, title: 'Valerie', status: 'archived' },
    { band_id: bandId, title: 'September', status: 'suggested' },
  ]);

  it('are told apart from the ones in the repertoire', async () => {
    await seed();
    expect(await previewSiteSetlist(bandId, waitingSiteSetlist()!)).toMatchObject({ total: 4, added: 2, known: 0, archived: 1, suggested: 1 });
  });

  it('without a yes they stay as they are, in the setlist, never twice', async () => {
    await seed();
    await added();
    expect((await song('Valerie')).status).toBe('archived');
    expect((await song('September')).status).toBe('suggested');
    expect((await library()).filter((s) => s.title === 'Valerie')).toHaveLength(1);
  });

  it('with a yes the archived one is back as learning, and Undo archives it again', async () => {
    await seed();
    const res = await added({ restore: true });
    expect((await song('Valerie')).status).toBe('learning');
    expect((await song('September')).status).toBe('suggested');
    await undoSiteSetlist(res, 'me');
    expect((await song('Valerie')).status).toBe('archived');
  });
});

describe('L2: the same title by another artist', () => {
  it('is a second song when both artists are known', async () => {
    await db().from('songs').insert([{ band_id: bandId, title: 'Valerie', artist: 'The Zutons' }]);
    await added({ own: new Map([[siteTitleKey('Valerie'), { artist: 'Amy Winehouse' }]]) });
    expect((await library()).filter((s) => s.title === 'Valerie').map((s) => s.artist).sort()).toEqual(['Amy Winehouse', 'The Zutons']);
  });
});

describe('M7: guards', () => {
  it('another account coming in during the save stops it', async () => {
    setDeviceAccount('a');
    const real = songs.insertSongRows;
    vi.spyOn(songs, 'insertSongRows').mockImplementationOnce(async (...args) => {
      const out = await real(...args);
      setDeviceAccount('b');
      return out;
    });
    const was = (await setlists()).length;
    expect((await applySiteSetlist(bandId)).ok).toBe(false);
    expect((await setlists()).length).toBe(was);
    setDeviceAccount(undefined);
  });

  it('what was kept is remembered for the retry', async () => {
    vi.spyOn(songs, 'replaceSetlistSongs').mockResolvedValueOnce({ error: new Error('boom') });
    await applySiteSetlist(bandId, { include: new Set([siteTitleKey('September')]) });
    expect((await added()).keys).toEqual([siteTitleKey('September')]);
  });

  it('two calls at once make one save', async () => {
    const spy = vi.spyOn(songs, 'createSetlist');
    const [a, b] = await Promise.all([applySiteSetlist(bandId), applySiteSetlist(bandId)]);
    expect(a).toBe(b);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('Undo offline deletes nothing and says so', async () => {
    const res = await added();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const spy = vi.spyOn(songs, 'deleteSetlist');
    expect((await undoSiteSetlist(res, 'me')).error?.message).toBe('offline');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('N2: a teammate may have written on a song', () => {
  const together = () => db().from('band_members').update({ is_active: true }).eq('band_id', bandId);

  it('with another active member Undo removes the setlist only', async () => {
    const res = await added();
    await together();
    expect(await undoSiteSetlist(res, 'me')).toEqual({ error: null, keptSongs: 0, keptSetlist: false, songsStay: true });
    expect(await setlists()).not.toContainEqual(expect.objectContaining({ id: res.setlistId }));
    for (const title of TITLES) expect(await song(title)).toBeTruthy();
  });

  it('promised the songs go and the members cannot be read: nothing is touched, and it can be tried again', async () => {
    const res = await added();
    faults.__bwDemoReads = { band_members: 'fail' };
    expect(await undoSiteSetlist(res, 'me')).toMatchObject({ untouched: true, error: expect.anything() });
    delete faults.__bwDemoReads;
    expect(await setlists()).toContainEqual(expect.objectContaining({ id: res.setlistId }));
    for (const title of TITLES) expect(await song(title)).toBeTruthy();
    expect(await undoSiteSetlist(res, 'me')).toMatchObject({ error: null, keptSongs: 0 });
    for (const title of TITLES) expect(await song(title)).toBeFalsy();
  });

  it('a member whose active flag is empty is still a member', async () => {
    const me = (await supabase.auth.getUser()).data.user!.id;
    await db().from('band_members').update({ is_active: null }).eq('band_id', bandId).neq('user_id', me);
    expect(await siteUndoAlone(bandId)).toBe(false);
  });

  it('what was promised holds: told the songs stay, they stay', async () => {
    const res = await added();
    expect(await undoSiteSetlist(res, 'me', { keepSongs: true })).toMatchObject({ songsStay: true });
    for (const title of TITLES) expect(await song(title)).toBeTruthy();
  });

  it('says whether the person is alone', async () => {
    expect(await siteUndoAlone(bandId)).toBe(true);
    await together();
    expect(await siteUndoAlone(bandId)).toBe(false);
    faults.__bwDemoReads = { band_members: 'fail' };
    expect(await siteUndoAlone(bandId)).toBe(false);
  });
});

describe('N4: archived songs restored by a save that then failed', () => {
  const archive = async () => {
    await songs.createSong({ band_id: bandId, title: 'Valerie', status: 'archived' } as never);
    return (await song('Valerie')).id as string;
  };

  it('their ids are kept before anything is updated, the failure says it, the retry and Undo know them', async () => {
    const id = await archive();
    let keptFirst: string[] | undefined;
    const update = songs.updateSong;
    vi.spyOn(songs, 'updateSong').mockImplementationOnce((...args) => {
      keptFirst = waitingSiteSetlist()!.progress[bandId].restored;
      return update(...args);
    });
    vi.spyOn(songs, 'createSetlist').mockResolvedValueOnce({ data: null, error: new Error('down') });
    const failed = await applySiteSetlist(bandId, { restore: true });
    expect(keptFirst).toEqual([id]);
    expect(failed).toMatchObject({ ok: false, restored: 1 });

    const res = await added();
    expect(res.restoredIds).toEqual([id]);
    await undoSiteSetlist(res, 'me');
    expect((await song('Valerie')).status).toBe('archived');
  });

  it('one that could not be restored is not counted', async () => {
    await archive();
    vi.spyOn(songs, 'updateSong').mockResolvedValueOnce({ data: null, error: new Error('down') });
    expect(await applySiteSetlist(bandId, { restore: true })).not.toHaveProperty('restored');
  });
});

describe('N8: long id lists go in hundreds', () => {
  it('in Undo', async () => {
    const res = await added();
    const many = { ...res, createdIds: Array.from({ length: 250 }, (_, i) => `gone-${i}`) };
    const sizes: number[] = [];
    const from = db().from.bind(db());
    vi.spyOn(db(), 'from').mockImplementation((...args: unknown[]) => {
      const query = from(...args);
      const within = query.in.bind(query);
      query.in = (column: string, values: unknown[]) => {
        sizes.push(values.length);
        return within(column, values);
      };
      return query;
    });
    await undoSiteSetlist(many, 'me');
    expect(sizes.length).toBeGreaterThan(5);
    expect(Math.max(...sizes)).toBe(100);
  });
});
