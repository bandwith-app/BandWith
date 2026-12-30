/**
 * Repertoire 2.0, block 5: a setlist's songs open on the song page, in their place; one asked for from
 * a gig, Home or To practice opens at once and its Back goes there. With the flag off, as before.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const online = vi.hoisted(() => ({ is: true }));
const people = vi.hoisted(() => ({ are: [] as { user_id: string }[] }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: people.are }, bands: [{ id: 'band-1', name: 'Velvet Static' }], isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
// A gig in the right column, opened from a notification: its key, higher than what was open (null: none).
const gig = vi.hoisted(() => ({ key: null as number | null, hub: 1 }));
vi.mock('@/app/nav/useNav', async (orig) => ({
  ...(await orig<object>()),
  useNavOptional: () => {
    if (gig.key == null) return null;
    const top = { hub: { id: 'repertoire', key: gig.hub }, detail: { id: 'event', key: gig.key } };
    const state = { stack: [top] };
    return { top, state, now: () => state, twoPane: { current: true } };
  },
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
// Resume, as the app calls the page back.
const music = vi.hoisted(() => ({ back: (_place: string) => {} }));
vi.mock('@/lib/musicPlace', async (orig) => ({ ...(await orig<object>()), useMusicBack: (f: (place: string) => void) => { music.back = f; } }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));
vi.mock('@/lib/offline/networkStatus', async (orig) => ({ ...(await orig<object>()), getIsNetworkOnline: () => online.is }));

// One thing said about Valerie at a rehearsal.
vi.mock('@/app/components/event/useBandNotes', () => ({
  useBandNotes: () => ({
    notes: [{ id: 'n1', bandId: 'band-1', eventId: 'e', date: '2026-11-12', sessionId: null, songId: 's3', songTitle: 'Valerie', preset: 'ending', section: null, body: null, scope: 'band', status: 'open', markedAtS: null, createdBy: 'u', okBy: null, okAt: null, createdAt: '2026-11-12T20:00:00.000Z', assignees: [] }],
    hidden: new Set(), hide: vi.fn(), loaded: true, practised: vi.fn(), ok: vi.fn(),
  }),
}));
const song = (id: string, title: string) => ({ id, band_id: 'band-1', title, artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, status: 'ready', genre: null, lyrics: `## Verse\n[G]${title} words` });
const songs = [song('s1', 'Superstition'), song('s2', 'Ferry Lights'), song('s3', 'Valerie')];
const saveSetlistKey = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/setlistKeys', () => ({ saveSetlistKey }));
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => 'me' }));
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: svc.getSongs,
  getSetlist: svc.getSetlist,
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 3 }], error: null })),
  getSongUsage: vi.fn(async () => null),
  getBandGenres: vi.fn(async () => ({ data: [], error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { MiniPlayer } from '@/app/components/ui/MiniPlayer';
import { openSongAt, takeSongTarget } from '@/lib/songEdit';
import { __resetPracticeSession, practiceSession, returnToPractice, setlistGoesOn, setSongGoesOn, startPractice } from '@/lib/practiceSession';
import { currentLyricsDoc } from '@/lib/lyrics';
import { handleBackFromStack } from '@/lib/backStack';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { readLiveOutbox, readRefusedLiveOps } from '@/lib/liveOutbox';

vi.setConfig({ testTimeout: 20_000 });
beforeEach(() => {
  online.is = true;
  setDeviceAccount('me');
  people.are = [{ user_id: 'me' }, { user_id: 'nora' }];
  saveSetlistKey.mockReset().mockResolvedValue({ error: null });
  localStorage.setItem('bw-song-page-v2', 'on');
  svc.getSongs.mockResolvedValue({ data: songs, error: null });
  svc.getSetlist.mockResolvedValue({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', songs: ['s2', 's1', 's3'].map((id, i) => ({ id: `ss-${i}`, setlist_id: 'sl-1', song_id: id, position: i, set_number: 1, key: null, song: songs.find((s) => s.id === id) })) },
    error: null,
  });
});
afterEach(() => {
  cleanup();
  takeSongTarget();
  __resetPracticeSession();
  localStorage.clear();
});

const openSet = async (soonSetlists?: string[]) => {
  render(<SetlistManagerView onClose={() => {}} soonSetlists={soonSetlists} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Rooftop set'));
  await screen.findAllByText(/^3 songs/);
};
const page = () => screen.findByTestId('song-reading');

it('a setlist’s page shows what Live plays: a song out of the repertoire too; one this person can’t read is neither shown nor counted', async () => {
  const old = { ...song('s9', 'Old Pier'), status: 'archived' };
  svc.getSetlist.mockResolvedValue({
    data: { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', songs: [['s2', songs[1]], ['s9', old], ['s8', null]].map(([id, s], i) => ({ id: `ss-${i}`, setlist_id: 'sl-1', song_id: id, position: i, set_number: 1, key: null, song: s })) },
    error: null,
  });
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Rooftop set'));
  expect(await screen.findByRole('button', { name: /^\d+\s*Old Pier/ })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^\d+\s*(Ferry Lights|Old Pier|Superstition|Valerie)/ })).toHaveLength(2);
  expect(within(screen.getByTestId('setlist-display')).getByText('2 songs')).toBeTruthy();
  expect(within(screen.getByTestId('setlist-display')).getByLabelText('Total running time 7 min')).toBeTruthy();
});

describe('tonight’s singers', () => {
  const LEO = '11111111-1111-4111-8111-111111111111', NORA = '22222222-2222-4222-8222-222222222222';
  const withSingers = () => {
    people.are = [LEO, NORA].map((id) => ({ user_id: id, is_active: true, instrument: 'Vocals', profile: { full_name: id === LEO ? 'Leo' : 'Nora' } }));
    const sung = { ...songs[0], lyrics: '## Verse\n[G]Boats on the river\n{bv}(ooh, the river){/bv}', vocal_parts: { lead: [LEO], bv: [NORA] } };
    svc.getSongs.mockResolvedValue({ data: [sung, songs[1], songs[2]], error: null });
    svc.getSetlist.mockResolvedValue({
      data: { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', songs: [{ id: 'ss-1', setlist_id: 'sl-1', song_id: 's1', position: 0, set_number: 1, key: null, vocal_parts: { lead: [NORA], bv: [LEO] }, song: sung }] },
      error: null,
    });
  };
  const names = async () => [...(await page()).querySelectorAll('[data-line] [data-singer]')].map((el) => el.textContent);

  it('opened from its gig: who sings it that night, said over the words, and “This gig only” to set it', async () => {
    withSingers();
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', gig: true });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect(within(await page()).getByText('Singers for this gig')).toBeTruthy());
    const [first, second] = await names();
    expect(first).toContain('Nora');
    expect(second).toContain('Leo');
    fireEvent.click(within(await page()).getByRole('button', { name: 'Who sings what', hidden: true }));
    expect(await screen.findByRole('button', { name: 'This gig only', hidden: true })).toBeTruthy();
  });

  it('a song with nobody on it yet: tonight’s singers can be set from its gig all the same', async () => {
    withSingers();
    openSongAt({ id: 's2', page: true, setlistId: 'sl-1', gig: true });
    svc.getSetlist.mockResolvedValue({ data: { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', songs: [{ id: 'ss-2', setlist_id: 'sl-1', song_id: 's2', position: 0, set_number: 1, key: null, vocal_parts: null, song: songs[1] }] }, error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect((await page()).textContent).toContain('1 of 1 · Rooftop set'));
    expect(within(await page()).queryByText('Singers for this gig')).toBeNull();
    fireEvent.click(within(await page()).getByRole('button', { name: 'Who sings what', hidden: true }));
    expect(await screen.findByRole('button', { name: 'This gig only', hidden: true })).toBeTruthy();
  });

  it('opened from the Repertoire: who usually sings it', async () => {
    withSingers();
    openSongAt({ id: 's1', page: true });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect((await names())[0]).toContain('Leo'));
    expect(within(await page()).queryByText('Singers for this gig')).toBeNull();
    fireEvent.click(within(await page()).getByRole('button', { name: 'Who sings what', hidden: true }));
    await screen.findByRole('dialog', { name: 'Who sings what', hidden: true });
    expect(screen.queryByRole('button', { name: 'This gig only', hidden: true })).toBeNull();
  });
});

describe('from the setlist', () => {
  it('a song tapped opens in its place, stopped; Next goes on; Back is the setlist', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Superstition/ }));
    expect((await page()).textContent).toContain('2 of 3 · Rooftop set');
    expect((await page()).querySelector('[data-song-count], [data-song-soon]')).toBeNull();
    fireEvent.click(within(await page()).getByRole('button', { name: /^Next\s*Valerie/ }));
    await waitFor(async () => expect((await page()).textContent).toContain('3 of 3 · Rooftop set'));
    expect(currentLyricsDoc()).toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    await waitFor(async () => expect((await page()).textContent).toContain('2 of 3 · Rooftop set'));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    await waitFor(() => expect(screen.queryByTestId('song-reading')).toBeNull());
    expect(practiceSession()).toBeNull();
    expect(screen.getAllByText(/^3 songs/).length).toBeGreaterThan(0);
  });

  it('its audio on this device: a line under the songs; over them when they are played in the next days', async () => {
    svc.getSongs.mockResolvedValue({ data: songs.map((s) => (s.id === 's2' ? { ...s, audio_url: 'band-1/ferry.mp3' } : s)), error: null });
    const under = async () => {
      const audio = await screen.findByRole('group', { name: 'Audio on this device' });
      return !!(screen.getByRole('button', { name: /^\d+\s*Superstition/ }).compareDocumentPosition(audio) & Node.DOCUMENT_POSITION_FOLLOWING);
    };
    await openSet();
    expect(await under()).toBe(true);
    // One row, and the songs' names are the lists' own.
    expect(screen.getByText('1 recording not on this device')).toBeTruthy();
    expect(screen.getByText('Superstition').className).toContain('var(--font-display)');
    cleanup();
    await openSet(['sl-1']);
    expect(await under()).toBe(false);
  });

  it('what comes after a song isn’t on its row: a switch of this setlist, in its Options', async () => {
    await openSet();
    expect(screen.getByText('Tap a key to change it only here.')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /^(Continue|Stop)/ })).toEqual([]);
    const pane = screen.getByText('Tap a key to change it only here.').closest<HTMLElement>('.bw-pane-detail')!;
    fireEvent.click(within(pane).getByRole('button', { name: 'Options' }));
    const its = () => screen.getByRole('switch', { name: /Next song starts by itself/ });
    expect(its().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(its());
    // Turned where it is: the sheet stays.
    expect(its().getAttribute('aria-checked')).toBe('false');
    expect(setlistGoesOn('sl-1')).toBe(false);
    expect(setlistGoesOn('sl-2')).toBe(true);
  });

  it('only a song with a backing track has, on its row, what comes after it; never the last one', async () => {
    const keep = songs.map((s) => ({ ...s }));
    try {
      // The second and the last one have a track.
      songs.forEach((s) => Object.assign(s, s.id === 's2' ? {} : { audio_url: `sb://song-files/b/track/${s.id}.m4a`, backing_track: true }));
      await openSet();
      const its = () => screen.getByRole('switch', { name: 'After Superstition, the next one starts by itself' });
      expect(screen.getAllByRole('switch')).toEqual([its()]);
      expect(its().getAttribute('aria-checked')).toBe('true');
      fireEvent.click(its());
      expect(its().getAttribute('aria-checked')).toBe('false');
      // Only after this one: the setlist is as it was.
      expect(setlistGoesOn('sl-1')).toBe(true);
    } finally {
      songs.forEach((s, i) => {
        delete (s as { backing_track?: boolean }).backing_track;
        Object.assign(s, keep[i]);
      });
    }
  });

  it('set to wait and then moved to the end: its page says what the setlist does, not a choice no row shows', async () => {
    const last = songs.find((s) => s.id === 's3')!;
    const keep = { ...last };
    try {
      Object.assign(last, { audio_url: 'sb://song-files/b/track/s3.m4a', backing_track: true });
      setSongGoesOn('sl-1', { ...last, rowId: 'ss-2' }, false);
      await openSet();
      fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Valerie/ }));
      fireEvent.click(within(await page()).getByRole('button', { name: 'Show the menu' }));
      fireEvent.click(await within(await page()).findByRole('button', { name: 'My setup' }));
      expect((await screen.findByRole('switch', { name: 'Next song starts by itself' })).getAttribute('aria-checked')).toBe('true');
    } finally {
      delete (last as { backing_track?: boolean }).backing_track;
      Object.assign(last, keep);
    }
  });

  it('Play setlist: its first song starts', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: 'Play setlist' }));
    expect((await page()).textContent).toContain('1 of 3 · Rooftop set');
    await waitFor(async () => expect((await page()).querySelector('[data-song-count]')).toBeTruthy());
  });

  it('while it plays its bar is the player, with one main button; Edit is in Options; closed, Play setlist is back', async () => {
    render(<MiniPlayer />);
    await openSet();
    // Its song's page was closed: it goes on here.
    act(() => returnToPractice({ songs: ['s2', 's1', 's3'].map((id) => songs.find((s) => s.id === id)!), index: 0, name: 'Rooftop set', setlistId: 'sl-1', page: true, closed: true }, () => {}));
    const bar = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-player-dock] [data-docked]');
      expect(el).toBeTruthy();
      return el!;
    });
    expect(bar.textContent).toContain('Ferry Lights');
    expect(bar.textContent).toContain('1 of 3 · Rooftop set');
    for (const name of ['Previous song', 'Next song', 'Resume']) expect(within(bar).getByRole('button', { name })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^(Pause|Resume)$/ })).toHaveLength(1);
    expect(document.querySelector('.bw-mini-player')).toBeNull();
    // It takes its own room: nothing is lifted above it.
    expect(document.documentElement.hasAttribute('data-bw-mini-player')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(await screen.findByRole('button', { name: 'Edit setlist' })).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'Close the player' }));
    expect(await screen.findByRole('button', { name: 'Play setlist' })).toBeTruthy();
    expect(document.querySelector('[data-docked]')).toBeNull();
  });

  it('two columns: the setlist tapped in the list while one of its songs is open shows the setlist, the song goes', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Superstition/ }));
    await page();
    fireEvent.click(document.querySelector<HTMLElement>('[data-repertoire-row]')!);
    await waitFor(() => expect(screen.queryByTestId('song-reading')).toBeNull());
    expect(screen.getAllByText(/^3 songs/).length).toBeGreaterThan(0);
  });

  // Walk 3-R5: as in a gig's setlist, so the song with no length can be reached from where it is said.
  it('editing it, a tap on a song opens its page, and closing it comes back to the editing', async () => {
    await openSet();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: /^\d+\s*Superstition/ }));
    await page();
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    await waitFor(() => expect(screen.queryByTestId('song-reading')).toBeNull());
    expect(screen.getByRole('button', { name: /save setlist/i })).toBeTruthy();
  });

  it('flag off: as before', async () => {
    localStorage.setItem('bw-song-page-v2', 'off');
    await openSet();
    expect(screen.queryByRole('button', { name: /Superstition/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Practice setlist' })).toBeTruthy();
  });
});

describe('two columns, a gig opened over the page', () => {
  const rects = Element.prototype.getClientRects;
  afterEach(() => {
    gig.key = null;
    // Each test opens its own Repertoire.
    gig.hub += 1;
    Element.prototype.getClientRects = rects;
    document.querySelector('[data-the-gig]')?.remove();
  });
  /** The gig's pane over what is open, as the app draws it, and the view told about it. */
  const gigOver = (view: ReturnType<typeof render>) => {
    // jsdom draws nothing: every pane counts as on screen.
    Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
    const pane = document.body.appendChild(document.createElement('div'));
    pane.className = 'bw-pane-detail';
    pane.dataset.theGig = '';
    pane.style.zIndex = '90';
    gig.key = 7;
    view.rerender(<SetlistManagerView onClose={() => {}} />);
  };
  const z = (el: HTMLElement) => Number(el.closest<HTMLElement>('.bw-pane-detail')!.style.zIndex);

  it('its song tapped in the list, or asked for by the small player, comes back in front; so does another one', async () => {
    const view = render(<SetlistManagerView onClose={() => {}} />);
    const row = async (title: string) => (await screen.findAllByTestId('rep-song-row')).find((b) => b.textContent!.includes(title))!;
    fireEvent.click(await row('Superstition'));
    await page();
    gigOver(view);
    expect(z(await page())).toBe(0);
    act(() => openSongAt({ id: 's1', page: true }));
    await waitFor(async () => expect(z(await page())).toBeGreaterThan(90));
    expect((await page()).textContent).toContain('Superstition words');

    document.querySelector('[data-the-gig]')!.remove();
    gigOver(view);
    gig.key = 9;
    view.rerender(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await row('Ferry Lights'));
    await waitFor(() => expect(screen.getAllByTestId('song-page').some((p) => p.getAttribute('aria-label') === 'Ferry Lights' && z(p) > 90)).toBe(true));
  });

  it('Resume brings back its song, then its setlist: the song is in front', async () => {
    Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findAllByTestId('rep-song-row');
    act(() => {
      music.back('setlist:sl-1');
      startPractice(['s2', 's1', 's3'].map((id) => songs.find((s) => s.id === id)!), 1, { name: 'Rooftop set', setlistId: 'sl-1', page: true });
      returnToPractice(practiceSession()!, () => {});
    });
    await page();
    const set = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-under-song]');
      expect(el?.textContent).toContain('3 songs');
      return el!;
    });
    // The setlist, arrived last, isn't lifted over its own song (its level is the class's).
    expect(set.style.zIndex).toBe('');
    // Android's Back (and Escape) closes the song first, then the setlist.
    act(() => void handleBackFromStack());
    await waitFor(() => expect(screen.queryByTestId('song-page')).toBeNull());
    expect(screen.getAllByText(/^3 songs/).length).toBeGreaterThan(0);
  });

  it('…and its own Back closes it the same way', async () => {
    Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findAllByTestId('rep-song-row');
    act(() => {
      music.back('setlist:sl-1');
      startPractice(['s2', 's1', 's3'].map((id) => songs.find((s) => s.id === id)!), 1, { name: 'Rooftop set', setlistId: 'sl-1', page: true });
      returnToPractice(practiceSession()!, () => {});
    });
    await waitFor(() => expect(document.querySelector('[data-under-song]')?.textContent).toContain('3 songs'));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    await waitFor(() => expect(document.querySelector('[data-under-song]')).toBeNull());
    expect(document.querySelector('[data-repertoire-row]')).toBeTruthy();
  });

  it('its setlist tapped in the list comes back in front', async () => {
    const view = render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop set'));
    const total = async () => (await screen.findAllByText(/^3 songs/)).map((x) => x.closest<HTMLElement>('.bw-pane-detail')).filter((x): x is HTMLElement => !!x);
    await total();
    gigOver(view);
    fireEvent.click(document.querySelector<HTMLElement>('[data-repertoire-row]')!);
    await waitFor(async () => expect((await total()).some((p) => Number(p.style.zIndex) > 90)).toBe(true));
  });
});

