/**
 * Review of 2.0 (Dec 26): a saved setlist loaded over a gig's, with the same song in another key. The server (188)
 * keeps the gig's row of that song, and its old key with it: the page said D, Live played E. The whole way, on the
 * demo's server: the editor, the save (now, or once the signal is back), and what the gig then reads.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  const supabase = createDemoClient();
  return { supabase, isDemoMode: true, getSafeUser: () => (supabase as { auth: { getUser: () => unknown } }).auth.getUser() };
});
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));

import { supabase } from '@/lib/supabase';
import { getSetlist } from '@/lib/services/songs';
import { APP_TOAST_DISMISS_EVENT, APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { songFromRow } from '@/lib/livePack';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { getPendingMutations } from '@/lib/offline/syncQueue';
import { replayRepertoire } from '@/lib/offline/repertoireReplay';
import { waitingGigSetlist, withWaitingSongs } from '@/lib/offline/gigSetlistKept';
import { GigSetlistEditor, useGigSetlistDraft, type GigSetlistDraft, type GigSetlistSong } from '../GigSetlistEditor';

type Db = { from: (t: string) => any };
const db = supabase as unknown as Db;
const GIG = 'sl-gig';
const SAVED = 'sl-saved';
let band = '';
/** Two songs written in C and in Am. */
const X = 'song-x';
const Y = 'song-y';

const put = async (setlist: string, rows: [song: string, key: string | null][]) => {
  await db.from('setlist_songs').delete().eq('setlist_id', setlist);
  await db.from('setlist_songs').insert(rows.map(([song_id, key], i) => ({ id: `${setlist}-${i}`, setlist_id: setlist, song_id, key, set_number: 1, position: i + 1 })));
};
const keysIn = async (setlist: string) =>
  (((await db.from('setlist_songs').select('*').eq('setlist_id', setlist)).data ?? []) as { song_id: string; key?: string | null; position: number }[])
    .sort((a, b) => a.position - b.position)
    .map((r) => [r.song_id, r.key ?? null]);
/** The gig's songs as its page and Live read them. */
const asPlayed = async (setlist = GIG) => ((await getSetlist(setlist)).data!.songs as any[]).map((r) => songFromRow(r, 'Untitled')) as unknown as GigSetlistSong[];

