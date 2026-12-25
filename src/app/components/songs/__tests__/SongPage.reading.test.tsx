import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const me = vi.hoisted(() => ({ instrument: 'Guitar' }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'me', instrument: me.instrument }] }, isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [{ id: 'n1', song_id: 'song-1', anchor: { type: 'song' }, body: 'Breathe before the bridge, all of it' }], files: [] }),
}));
vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  getSongUsage: vi.fn(async () => ({ setlists: ['Wedding main set', 'Friday club'], gigs: [] })),
}));
const lyricsSpy = vi.hoisted(() => vi.fn());
vi.mock('@/lib/lyrics', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lyrics')>()), openLyrics: lyricsSpy }));

import { SongPage, type SongPageProps } from '../SongPage';
import type { Song } from '@/lib/services/songs';

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Harbor Lights',
  artist: 'Nora Whitfield',
  key: 'Ebm',
  bpm: 88,
  time_signature: '4/4',
  duration_seconds: 228,
  status: 'learning',
  priority: 'normal',
  lyrics: '## Verse 1\n[Ebm7]Harbor lights are [Ab7]burning low\nEvery boat is coming home',
  notes: 'Capo 2 on acoustic.',
  audio_url: 'https://example.com/harbor.mp3',
} as unknown as Song;
const props = (over: Partial<SongPageProps> = {}): SongPageProps => ({
  song,
  isAdmin: true,
  pane: false,
  onClose: vi.fn(),
  onPlay: vi.fn(),
  onOpenChart: vi.fn(),
  onEdit: vi.fn(),
  onSuggestChange: vi.fn(),
  onSetStatus: vi.fn(),
  onDelete: vi.fn(),
  onOpenExternal: vi.fn(),
  ...over,
});
const page = () => screen.getByTestId('song-reading');
const bar = (side: 'top' | 'bottom') => page().querySelector<HTMLElement>(`[data-menu="${side}"]`)!;
const away = () => bar('top').hasAttribute('data-away') && bar('bottom').hasAttribute('data-away');
const music = () => page().querySelector<HTMLElement>('[data-song-body]')!;
/** A finger's click: a keyboard's or a screen reader's has no count. */
const tap = (el: Element) => fireEvent.click(el, { detail: 1 });
const known = () => localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  me.instrument = 'Guitar';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  lyricsSpy.mockClear();
  localStorage.clear();
});