describe('a key only for this setlist', () => {
  const keyButton = () => screen.getByRole('button', { name: /^Key in this setlist: .*Superstition$/ });
  // The name is the button's own (hidden) words: the drawn key beside them is kept from readers.
  const spokenName = () => keyButton().querySelector('.sr-only')?.textContent;
  const up = () => fireEvent.click(within(screen.getByRole('dialog', { name: 'Key in this setlist' })).getByRole('button', { name: 'Transpose up a semitone' }));

  it('from the list: at once, written once the finger stops, there on its page; back to the song’s own keeps nothing', async () => {
    await openSet();
    fireEvent.click(keyButton());
    const sheet = screen.getByRole('dialog', { name: 'Key in this setlist' });
    expect(sheet.textContent).toContain('For the whole band, only in Rooftop set. The song stays in G.');
    up();
    up();
    expect(spokenName()).toContain('A, 2 semitones up from G');
    expect(saveSetlistKey).not.toHaveBeenCalled();
    await waitFor(() => expect(saveSetlistKey).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(saveSetlistKey).toHaveBeenCalledWith('ss-1', 'A', [null]);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back to G' }));
    await waitFor(() => expect(saveSetlistKey).toHaveBeenLastCalledWith('ss-1', null, ['A']), { timeout: 3000 });
    up();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: /Superstition.*Hudson Line/ }));
    expect((await page()).querySelector('[data-song-head] [data-moved="1"]')).toBeTruthy();
  });

  it('members on an older app: said while the key is another one, never to who plays alone', async () => {
    const said = 'Members need BandWith 2.0 or later to see this key.';
    await openSet();
    fireEvent.click(keyButton());
    expect(screen.queryByText(said)).toBeNull();
    up();
    expect(screen.getByText(said)).toBeTruthy();
    cleanup();
    people.are = [{ user_id: 'me' }];
    await openSet();
    fireEvent.click(keyButton());
    up();
    expect(screen.queryByText(said)).toBeNull();
  });

  it('not written: it goes back, and says so', async () => {
    saveSetlistKey.mockResolvedValue({ error: Object.assign(new Error('nope'), { code: '42501' }) });
    await openSet();
    fireEvent.click(keyButton());
    up();
    expect(spokenName()).toContain('1 semitone up');
    await waitFor(() => expect(spokenName()).toBe('Key in this setlist: G, Superstition'), { timeout: 3000 });
  });

  const sheet = () => screen.getByRole('dialog', { name: 'Key in this setlist' });
  const waits = () => readLiveOutbox('me').map((o) => o.kind === 'setKey' && [o.rowId, o.was, o.key]);

  it('Done sends it at once; so does the X, and the app going away', async () => {
    await openSet();
    fireEvent.click(keyButton());
    up();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(saveSetlistKey).toHaveBeenCalledTimes(1), { timeout: 400 });
    fireEvent.click(keyButton());
    up();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(saveSetlistKey).toHaveBeenCalledTimes(2), { timeout: 400 });
    fireEvent.click(keyButton());
    up();
    window.dispatchEvent(new Event('pagehide'));
    await waitFor(() => expect(saveSetlistKey).toHaveBeenCalledTimes(3), { timeout: 400 });
    expect(saveSetlistKey.mock.calls.map((c) => c[1])).toEqual(['Ab', 'A', 'Bb']);
  });

  it('closed before the server answers: the new key is there when the setlist opens again, and goes then', async () => {
    let answer = (_: { error: null }) => {};
    saveSetlistKey.mockReturnValue(new Promise((r) => (answer = r)));
    await openSet();
    fireEvent.click(keyButton());
    up();
    up();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
    expect(waits()).toEqual([['ss-1', null, 'A']]);
    cleanup();
    // The server still says the old one.
    await openSet();
    expect(spokenName()).toContain('A, 2 semitones up from G');
    expect(waits()).toEqual([['ss-1', null, 'A']]);
    answer({ error: null });
    await waitFor(() => expect(waits()).toEqual([]));
    expect(spokenName()).toContain('A, 2 semitones up from G');
  });

  it('back to the key it had before anything went: nothing is sent', async () => {
    await openSet();
    fireEvent.click(keyButton());
    up();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Back to G' }));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
    expect(waits()).toEqual([]);
    await new Promise((r) => setTimeout(r, 50));
    expect(saveSetlistKey).not.toHaveBeenCalled();
  });

  it('somebody else changed it meanwhile: theirs is the one shown, and mine is among what wasn’t saved', async () => {
    saveSetlistKey.mockResolvedValue({ error: Object.assign(new Error('x'), { code: 'BW_SETLIST_CONFLICT', theirs: 'E' }) });
    await openSet();
    fireEvent.click(keyButton());
    up();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(spokenName()).toContain('E, 3 semitones down from G'));
    expect(readRefusedLiveOps('me')).toMatchObject([{ kind: 'setKey', rowId: 'ss-1', title: 'Superstition', set: 'Rooftop set', key: 'Ab', reason: 'changed', theirs: 'E' }]);
    expect(waits()).toEqual([]);
  });

  it('the sheet is as light or dark as the setlist under it', async () => {
    await openSet();
    fireEvent.click(keyButton());
    expect(sheet().className).toContain('bg-background');
    expect(sheet().querySelector('.dark')).toBeNull();
  });
});