let draft: GigSetlistDraft;
const saved = vi.fn();
const Page: React.FC<{ songs: GigSetlistSong[] }> = ({ songs }) => {
  draft = useGigSetlistDraft({ songs, setlistId: GIG, eventId: 'gig-1', bandId: band, eventTitle: 'Rooftop Session', onSaved: saved });
  return <GigSetlistEditor draft={draft} templatesBandId={band} ownSetlistId={GIG} />;
};
const openAndLoad = async () => {
  const view = render(<Page songs={await asPlayed()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Replace with a saved setlist' }));
  fireEvent.click(await screen.findByRole('button', { name: /Late set/ }));
  await waitFor(() => expect(draft.sets.flatMap((s) => s.songs).some((s) => s.source && !s.source.id)).toBe(true));
  return view;
};
const save = async () => {
  let ok = false;
  await act(async () => {
    ok = await draft.save();
  });
  expect(ok).toBe(true);
};

beforeEach(async () => {
  localStorage.clear();
  saved.mockReset();
  reportNetworkStatus(true);
  const { data } = await db.from('songs').select('*');
  const seed = (data as { band_id: string }[])[0];
  band = seed.band_id;
  for (const m of await getPendingMutations()) if (m) localStorage.clear();
  await db.from('songs').delete().in('id', [X, Y]);
  await db.from('songs').insert([
    { ...seed, id: X, title: 'Hudson Line', artist: 'Ferry Road', key: 'C', chord_chart: null },
    { ...seed, id: Y, title: 'Paper Boats', artist: 'Ferry Road', key: 'Am', chord_chart: null },
  ]);
  await db.from('setlists').delete().in('id', [GIG, SAVED]);
  await db.from('setlists').insert([
    { id: GIG, band_id: band, name: 'Rooftop Session setlist', is_template: false },
    { id: SAVED, band_id: band, name: 'Late set', is_template: false },
  ]);
});

describe('a saved setlist over a gig’s: the keys are the ones on screen', () => {
  it('another key, and back to the song’s own: Save writes both, with the same songs in the same order', async () => {
    await put(GIG, [[X, 'E'], [Y, 'Bm']]);
    await put(SAVED, [[X, 'D'], [Y, null]]);
    await openAndLoad();
    expect(draft.dirty).toBe(true);
    await save();
    expect(await keysIn(GIG)).toEqual([[X, 'D'], [Y, null]]);
    expect((await asPlayed()).map((s) => s.key)).toEqual(['D', 'Am']);
  });

  it('the same song twice keeps its two keys', async () => {
    await put(GIG, [[X, 'E']]);
    await put(SAVED, [[X, 'D'], [Y, null], [X, 'F']]);
    await openAndLoad();
    await save();
    expect(await keysIn(GIG)).toEqual([[X, 'D'], [Y, null], [X, 'F']]);
  });

  it('changed again before the page is read again: still those keys', async () => {
    await put(GIG, [[X, 'E'], [Y, null]]);
    await put(SAVED, [[Y, 'Bm'], [X, 'D']]);
    const view = await openAndLoad();
    await save();
    const shown = saved.mock.calls[0][0] as GigSetlistSong[];
    expect(shown.map((s) => s.key)).toEqual(['Bm', 'D']);
    view.rerender(<Page songs={shown} />);
    act(() => draft.reorder(draft.sets[0].uid, [...draft.sets[0].songs].reverse()));
    await save();
    expect(await keysIn(GIG)).toEqual([[X, 'D'], [Y, 'Bm']]);
  });

  it('with no signal: the page says those keys while they wait, and they go with the songs', async () => {
    await put(GIG, [[X, 'E'], [Y, 'Bm']]);
    await put(SAVED, [[X, 'D'], [Y, null]]);
    const before = await asPlayed();
    await openAndLoad();
    reportNetworkStatus(false);
    await save();
    const waiting = await waitingGigSetlist('gig-1', GIG);
    expect(withWaitingSongs(before as never, waiting).map((s: GigSetlistSong) => [s.key, s.ownKey ?? null])).toEqual([['D', 'C'], ['Am', null]]);
    reportNetworkStatus(true);
    const [m] = await getPendingMutations();
    expect(await replayRepertoire('save_setlist', m.payload, null)).toEqual({ ok: true });
    expect(await keysIn(GIG)).toEqual([[X, 'D'], [Y, null]]);
  });

  it('the songs went in and the answer was lost: sent again, the keys go too', async () => {
    await put(GIG, [[Y, 'Bm'], [X, 'E']]);
    await put(SAVED, [[X, 'D'], [Y, null]]);
    await openAndLoad();
    reportNetworkStatus(false);
    await save();
    reportNetworkStatus(true);
    await put(GIG, [[X, 'E'], [Y, 'Bm']]);
    const [m] = await getPendingMutations();
    expect(await replayRepertoire('save_setlist', m.payload, null)).toEqual({ ok: true });
    expect(await keysIn(GIG)).toEqual([[X, 'D'], [Y, null]]);
  });

  it('a song taken out and picked again before saving is the one it was: its key, its row and its notes', async () => {
    await put(GIG, [[X, 'E'], [Y, null]]);
    await db.from('setlist_songs').update({ notes: 'Capo 2' }).eq('id', `${GIG}-0`);
    render(<Page songs={await asPlayed()} />);
    act(() => draft.remove(draft.sets[0].uid, draft.sets[0].songs[0].uid));
    act(() => draft.add(draft.sets[0].uid, [{ id: X, title: 'Hudson Line', artist: 'Ferry Road', key: 'C' }]));
    expect(draft.sets[0].songs.map((s) => [s.songKey, s.ownKey])).toEqual([['Am', undefined], ['E', 'C']]);
    await save();
    expect(await keysIn(GIG)).toEqual([[Y, null], [X, 'E']]);
    const { data } = await db.from('setlist_songs').select('*').eq('setlist_id', GIG);
    expect((data as { song_id: string; id: string; notes?: string }[]).find((r) => r.song_id === X)).toMatchObject({ id: `${GIG}-0`, notes: 'Capo 2' });
  });

  it('the same with no signal, sent once it is back', async () => {
    await put(GIG, [[X, 'E'], [Y, null]]);
    render(<Page songs={await asPlayed()} />);
    reportNetworkStatus(false);
    act(() => draft.removeSet(draft.sets[0].uid));
    act(() => draft.add(null, [{ id: X, title: 'Hudson Line', artist: 'Ferry Road', key: 'C' }]));
    await save();
    expect((saved.mock.calls[0][0] as GigSetlistSong[]).map((s) => s.key)).toEqual(['E']);
    reportNetworkStatus(true);
    const [m] = await getPendingMutations();
    expect(await replayRepertoire('save_setlist', m.payload, null)).toEqual({ ok: true });
    expect(await keysIn(GIG)).toEqual([[X, 'E']]);
  });

  it('another setlist loaded over it: a song picked then is a new one', async () => {
    await put(GIG, [[X, 'E'], [Y, 'Bm']]);
    await put(SAVED, [[Y, null]]);
    await openAndLoad();
    act(() => draft.add(draft.sets[0].uid, [{ id: X, title: 'Hudson Line', artist: 'Ferry Road', key: 'C' }]));
    await save();
    expect(await keysIn(GIG)).toEqual([[Y, null], [X, null]]);
  });

  describe('Undo', () => {
    const toasts: AppToast[] = [];
    const closed: string[] = [];
    const hear = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
    const hearClosed = (e: Event) => closed.push((e as CustomEvent<{ id: string }>).detail.id);
    beforeEach(() => {
      toasts.length = closed.length = 0;
      window.addEventListener(APP_TOAST_EVENT, hear);
      window.addEventListener(APP_TOAST_DISMISS_EVENT, hearClosed);
    });
    afterEach(() => {
      window.removeEventListener(APP_TOAST_EVENT, hear);
      window.removeEventListener(APP_TOAST_DISMISS_EVENT, hearClosed);
    });
    const said = () => toasts.filter((x) => x.action?.label === 'Undo');

    it('Remove song and Remove set: each back where it was, in its key', async () => {
      await put(GIG, [[X, 'E'], [Y, null]]);
      await db.from('setlist_songs').update({ set_number: 2 }).eq('id', `${GIG}-1`);
      render(<Page songs={await asPlayed()} />);
      act(() => draft.remove(draft.sets[0].uid, draft.sets[0].songs[0].uid));
      act(() => draft.removeSet(draft.sets[1].uid));
      expect(said().map((x) => x.message)).toEqual(['“Hudson Line” removed', 'Set 2 removed']);
      expect(draft.dirty).toBe(true);
      act(() => said()[1].action!.onClick());
      act(() => said()[0].action!.onClick());
      expect(draft.sets.map((s) => s.songs.map((x) => [x.songId, x.songKey]))).toEqual([[[X, 'E']], [[Y, 'Am']]]);
      expect(draft.dirty).toBe(false);
    });

    it('discarded or saved: no Undo is left on the screen', async () => {
      await put(GIG, [[X, 'E'], [Y, null]]);
      render(<Page songs={await asPlayed()} />);
      act(() => draft.remove(draft.sets[0].uid, draft.sets[0].songs[0].uid));
      act(() => draft.discard());
      expect(closed).toEqual([said()[0].id]);
      act(() => draft.removeSet(draft.sets[0].uid));
      act(() => draft.add(null, [{ id: Y, title: 'Paper Boats', artist: 'Ferry Road', key: 'Am' }]));
      await save();
      expect(closed).toContain(said()[1].id);
    });
  });

  it('a new order only: a key somebody else changes meanwhile is left alone', async () => {
    await put(GIG, [[X, 'E'], [Y, null]]);
    render(<Page songs={await asPlayed()} />);
    act(() => draft.reorder(draft.sets[0].uid, [...draft.sets[0].songs].reverse()));
    await db.from('setlist_songs').update({ key: 'F' }).eq('id', `${GIG}-0`);
    await save();
    expect(await keysIn(GIG)).toEqual([[Y, null], [X, 'F']]);
  });
});

describe('walk 3-R4: length and tempo at once, before Save', () => {
  it('a saved setlist’s songs show them, the total counts them, and they stay after Save', async () => {
    await db.from('songs').update({ duration_seconds: 236, bpm: 96 }).eq('id', X);
    await db.from('songs').update({ duration_seconds: 184, bpm: 120 }).eq('id', Y);
    await put(GIG, [[Y, null]]);
    await put(SAVED, [[X, 'D'], [Y, null]]);
    await openAndLoad();
    expect(screen.getByText('3:56')).toBeTruthy();
    expect(screen.queryByText('—')).toBeNull();
    expect(draft.sets[0].songs.map((s) => [s.source?.duration, s.source?.bpm])).toEqual([['3:56', 96], ['3:04', 120]]);
  });

  it('a song added from the picker too', async () => {
    await put(GIG, [[Y, null]]);
    render(<Page songs={await asPlayed()} />);
    act(() => draft.add(draft.sets[0].uid, [{ id: X, title: 'Hudson Line', artist: 'Ferry Road', key: 'C', duration_seconds: 236, bpm: 96 }]));
    expect(screen.getByText('3:56')).toBeTruthy();
    await save();
    const shown = saved.mock.calls[0][0] as GigSetlistSong[];
    expect(shown[1]).toMatchObject({ duration: '3:56', bpm: 96, key: 'C' });
  });
});
