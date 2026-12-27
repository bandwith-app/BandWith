import React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RepertoirePlaces, useRepertoirePlace, type RepertoirePlace } from '../RepertoirePlaces';

const spot = vi.hoisted(() => ({ ask: null as { at: number; kind: string; id: string } | null }));
const app = vi.hoisted(() => ({ value: null as any, Ctx: null as any }));
vi.mock('@/lib/BandContext', async () => {
  const R = await import('react');
  app.Ctx = R.createContext(null);
  const useBand = () => R.useContext(app.Ctx) as any;
  return {
    useBand,
    BandScope: ({ on, band, role, children }: any) => {
      const outer = useBand();
      return R.createElement(app.Ctx.Provider, { value: on ? { ...outer, selectedBand: band, isAdmin: role === 'admin' } : outer }, children);
    },
  };
});
const made = vi.hoisted(() => ({ space: true, kept: null as string | null, none: 0, answer: null as null | (() => Promise<unknown>) }));
const row = (song_id: string) => ({ song_id });
const LISTS = {
  lists: {
    a: { at: 1, songs: [{ id: 's1', band_id: 'a', title: 'Ferry Lights' }, { id: 's2', band_id: 'a', title: 'Hudson Line' }], setlists: [{ id: 'l1', band_id: 'a', name: 'Pier 17', rows: [row('s1'), row('s2')] }] },
    b: { at: 1, songs: [], setlists: [] },
  },
  read: async () => undefined,
};
const ME = { user: { id: 'me' } };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ME }));
vi.mock('@/lib/mySongs/flag', () => ({ useMySongsOn: () => true }));
vi.mock('@/lib/spotlight', () => ({ useSpotAsk: () => spot.ask }));
const shown = vi.hoisted(() => ({ lists: null as Record<string, unknown> | null }));
vi.mock('@/lib/mySongs/lists', async (o) => ({ ...(await o<object>()), usePlaceLists: () => (shown.lists ? { ...LISTS, lists: shown.lists } : LISTS) }));
vi.mock('@/lib/mySongs/kept', () => ({ keepMySpace: async () => undefined, keptMySpace: async () => made.kept, keepNoSpace: async () => void made.none++, keepLinks: async () => undefined, keptLinks: async () => null }));
vi.mock('@/lib/services/mySongs', () => ({
  MY_SONGS_CHANGED: 'x',
  getMySpace: async () => made.answer?.() ?? ({ data: made.space && { id: 'space', name: 'My songs', is_personal: true, user_role: 'admin' }, error: null }),
  getSongLinks: async () => ({ data: [], error: null }),
}));

const A = { id: 'a', name: 'Velvet Static', user_role: 'admin' };
const B = { id: 'b', name: 'Night Owls', user_role: 'member' };
let seen: { places: RepertoirePlace; band: string | undefined; admin: boolean };
const Seen = () => {
  const c = React.useContext(app.Ctx) as any;
  seen = { places: useRepertoirePlace()!, band: c.selectedBand?.id, admin: c.isAdmin };
  return null;
};
const ui = (open: unknown, askedMine?: number) => (
  <app.Ctx.Provider value={{ selectedBand: open, bands: [A, B], isAdmin: open === A }}>
    <RepertoirePlaces askedMine={askedMine}>
      <Seen />
    </RepertoirePlaces>
  </app.Ctx.Provider>
);