describe('the flag', () => {
  it('off (also without a word about it): today’s page', () => {
    localStorage.removeItem('bw-song-page-v2');
    render(<SongPage {...props()} />);
    expect(screen.queryByTestId('song-reading')).toBeNull();
    expect(screen.getByRole('button', { name: /^Practice/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Editor' })).toBeTruthy();
  });
});

describe('the song opens on the music', () => {
  it('menus away: only the title, the notes, the song and Play', () => {
    known();
    render(<SongPage {...props()} />);
    expect(away()).toBe(true);
    // Off the page for everyone: no focus, no screen reader.
    for (const side of ['top', 'bottom'] as const) {
      expect(bar(side).hasAttribute('inert')).toBe(true);
      expect(bar(side).getAttribute('aria-hidden')).toBe('true');
    }
    expect(within(page()).getByRole('heading', { level: 1 }).textContent).toContain('Harbor Lights');
    expect(page().textContent).toContain('Capo 2 on acoustic.');
    expect(page().textContent).toContain('Breathe before the bridge, all of it');
    expect(within(page()).getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('a tap on the page brings the menus, another puts them away, a tap on a button does neither', () => {
    known();
    render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(false);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(true);
  });

  it('scrolling puts the menus away and never brings them back', () => {
    known();
    render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    const now = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 5000);
    const scroll = (y: number) => {
      Object.defineProperty(music(), 'scrollTop', { value: y, configurable: true });
      fireEvent.scroll(music());
    };
    scroll(100);
    scroll(102);
    expect(away()).toBe(false);
    scroll(110);
    expect(away()).toBe(true);
    scroll(40);
    scroll(0);
    expect(away()).toBe(true);
    now.mockRestore();
  });

  it('the first songs show the menus for a moment, then say how to call them; not once they are known', () => {
    vi.useFakeTimers();
    const { unmount } = render(<SongPage {...props()} />);
    expect(away()).toBe(false);
    act(() => void vi.advanceTimersByTime(2300));
    expect(away()).toBe(true);
    expect(page().textContent).toContain('Tap the page for Back, views, and options');
    act(() => void vi.advanceTimersByTime(3100));
    expect(page().textContent).not.toContain('Tap the page for Back');
    unmount();
    // The same song again: not a second time.
    render(<SongPage {...props()} />);
    expect(away()).toBe(true);
  });

  it('keyboard: Tab brings the menus and they stay; the title brings them and gives focus to Back', async () => {
    known();
    render(<SongPage {...props()} />);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(away()).toBe(false);
    fireEvent.pointerDown(window);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(true);
    // A screen reader's click on the title.
    fireEvent.click(within(page()).getByRole('button', { name: /^Show the menus · Harbor Lights/ }), { detail: 0 });
    expect(away()).toBe(false);
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Back'));
  });

  it('Play opens what Practice opens today, from the menu and from the page', () => {
    known();
    const p = props();
    render(<SongPage {...p} />);
    fireEvent.click(within(page()).getByRole('button', { name: 'Play' }));
    expect(lyricsSpy).toHaveBeenCalledWith(expect.objectContaining({ songId: 'song-1', practice: expect.objectContaining({ bpm: 88 }) }));
    expect(p.onPlay).toHaveBeenCalledWith(song);
  });
});

describe('the views', () => {
  const view = () => within(page()).getByRole('tabpanel').getAttribute('data-view');
  it.each([
    ['Vocals', 'lyrics'],
    ['Guitar', 'chords'],
    ['Drums', 'structure'],
  ])('%s opens on %s', (instrument, expected) => {
    known();
    me.instrument = instrument;
    render(<SongPage {...props()} />);
    expect(view()).toBe(expected);
  });

  it('Am takes the chords off the words, on every song', () => {
    known();
    const { unmount } = render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    const am = within(page()).getByRole('button', { name: 'Chords' });
    expect(am.getAttribute('aria-pressed')).toBe('true');
    tap(am);
    expect(view()).toBe('lyrics');
    unmount();
    render(<SongPage {...props({ song: { ...song, id: 'song-2' } as Song })} />);
    expect(view()).toBe('lyrics');
  });

  it('the same view picked on three songs is where songs open from now on, and Undo takes it back', () => {
    known();
    for (const id of ['a', 'b', 'c']) {
      cleanup();
      render(<SongPage {...props({ song: { ...song, id } as Song })} />);
      expect(view()).toBe('chords');
      tap(within(music()).getByRole('tabpanel'));
      tap(screen.getByRole('tab', { name: 'Chart' }));
    }
    const said = document.querySelector<HTMLElement>('[data-learned]')!;
    expect(said.textContent).toContain('Songs now open on Chart');
    fireEvent.click(within(said).getByRole('button', { name: 'Undo' }));
    expect(document.querySelector('[data-learned]')).toBeNull();
    cleanup();
    render(<SongPage {...props({ song: { ...song, id: 'd' } as Song })} />);
    expect(view()).toBe('chords');
  });

  it('My setup sets what songs open on, and says why', async () => {
    known();
    render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    const sheet = await screen.findByRole('dialog', { name: 'My setup' });
    expect(sheet.textContent).toContain('The lyrics, until you choose another.');
    const open = within(sheet).getAllByText('Chart').slice(-1)[0];
    fireEvent.click(open.closest('button')!);
    expect(sheet.textContent).toContain('Your choice, on every song.');
    expect(view()).toBe('structure');
  });

  it('my key moves the chords from the quick row', () => {
    known();
    render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    tap(page().querySelector('[data-q="key"]')!);
    tap(within(page()).getByRole('button', { name: 'Transpose up a semitone' }));
    expect(music().textContent).toContain('Em7');
    expect(bar('top').textContent).toContain('Em (+1)');
    tap(within(page()).getByRole('button', { name: 'Done' }));
    expect(page().querySelector('[data-quick]')).toBeTruthy();
  });
});

describe('Options', () => {
  const options = async () => {
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'Options' }));
    // The page and its menu have the song's name both: the menu is the one with the details.
    return (await screen.findByRole('list', { name: 'Song details' })).closest<HTMLElement>('[role="dialog"]')!;
  };
  it('admins: the song’s details, editing, files, notes, status, delete', async () => {
    known();
    const p = props();
    render(<SongPage {...p} />);
    const sheet = await options();
    const chips = within(sheet).getByRole('list', { name: 'Song details' }).textContent;
    for (const c of ['Ebm', '88 BPM', '4/4', '3:48', 'Learning']) expect(chips).toContain(c);
    await waitFor(() => expect(sheet.textContent).toContain('Nora Whitfield · In 2 setlists'));
    for (const name of [/^Mark as ready/, /^Edit song/, /^Files/, /^Band note/, /^My note/, /^Open in Ultimate Guitar/, /^Delete/]) expect(within(sheet).getByRole('button', { name })).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: /^Suggest a change/ })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Delete/ }));
    expect(p.onDelete).toHaveBeenCalled();
  });

  it('members: Suggest a change is the first thing there; no editing, no delete', async () => {
    known();
    const p = props({ isAdmin: false });
    render(<SongPage {...p} />);
    const sheet = await options();
    const names = within(sheet).getAllByRole('button').map((b) => b.textContent ?? '').filter((x) => x && x !== 'Close');
    expect(names[0]).toMatch(/^Suggest a change/);
    for (const name of [/^Edit song/, /^Delete/, /^Band note/, /^Mark as ready/]) expect(within(sheet).queryByRole('button', { name })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Suggest a change/ }));
    expect(p.onSuggestChange).toHaveBeenCalledWith(song);
  });

  it('Files: the song’s recording and what it does, one tap from Options', async () => {
    known();
    render(<SongPage {...props({ isAdmin: false })} />);
    const sheet = await options();
    const row = within(sheet).getByRole('button', { name: /^Files/ });
    expect(row.textContent).toContain('Recording');
    fireEvent.click(row);
    const files = await screen.findByRole('dialog', { name: 'Files' });
    expect(files.textContent).toContain('harbor.mp3');
  });
});

describe('a song with nothing in it yet', () => {
  const bare = { ...song, lyrics: null, audio_url: null, notes: null } as unknown as Song;
  it('the menus are there, not over anything, and there is one clear thing to do', () => {
    const { unmount } = render(<SongPage {...props({ song: bare })} />);
    expect(bar('top').hasAttribute('data-away')).toBe(false);
    expect(within(page()).getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(within(page()).getByRole('button', { name: 'Add lyrics & chords' })).toBeTruthy();
    expect(within(page()).queryByRole('button', { name: 'Play' })).toBeNull();
    unmount();
    const p = props({ song: bare, isAdmin: false });
    render(<SongPage {...p} />);
    fireEvent.click(within(page()).getByRole('button', { name: 'Suggest the lyrics' }));
    expect(p.onSuggestChange).toHaveBeenCalled();
  });
});
