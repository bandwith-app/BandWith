/**
 * A new band's onboarding with a setlist waiting from the website: the songs
 * step starts with its songs, and the finished band has the setlist.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SMALL, WEDDING } from '../__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, siteTitleKey, waitingSiteSetlist } from '../siteSetlist';
import * as songsService from '../services/songs';

const ME = '10000001-0000-4000-8000-000000000001';
const auth = vi.hoisted(() => ({ user: null as unknown, refreshProfile: async () => {} }));
vi.mock('../AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../supabase', async () => {
  const { createDemoClient } = await import('@/lib/demo/demoClient');
  const supabase = createDemoClient();
  return {
    supabase,
    getSafeUser: () => supabase.auth.getUser(),
    isDemoMode: true,
    getOnboardingProgress: vi.fn(),
    updateOnboardingProgress: vi.fn(async () => ({ data: null, error: null })),
    createOnboardingProgress: vi.fn(),
  };
});

import { supabase } from '../supabase';
import { OnboardingProvider, useOnboarding } from '../OnboardingContext';

const wrapper = ({ children }: { children: React.ReactNode }) => <OnboardingProvider>{children}</OnboardingProvider>;
type Row = Record<string, unknown>;
const rows = async (table: string, column: string, value: unknown) =>
  ((await (supabase as any).from(table).select('*').eq(column, value)).data ?? []) as Row[];

beforeEach(async () => {
  await supabase.auth.signOut();
  localStorage.clear();
  localStorage.setItem('bw-demo-session', '1');
  auth.user = { id: ME, email: 'leo@example.com' };
  clearSiteSetlist();
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
});

async function newBand() {
  const hook = renderHook(() => useOnboarding(), { wrapper });
  act(() => hook.result.current.startOnboarding('creator'));
  await act(async () => {
    await hook.result.current.saveBand({ name: 'The Late Trains' });
  });
  act(() => {
    hook.result.current.goToStep(5);
    hook.result.current.seedSiteSetlist();
  });
  return hook;
}

describe('onboarding with a setlist from the website', () => {
  it('puts the list’s songs in the step once, also after going back and forth', async () => {
    const hook = await newBand();
    expect(hook.result.current.songs.map((s) => s.title)).toEqual(['Superstition', 'Valerie', 'Caffè Città', 'September']);
    act(() => hook.result.current.removeSong(hook.result.current.songs[1].id));
    act(() => hook.result.current.seedSiteSetlist());
    expect(hook.result.current.songs).toHaveLength(3);
  });

  it('the finished band has the songs kept, added ones, and the setlist', async () => {
    const hook = await newBand();
    act(() => hook.result.current.removeSong(hook.result.current.songs[1].id));
    act(() => hook.result.current.addSong({ id: 'mine', title: 'Harlem Nocturne' }));
    const bandId = hook.result.current.bandId!;
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(hook.result.current.siteSetlistName).toBe('Spring Fair · Montclair'));
    await waitFor(async () => expect((await rows('songs', 'band_id', bandId)).map((s) => s.title).sort())
      .toEqual(['Caffè Città', 'Harlem Nocturne', 'September', 'Superstition']));
    await waitFor(() => expect(hook.result.current.savedSongIds).toHaveLength(4));
    const [setlist] = await rows('setlists', 'band_id', bandId);
    const entries = await rows('setlist_songs', 'setlist_id', setlist.id);
    expect(entries).toHaveLength(3);
    expect(waitingSiteSetlist()).toBeNull();
    await act(async () => {
      await hook.result.current.completeOnboarding();
    });
    expect(await rows('songs', 'band_id', bandId)).toHaveLength(4);
    expect(await rows('setlists', 'band_id', bandId)).toHaveLength(1);
  });

  it('H2: a failed save at the end remembers what was taken off and typed, before anything is sent', async () => {
    const hook = await newBand();
    act(() => hook.result.current.songs.forEach((s) => s.title !== 'September' && hook.result.current.removeSong(s.id)));
    act(() => hook.result.current.addSong({ id: 'mine', title: 'Caffè Città', artist: 'Le Ferry', lyrics: 'Un caffè' }));
    const bandId = hook.result.current.bandId!;
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const insert = vi.spyOn(songsService, 'insertSongRows').mockImplementation(async () => {
      // Kept already when the first request leaves.
      expect(waitingSiteSetlist()!.progress[bandId].include).toHaveLength(2);
      return { data: null, error: new Error('offline') };
    });
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(hook.result.current.siteSetlistFailed).toBe(true));
    const kept = waitingSiteSetlist()!.progress[bandId];
    expect(kept.include?.sort()).toEqual([siteTitleKey('Caffè Città'), siteTitleKey('September')].sort());
    expect(kept.own?.[siteTitleKey('Caffè Città')]).toMatchObject({ artist: 'Le Ferry', lyrics: 'Un caffè' });
    online.mockRestore();
    insert.mockRestore();
  });

  it('M7: lyrics, chords and what was typed reach the song the list makes', async () => {
    const hook = await newBand();
    act(() => hook.result.current.removeSong(hook.result.current.songs[1].id));
    act(() => hook.result.current.addSong({ id: 'mine', title: 'Valerie', artist: 'The Zutons', lyrics: 'Lanterns on the pier tonight', chordChart: { sections: [] } as never }));
    const bandId = hook.result.current.bandId!;
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(hook.result.current.siteSetlistName).toBeTruthy());
    const valerie = (await rows('songs', 'band_id', bandId)).filter((s) => s.title === 'Valerie');
    expect(valerie).toHaveLength(1);
    expect(valerie[0]).toMatchObject({ artist: 'The Zutons', lyrics: 'Lanterns on the pier tonight', chord_chart: { sections: [] } });
  });

  it('L2: the same title typed with two artists makes two songs; with one side unnamed, one', async () => {
    const hook = await newBand();
    act(() => hook.result.current.addSong({ id: 'a', title: 'Valerie', artist: 'The Zutons' }));
    act(() => hook.result.current.addSong({ id: 'b', title: 'Valerie', artist: 'Amy Winehouse' }));
    const bandId = hook.result.current.bandId!;
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(hook.result.current.savedSongIds).toHaveLength(6));
    const valerie = (await rows('songs', 'band_id', bandId)).filter((s) => s.title === 'Valerie');
    expect(valerie.map((s) => s.artist).sort()).toEqual(['Amy Winehouse', 'The Zutons']);
  });

  it('L3: the list expired meanwhile: its songs leave the step, and it is said', async () => {
    const hook = await newBand();
    act(() => hook.result.current.addSong({ id: 'mine', title: 'Harlem Nocturne' }));
    clearSiteSetlist();
    act(() => hook.result.current.seedSiteSetlist());
    expect(hook.result.current.songs.map((s) => s.title)).toEqual(['Harlem Nocturne']);
    expect(hook.result.current.siteListNotice).toBe('gone');
  });

  it('L3: a newer list replaced it: its songs take the place of the earlier ones', async () => {
    const hook = await newBand();
    window.history.replaceState(null, '', `/#setlist=${WEDDING}`);
    captureSiteSetlist();
    act(() => hook.result.current.seedSiteSetlist());
    expect(hook.result.current.songs.map((s) => s.title)).not.toContain('Caffè Città');
    expect(hook.result.current.songs.length).toBeGreaterThan(30);
    expect(hook.result.current.siteListNotice).toBe('replaced');
  });

  it('L3: gone at the last step: no leftover song of it is saved', async () => {
    const hook = await newBand();
    act(() => hook.result.current.addSong({ id: 'mine', title: 'Harlem Nocturne' }));
    const bandId = hook.result.current.bandId!;
    clearSiteSetlist();
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(hook.result.current.siteListNotice).toBe('gone'));
    await waitFor(() => expect(hook.result.current.savedSongIds).toEqual(['mine']));
    expect((await rows('songs', 'band_id', bandId)).map((s) => s.title)).toEqual(['Harlem Nocturne']);
  });

  it('all of the list taken off: no setlist, and it is not asked about again', async () => {
    const hook = await newBand();
    act(() => hook.result.current.songs.forEach((s) => hook.result.current.removeSong(s.id)));
    const bandId = hook.result.current.bandId!;
    act(() => hook.result.current.goToStep(6));
    await waitFor(() => expect(waitingSiteSetlist()?.later).toContain(ME));
    expect(await rows('setlists', 'band_id', bandId)).toHaveLength(0);
  });
});