describe('whose songs the Repertoire shows', () => {
  beforeEach(() => {
    spot.ask = null;
  });

  it('works on the band picked, with my role there; the open band stays', async () => {
    render(ui(A));
    expect(seen).toMatchObject({ band: 'a', admin: true });
    await act(async () => seen.places.go('band', { bandId: 'b' }));
    expect(seen).toMatchObject({ band: 'b', admin: false });
    expect(seen.places.openBand?.id).toBe('a');
    expect(seen.places.band?.id).toBe('b');
  });

  it('keeps the band picked while I look at My songs', async () => {
    render(ui(A));
    await act(async () => seen.places.go('band', { bandId: 'b' }));
    await act(async () => seen.places.go('mine'));
    await waitFor(() => expect(seen).toMatchObject({ band: 'space', admin: true }));
    expect(seen.places.band?.id).toBe('b');
  });

  it('asked for My songs by name: it opens on them, also when the band’s are already open', async () => {
    const first = render(ui(A, 1));
    expect(seen.places.place).toBe('mine');
    first.unmount();
    const { rerender } = render(ui(A, 0));
    expect(seen.places.place).toBe('band');
    rerender(ui(A, 1));
    expect(seen.places.place).toBe('mine');
    await waitFor(() => expect(seen).toMatchObject({ band: 'space', admin: true }));
  });

  it('says whether the other place, where the search looks too, was read', async () => {
    const read = { at: 1, songs: [], setlists: [] };
    for (const [space, is] of [[undefined, 'loading'], ['failed', 'failed'], [read, 'read']] as const) {
      shown.lists = { ...LISTS.lists, ...(space ? { space } : {}) };
      const page = render(ui(A));
      await waitFor(() => expect(seen.places.mineId).toBe('space'));
      expect(seen.places.othersState).toBe(is);
      page.unmount();
    }
    shown.lists = null;
  });

  describe('no songs of my own', () => {
    const failed = async () => ({ data: null, error: new Error('no signal') });
    afterEach(() => Object.assign(made, { space: true, kept: null, none: 0, answer: null }));
    it('the server says there are none: remembered, and with no signal nothing of mine is missing', async () => {
      made.space = false;
      const page = render(ui(A));
      await waitFor(() => expect(seen.places.othersState).toBe('read'));
      expect(made.none).toBe(1);
      page.unmount();
      Object.assign(made, { kept: '', answer: failed });
      render(ui(A));
      await waitFor(() => expect(seen.places.othersState).toBe('read'));
      expect(seen.places).toMatchObject({ failed: false, mineState: 'read' });
    });
    it('not known here: couldn’t be read, and Try again is loading until it is answered', async () => {
      made.answer = failed;
      render(ui(A));
      await waitFor(() => expect(seen.places.othersState).toBe('failed'));
      let land!: (v: unknown) => void;
      made.answer = () => new Promise((r) => { land = r; });
      act(() => seen.places.retry());
      expect(seen.places).toMatchObject({ othersState: 'loading', mineState: 'loading' });
      await act(async () => land({ data: null, error: null }));
      expect(seen.places.othersState).toBe('read');
    });
  });

  it('in all my bands, a song opens with its own band', async () => {
    render(ui(A));
    await act(async () => seen.places.go('all', { bandId: 'b', open: { kind: 'song', id: 's' } }));
    expect(seen).toMatchObject({ band: 'b', admin: false });
    expect(seen.places).toMatchObject({ place: 'all', band: null, open: { kind: 'song', id: 's' } });
  });

  it('a song deleted here leaves “All” and its minutes at once, with no new read; Undo brings it back', async () => {
    render(ui(A));
    await act(async () => seen.places.go('all'));
    const said = () => [seen.places.one.length, (seen.places.lists.a as { setlists: { rows: unknown[] }[] }).setlists.map((s) => s.rows.length)];
    expect(said()).toEqual([2, [2]]);
    await act(async () => seen.places.hide('s1', true));
    expect(said()).toEqual([1, [1]]);
    await act(async () => seen.places.hide('s1', false));
    expect(said()).toEqual([2, [2]]);
    await act(async () => seen.places.hide('l1', true));
    expect(said()).toEqual([2, []]);
  });

  it('the first song brought from a band makes my place: it is read then', async () => {
    made.space = false;
    render(ui(A));
    await act(async () => undefined);
    made.space = true;
    await act(async () => void window.dispatchEvent(new Event('x')));
    await act(async () => seen.places.go('mine'));
    await waitFor(() => expect(seen).toMatchObject({ band: 'space', admin: true }));
  });

  it('goes back to the open band when the app changes it, or a notification leads here', async () => {
    const { rerender } = render(ui(A));
    await act(async () => seen.places.go('all'));
    rerender(ui(B));
    expect(seen).toMatchObject({ band: 'b' });
    expect(seen.places.place).toBe('band');
    await act(async () => seen.places.go('mine'));
    spot.ask = { at: 1, kind: 'song', id: 's' };
    rerender(ui(B));
    expect(seen).toMatchObject({ band: 'b' });
    expect(seen.places.place).toBe('band');
  });
});
