/**
 * A setlist from the website saved into a band, on the demo's in-memory
 * backend: the real services, songs deduped, safe to run again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, siteTitleKey, waitingSiteSetlist } from '@/lib/siteSetlist';

vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  const supabase = createDemoClient();
  return { supabase, getSafeUser: () => supabase.auth.getUser(), isDemoMode: true };
});

import { supabase } from '@/lib/supabase';
import * as songs from '@/lib/services/songs';
import { enqueueMutation, getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { applySiteSetlist, previewSiteSetlist, undoSiteSetlist } from '../siteSetlistApply';

type Row = Record<string, unknown>;
const rows = async (table: string, column: string, value: unknown) =>
  ((await (supabase as any).from(table).select('*').eq(column, value)).data ?? []) as Row[];

let bandId = '';
const library = () => rows('songs', 'band_id', bandId);
const setlists = () => rows('setlists', 'band_id', bandId);

beforeEach(async () => {
  vi.restoreAllMocks();
  // A fresh demo database for every test.
  await supabase.auth.signOut();
  localStorage.clear();
  localStorage.setItem('bw-demo-session', '1');
  clearSiteSetlist();
  bandId = (await (supabase as any).from('bands').select('*').eq('name', 'Velvet Static')).data[0].id;
  // The demo band plays some of the list already (Valerie, under its artist).
  if (!(await library()).some((s) => s.title === 'Valerie'))
    await (supabase as any).from('songs').insert([{ band_id: bandId, title: 'Valerie', artist: 'Amy Winehouse' }]);
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
  // Alone in the band, so Undo may take the songs too.
  const me = (await supabase.auth.getUser()).data.user!.id;
  await (supabase as any).from('band_members').update({ is_active: false }).eq('band_id', bandId).neq('user_id', me);
});

const before = async () => ({ songs: (await library()).length, setlists: (await setlists()).length });

describe('a setlist from the website, into a band', () => {
  it('says what is new and what is there already', async () => {
    const known = new Set((await library()).map((s) => siteTitleKey(String(s.title))));
    const preview = await previewSiteSetlist(bandId, waitingSiteSetlist()!);
    expect(preview.error).toBeUndefined();
    expect(preview.total).toBe(4);
    expect(preview.known).toBe(['Superstition', 'Valerie', 'Caffè Città', 'September'].filter((x) => known.has(siteTitleKey(x))).length);
    expect(preview.added).toBe(4 - preview.known);
  });

  it('adds only the new songs and makes the setlist in order, the encore as its own set', async () => {
    const was = await before();
    const preview = await previewSiteSetlist(bandId, waitingSiteSetlist()!);
    const valeries = async () => (await library()).filter((s) => s.title === 'Valerie').length;
    const had = await valeries();
    const res = await applySiteSetlist(bandId);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect((await library()).length).toBe(was.songs + preview.added);
    expect(await valeries()).toBe(had);
    expect((await setlists()).length).toBe(was.setlists + 1);
    const made = (await setlists()).find((s) => s.id === res.setlistId)!;
    expect(made.name).toBe('Spring Fair · Montclair');
    const entries = (await rows('setlist_songs', 'setlist_id', res.setlistId)).sort((a, b) => Number(a.position) - Number(b.position));
    const byId = new Map((await library()).map((s) => [s.id, s]));
    expect(entries.map((e) => [byId.get(e.song_id)!.title, e.set_number])).toEqual([
      ['Superstition', 1], ['Valerie', 1], ['Caffè Città', 1], ['September', 2],
    ]);
    expect(entries[0].notes).toBe('Count in 2');
    // Used: nothing waits any more.
    expect(waitingSiteSetlist()).toBeNull();
  });

  it('carries key, tempo, length and notes to the new songs', async () => {
    await (supabase as any).from('songs').delete().eq('band_id', bandId).eq('title', 'Superstition');
    await applySiteSetlist(bandId);
    expect((await library()).find((s) => s.title === 'Superstition')).toMatchObject({
      key: 'Eb', bpm: 95, duration_seconds: 225, notes: 'Count in 2',
    });
  });

  it('a save that fails half way says so, and again makes nothing twice', async () => {
    const was = await before();
    const preview = await previewSiteSetlist(bandId, waitingSiteSetlist()!);
    const spy = vi.spyOn(songs, 'replaceSetlistSongs').mockResolvedValueOnce({ error: new Error('boom') });
    const first = await applySiteSetlist(bandId);
    expect(first).toMatchObject({ ok: false, songsAdded: true });
    expect(waitingSiteSetlist()).not.toBeNull();
    spy.mockRestore();
    const second = await applySiteSetlist(bandId);
    expect(second.ok).toBe(true);
    expect((await library()).length).toBe(was.songs + preview.added);
    expect((await setlists()).length).toBe(was.setlists + 1);
    // Undo takes the songs of both tries.
    if (second.ok) expect(second.createdIds).toHaveLength(preview.added);
  });

  it('saved but the answer got lost: again leaves the setlist as the band has it now', async () => {
    const real = songs.replaceSetlistSongs;
    vi.spyOn(songs, 'replaceSetlistSongs').mockImplementationOnce(async (...args) => {
      await real(...args);
      return { error: new Error('Failed to fetch') };
    });
    vi.spyOn(songs, 'deleteSetlist').mockResolvedValueOnce({ error: new Error('Failed to fetch') } as never);
    const was = (await setlists()).length;
    const first = await applySiteSetlist(bandId);
    expect(first).toMatchObject({ ok: false });
    vi.restoreAllMocks();
    const made = (await setlists()).find((s) => s.name === 'Spring Fair · Montclair')!;
    const inIt = async () => (await rows('setlist_songs', 'setlist_id', made.id)).map((r) => r.song_id);
    // A bandmate takes a song off it meanwhile.
    const [gone] = await rows('setlist_songs', 'setlist_id', made.id);
    await (supabase as any).from('setlist_songs').delete().eq('id', gone.id);
    const now = await inIt();
    const second = await applySiteSetlist(bandId);
    expect(second).toMatchObject({ ok: true, setlistId: made.id });
    expect(await inIt()).toEqual(now);
    expect((await setlists()).length).toBe(was + 1);
    expect(waitingSiteSetlist()).toBeNull();
  });

  it('offline: nothing is written', async () => {
    const was = await before();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await applySiteSetlist(bandId)).toMatchObject({ ok: false, offline: true, songsAdded: false });
    vi.restoreAllMocks();
    expect(await before()).toEqual(was);
  });

  it('Undo removes only what was made now, and the list waits again', async () => {
    const was = await before();
    const res = await applySiteSetlist(bandId);
    if (!res.ok) throw new Error('not saved');
    expect(await undoSiteSetlist(res, 'me')).toEqual({ error: null, keptSongs: 0, keptSetlist: false });
    expect(await before()).toEqual(was);
    expect((await library()).some((s) => s.title === 'Valerie')).toBe(true);
    expect(waitingSiteSetlist()?.later).toContain('me');
  });

  it('only the songs kept in the onboarding, and what the person typed about them', async () => {
    const res = await applySiteSetlist(bandId, {
      include: new Set([siteTitleKey('September')]),
      own: new Map([[siteTitleKey('September'), { artist: 'Earth, Wind & Fire' }]]),
    });
    if (!res.ok) throw new Error('not saved');
    const entries = await rows('setlist_songs', 'setlist_id', res.setlistId);
    expect(entries).toHaveLength(1);
    expect(entries[0].set_number).toBe(1);
  });

  it('a song of it added here with no signal, still waiting: known already, sent first, never twice', async () => {
    const me = (await supabase.auth.getUser()).data.user!.id;
    setOfflineQueueUser(me);
    await (supabase as any).from('songs').delete().eq('band_id', bandId).eq('title', 'September');
    const id = '55555555-5555-4555-8555-555555555555';
    await enqueueMutation('create_song', { clientId: id, bandId, owner: me, suggested: false, row: { id, band_id: bandId, title: 'September', added_by: me, status: 'learning' } } as never, undefined, { owner: me });
    const was = (await previewSiteSetlist(bandId, waitingSiteSetlist()!)).known;
    const out = await applySiteSetlist(bandId);
    expect(out.ok).toBe(true);
    const there = (await library()).filter((s) => s.title === 'September');
    expect(there.map((s) => s.id)).toEqual([id]);
    expect(await getPendingMutations()).toEqual([]);
    expect(was).toBeGreaterThan(0);
  });
});