describe('from somewhere else', () => {
  it('a gig’s song: in the gig’s setlist; Back is the gig', async () => {
    const back = vi.fn();
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', back });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect((await page()).textContent).toContain('2 of 3 · Rooftop set'));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('Play setlist pressed on the gig: only for this person, and nothing starts until Play is pressed here (E5)', async () => {
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', gig: true, start: true, back: vi.fn() });
    render(<SetlistManagerView onClose={() => {}} />);
    await waitFor(async () => expect((await page()).querySelector('[data-song-soon="tap"]')?.textContent).toContain('Only for you'));
  });

  it('the setlist can’t be read, or the song isn’t in it any more: the song alone', async () => {
    svc.getSetlist.mockResolvedValue({ data: null, error: new Error('nope') });
    openSongAt({ id: 's1', page: true, setlistId: 'sl-1', back: vi.fn() });
    render(<SetlistManagerView onClose={() => {}} />);
    const p = await page();
    expect(within(p).getByRole('heading', { name: 'Superstition' })).toBeTruthy();
    expect(p.textContent).not.toContain(' of 3');
  });

  it('To practice: its page at once, saying it loads, never the list; then the song; Back once', async () => {
    let answer!: (v: unknown) => void;
    svc.getSongs.mockReturnValue(new Promise((r) => (answer = r)));
    const back = vi.fn();
    openSongAt({ id: 's3', page: true, title: 'Valerie', back });
    render(<SetlistManagerView onClose={() => {}} />);
    const dialog = await screen.findByRole('dialog', { name: 'Valerie' });
    expect(within(dialog).getByRole('status').textContent).toContain('Loading');
    await act(async () => answer({ data: songs, error: null }));
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('To practice: what was said at the rehearsals is already open; from the list it is one line', async () => {
    openSongAt({ id: 's3', page: true, title: 'Valerie', practise: true, back: vi.fn() });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('group', { name: 'From rehearsals' }) as HTMLDetailsElement).open).toBe(true);
    fireEvent.click(within(await page()).getByRole('button', { name: 'Back', hidden: true }));
    cleanup();
    openSongAt({ id: 's3', page: true });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('group', { name: 'From rehearsals' }) as HTMLDetailsElement).open).toBe(false);
  });

  it('not in the band any more: it says so, with the way back', async () => {
    const back = vi.fn();
    openSongAt({ id: 'gone', page: true, title: 'Lantern Street', back });
    render(<SetlistManagerView onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('isn’t in the band’s repertoire any more');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Lantern Street' })).getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('the screen changes size (a tablet turned, a foldable opened)', () => {
  const root = document.documentElement;
  const size = (wide: boolean) =>
    act(() => {
      for (const a of ['data-bw-two-pane', 'data-bw-wide']) root.toggleAttribute(a, wide);
      window.dispatchEvent(new Event('bwlayout'));
    });
  afterEach(() => size(false));

  it('the open editor stays, with what was typed and the cursor', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click((await screen.findAllByText('Valerie'))[0]);
    fireEvent.click(within(await page()).getByRole('button', { name: 'Options', hidden: true }));
    fireEvent.click(await screen.findByRole('button', { name: /^Edit song/, hidden: true }));
    // The pencil opens on what was being read, the words: the title is on Details.
    fireEvent.click(await screen.findByRole('tab', { name: 'Details' }));
    const title = () => document.querySelector<HTMLInputElement>('[data-editor-title]')!;
    await waitFor(() => expect(title()).toBeTruthy());
    title().focus();
    fireEvent.change(title(), { target: { value: 'Valerie (take two)' } });
    title().setSelectionRange(3, 3);
    fireEvent.keyUp(title());
    for (const wide of [true, false]) {
      size(wide);
      expect(!!screen.queryByTestId('repertoire-hub')).toBe(wide);
      await waitFor(() => expect(title()?.value).toBe('Valerie (take two)'));
      await waitFor(() => expect(document.activeElement).toBe(title()));
      expect(title().selectionStart).toBe(3);
      expect(screen.queryByText(/Your unsaved changes are back/)).toBeNull();
    }
  });
});
