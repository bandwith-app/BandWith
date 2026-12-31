import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const me = vi.hoisted(() => ({ instrument: 'Guitar' }));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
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
import { BROKEN_CHARTS } from '@/lib/__fixtures__/brokenCharts';
import type { Song } from '@/lib/services/songs';

const FS = 'node:fs';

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

describe('a chart saved with holes', () => {
  it.each(BROKEN_CHARTS)('%s: the song opens, on its words and on its chart', (_n, chord_chart) => {
    render(<SongPage {...props({ song: { ...song, chord_chart } as unknown as Song })} />);
    expect(music().querySelector('[data-line]')).not.toBeNull();
    fireEvent.click(within(page()).getByRole('tab', { name: 'Chart', hidden: true }));
    expect(music().querySelector('[data-chart-section], [data-cell]')).not.toBeNull();
  });
});

describe('the end of the song', () => {
  it('has the menu’s room under it while the menu is out, and gives it back when it goes', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.dataset.menu === 'bottom' ? 160 : 0;
    });
    known();
    render(<SongPage {...props()} />);
    const room = () => page().querySelector<HTMLElement>('[data-menu-room]')!.style.height;
    expect(room()).toBe('');
    tap(within(music()).getByRole('tabpanel'));
    expect(parseFloat(room())).toBeGreaterThan(100);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(true);
    expect(room()).toBe('');
    height.mockRestore();
  });
});

describe('a long name on a small phone', () => {
  it('the head under the menu is as tall as the menu, so the first line is in sight and nothing moves', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'HEADER' ? 122 : 0;
    });
    render(<SongPage {...props()} />);
    const root = screen.getByTestId('song-reading');
    expect(root.style.getPropertyValue('--head-h')).toBe('122px');
    expect(root.querySelector<HTMLElement>('[data-song-head] > div')!.getAttribute('style')).toMatch(/max\(.*60px.*--head-h/);
    height.mockRestore();
  });
  it('with no status bar over it (the Duo open, a computer) the title keeps 12 px from the edge, the menu over it too', async () => {
    render(<SongPage {...props()} />);
    const root = screen.getByTestId('song-reading');
    const top = (at: string) => root.querySelector<HTMLElement>(at)!.getAttribute('style');
    expect(top('[data-song-head]')).toMatch(/padding-top: var\(--song-top\)/);
    expect(top('[data-menu="top"] > header')).toMatch(/padding-top: var\(--song-top\)/);
    const css = ((await import(/* @vite-ignore */ FS)) as { readFileSync(p: string, e: string): string }).readFileSync('src/styles/song-reading.css', 'utf8');
    expect(css).toMatch(/--song-top: max\(var\(--safe-top, 0px\), 12px\)/);
  });
});

describe('a notification about the song', () => {
  const lit = (el: Element | null) => el?.hasAttribute('data-spot-around');
  const spot = (fields: string[]) => ({ id: 'song-1', fields, n: 1, ready: true });

  it('the key or the tempo: its line under the title', () => {
    render(<SongPage {...props({ spot: spot(['key', 'tempo']) })} />);
    const all = [...document.querySelectorAll('[data-spot-around]')].map((el) => el.textContent);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/88 BPM/);
    expect(screen.queryByRole('list', { name: 'Files' })).toBeNull();
  });

  it('its files: their sheet opens and the list is what is lit, not the title behind it', async () => {
    render(<SongPage {...props({ spot: spot(['media']) })} />);
    expect(lit(await screen.findByRole('list', { name: 'Files' }))).toBe(true);
    expect(lit(page().querySelector('h1'))).toBe(false);
  });

  it('its last file taken away: no empty sheet, the title', () => {
    render(<SongPage {...props({ song: { ...song, audio_url: undefined } as Song, spot: spot(['media']) })} />);
    expect(screen.queryByRole('dialog', { name: /Files/ })).toBeNull();
    expect(lit(page().querySelector('h1'))).toBe(true);
  });
});

describe('the flag', () => {
  it('without a word about it (2.0): the new page', () => {
    localStorage.removeItem('bw-song-page-v2');
    render(<SongPage {...props()} />);
    expect(screen.getByTestId('song-reading')).toBeTruthy();
  });

  it('switched off: the page from before', () => {
    localStorage.setItem('bw-song-page-v2', 'off');
    render(<SongPage {...props()} />);
    expect(screen.queryByTestId('song-reading')).toBeNull();
    expect(screen.getByRole('button', { name: /^Practice/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Editor' })).toBeTruthy();
  });
});

describe('the song opens on the music', () => {
  it('menus away: only the title, the notes, the song and its two buttons', () => {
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
    expect(within(page()).getByRole('button', { name: 'Show the menu' }).textContent).toBe('');
    expect(within(page()).getAllByRole('button', { name: 'Play' })).toHaveLength(1);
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

  it('the way in: said in words the first two times, then a quiet button; Play and Edit are one tap after it', () => {
    render(<SongPage {...props()} />);
    expect(away()).toBe(true);
    for (const time of [1, 2]) {
      const words = within(page()).getByRole('button', { name: 'Show the menu' });
      expect(words.textContent).toBe('Show the menu');
      expect(words.getAttribute('aria-expanded'), `time ${time}`).toBe('false');
      tap(words);
      expect(away()).toBe(false);
      expect(within(page()).getByRole('button', { name: 'Play' })).toBeTruthy();
      expect(within(page()).getByRole('button', { name: 'My pencil' })).toBeTruthy();
      tap(within(music()).getByRole('tabpanel'));
      expect(away()).toBe(true);
    }
    expect(within(page()).getByRole('button', { name: 'Show the menu' }).textContent).toBe('');
  });

  it('the pencil opens the editor on the part used last, Details the first time; closed with changes, the page says a draft waits and goes back to it', async () => {
    known();
    const chart = { v: 1, title: 'Harbor Lights', sections: [{ label: 'A', bars: [{ chords: ['Eb-7'] }, { chords: ['Ab7'] }] }] };
    const both = { ...song, chord_chart: chart } as unknown as Song;
    render(<SongPage {...props({ song: both })} />);
    const editor = () => screen.getByTestId('song-editor');
    // Edit song is in Options, under the pencil (365).
    const open = () => {
      tap(within(page()).getByRole('button', { name: 'Options', hidden: true }));
      fireEvent.click(screen.getByRole('button', { name: /^Edit song/, hidden: true }));
    };
    const shut = () => fireEvent.click(within(editor()).getByRole('button', { name: 'Close the editor' }));
    // Whatever is being read, the first time ever is Details.
    open();
    expect(editor().dataset.editor).toBe('details');
    fireEvent.click(within(editor()).getByRole('tab', { name: 'Lyrics & chords' }));
    shut();
    expect(within(page()).queryByText('Draft kept')).toBeNull();
    fireEvent.click(within(page()).getByRole('tab', { name: 'Chart', hidden: true }));
    open();
    expect(editor().dataset.editor).toBe('words');
    fireEvent.click(within(editor()).getByRole('tab', { name: 'Details' }));
    fireEvent.change(within(editor()).getByLabelText('Artist'), { target: { value: 'June Calloway' } });
    shut();
    const row = within(page()).getByRole('button', { name: /^Draft kept/ });
    expect(row.textContent).toContain('Not saved for the band yet');
    fireEvent.click(row);
    expect(within(editor()).getByText('Your unsaved changes are back.')).toBeTruthy();
    fireEvent.click(within(editor()).getByRole('button', { name: 'Discard' }));
    shut();
    await waitFor(() => expect(within(page()).queryByText('Draft kept')).toBeNull());
  });

  it('a member’s way in is the same, and there is nothing to edit behind it', () => {
    render(<SongPage {...props({ isAdmin: false })} />);
    tap(within(page()).getByRole('button', { name: 'Show the menu' }));
    expect(within(page()).queryByRole('button', { name: 'Edit song' })).toBeNull();
  });

  it('keyboard: Tab brings the menus and they stay; the way in brings them and gives focus to Back', async () => {
    known();
    render(<SongPage {...props()} />);
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(away()).toBe(false);
    fireEvent.pointerDown(window);
    tap(within(music()).getByRole('tabpanel'));
    expect(away()).toBe(true);
    // A screen reader's click.
    fireEvent.click(within(page()).getByRole('button', { name: 'Show the menu' }), { detail: 0 });
    expect(away()).toBe(false);
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Back'));
  });

  it('the band’s note is whole, before the music, with nothing to open', () => {
    known();
    render(<SongPage {...props({ song: { ...song, notes: 'Capo 2 on acoustic.\nDrums out until the second chorus.' } as Song })} />);
    const note = within(page()).getByRole('note', { name: 'Band note' });
    expect(note.textContent).toBe('Capo 2 on acoustic.\nDrums out until the second chorus.');
    expect(note.querySelector('button, .truncate')).toBeNull();
  });

  it('the band’s signs, saved on the song, are on its words', () => {
    known();
    const band_marks = { signs: [{ a: 'harbor lights are burning low|0|3', w: 'burning', l: 1, t: 'Soft' }] };
    render(<SongPage {...props({ song: { ...song, band_marks } as Song })} />);
    expect([...page().querySelectorAll('[data-cue]')].map((x) => x.textContent)).toEqual(['Soft']);
    cleanup();
    render(<SongPage {...props()} />);
    expect(page().querySelector('[data-cue]')).toBeNull();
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

  it('Chords takes the chords off the words, on every song, and says which way it is', () => {
    known();
    const { unmount } = render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    const am = within(page()).getByRole('button', { name: 'Chords' });
    expect(am.textContent).toBe('Chords');
    expect(am.getAttribute('aria-pressed')).toBe('true');
    expect(am.title).toBe('Hide the chords');
    tap(am);
    expect(view()).toBe('lyrics');
    expect(am.getAttribute('aria-pressed')).toBe('false');
    expect(am.title).toBe('Show the chords');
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
    // Never proposed again, not even after a choice in My setup.
    tap(within(music()).getByRole('tabpanel'));
    tap(within(page()).getByRole('button', { name: 'My setup' }));
    const sheet = screen.getByRole('dialog', { name: 'My setup' });
    fireEvent.click(within(sheet).getAllByText('Lyrics').slice(-1)[0].closest('button')!);
    for (const id of ['e', 'f', 'g', 'h']) {
      cleanup();
      render(<SongPage {...props({ song: { ...song, id } as Song })} />);
      tap(within(music()).getByRole('tabpanel'));
      tap(screen.getByRole('tab', { name: 'Chart' }));
      expect(document.querySelector('[data-learned]')).toBeNull();
    }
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
    expect(bar('top').textContent).toContain('Em +1');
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
  const rows = (sheet: HTMLElement) => [...sheet.querySelectorAll<HTMLElement>('[data-action]')].map((x) => x.dataset.action);
  const more = (sheet: HTMLElement) => {
    fireEvent.click(within(sheet).getByRole('button', { name: /^More/ }));
    return screen.getByRole('dialog', { name: 'More' });
  };

  it('admins: the song’s details, and a few rows (what Live still misses among them); what is rare is in More, and its row says what is inside', async () => {
    known();
    const p = props();
    render(<SongPage {...p} />);
    const sheet = await options();
    const chips = within(sheet).getByRole('list', { name: 'Song details' }).textContent;
    for (const c of ['E♭m', '88 BPM', '4/4', '3:48', 'Learning']) expect(chips).toContain(c);
    await waitFor(() => expect(sheet.textContent).toContain('Nora Whitfield · In 2 setlists'));
    expect(rows(sheet)).toEqual(['pencil', 'edit', 'ask-practise', 'live', 'notes', 'files', 'more']);
    expect(within(sheet).getByRole('button', { name: /^More/ }).textContent).toBe('MorePlay from a point · Open in Ultimate Guitar · Delete');
    const rest = more(sheet);
    expect(rows(rest)).toEqual(['points', 'ug', 'delete']);
    fireEvent.click(within(rest).getByRole('button', { name: /^Delete/ }));
    expect(p.onDelete).toHaveBeenCalled();
  });

  // Owner, Dec 26: what the signs mean is in the Academy, never under the music.
  it('a chart on the page: its signs are explained in the Academy, from More; nothing about them on the page', async () => {
    known();
    render(<SongPage {...props()} />);
    let sheet = await options();
    expect(rows(more(sheet))).not.toContain('signs');
    cleanup();
    render(<SongPage {...props()} />);
    tap(within(music()).getByRole('tabpanel'));
    tap(screen.getByRole('tab', { name: 'Chart' }));
    expect(music().querySelector('details, dl')).toBeNull();
    tap(within(page()).getByRole('button', { name: 'Options' }));
    sheet = (await screen.findByRole('list', { name: 'Song details' })).closest<HTMLElement>('[role="dialog"]')!;
    const rest = more(sheet);
    expect(rows(rest).slice(0, 2)).toEqual(['points', 'signs']);
    fireEvent.click(within(rest).getByRole('button', { name: /^Chart symbols/ }));
    await waitFor(() => expect(document.querySelector<HTMLIFrameElement>('iframe[src*="#/a/chart-symbols"]')).toBeTruthy());
  });

  it('Ready to play: something to fix is among the first rows and says how many; ready, it is in More', async () => {
    known();
    localStorage.setItem('bw-live-v2', 'on');
    render(<SongPage {...props({ song: { ...song, bpm: undefined } as Song })} />);
    const sheet = await options();
    expect(rows(sheet)).toEqual(['pencil', 'edit', 'ask-practise', 'live', 'notes', 'files', 'more']);
    expect(within(sheet).getByRole('button', { name: /^Ready to play/ }).textContent).toMatch(/things? to fix/);
    cleanup();
    render(<SongPage {...props({ song: { ...song, audio_url: undefined, lyrics: '## Verse\n♪ [C] [F]\nHarbor lights are\nburning low' } as Song })} />);
    const fine = await options();
    expect(rows(fine)).toEqual(['pencil', 'edit', 'ask-practise', 'notes', 'files', 'more']);
    expect(within(more(fine)).getByRole('button', { name: /^Ready to play/ }).textContent).toContain('Ready');
  });

  it('the status is changed where it is read, with one button for a screen reader', async () => {
    known();
    const p = props();
    render(<SongPage {...p} />);
    const sheet = await options();
    const chip = within(sheet).getByRole('button', { name: 'Learning: change the status' });
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(within(sheet).getByText('Ready').closest('button')!);
    expect(p.onSetStatus).toHaveBeenCalledWith(song, 'ready');
  });

  it('a suggested song: the same chip approves it, and says so', async () => {
    known();
    const suggested = { ...song, status: 'suggested' } as Song;
    const p = props({ song: suggested });
    render(<SongPage {...p} />);
    const sheet = await options();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Suggested: change the status' }));
    expect(sheet.textContent).toContain('Pick one to approve it for the band.');
    fireEvent.click(within(sheet).getByText('Learning').closest('button')!);
    expect(p.onSetStatus).toHaveBeenCalledWith(suggested, 'learning');
  });

  it('Notes: one row that says which exist; inside, who sees each', async () => {
    known();
    render(<SongPage {...props()} />);
    const sheet = await options();
    const row = within(sheet).getByRole('button', { name: /^Notes/ });
    expect(row.textContent).toBe('NotesBand note · My note');
    fireEvent.click(row);
    const notes = screen.getByRole('dialog', { name: 'Notes' });
    const all = within(notes).getByRole('region', { name: 'Everyone in the band' });
    expect(all.textContent).toContain('Capo 2 on acoustic.');
    expect(within(all).getByRole('button', { name: 'Edit the band note' })).toBeTruthy();
    const mine = within(notes).getByRole('region', { name: 'Only you' });
    expect(mine.textContent).toContain('Breathe before the bridge, all of it');
    expect(within(mine).getByRole('button', { name: 'Edit my note' })).toBeTruthy();
  });

  it('members: my pencil, then Suggest a change; they read the band’s note and the status', async () => {
    known();
    const p = props({ isAdmin: false });
    render(<SongPage {...p} />);
    const sheet = await options();
    expect(rows(sheet)).toEqual(['pencil', 'suggest', 'ask-practise', 'live', 'notes', 'files', 'more']);
    expect(within(sheet).getByRole('list', { name: 'Song details' }).textContent).toContain('Learning');
    expect(within(sheet).queryByRole('button', { name: /status/ })).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Suggest a change/ }));
    // The song's own editor, in the page's place, and what is under the title says whose it is.
    const editor = await screen.findByTestId('song-editor');
    expect(editor.textContent).toContain('Your suggestion');
    expect(p.onSuggestChange).not.toHaveBeenCalled();
    fireEvent.click(within(editor).getByRole('button', { name: 'Close the editor' }));
    const again = await options();
    expect(rows(more(again))).toEqual(['points', 'ug']);
  });

  it('a member reads the band’s note, and has no button to change it', async () => {
    known();
    render(<SongPage {...props({ isAdmin: false })} />);
    fireEvent.click(within(await options()).getByRole('button', { name: /^Notes/ }));
    const all = within(screen.getByRole('dialog', { name: 'Notes' })).getByRole('region', { name: 'Everyone in the band' });
    expect(all.textContent).toContain('Capo 2 on acoustic.');
    expect(within(all).queryByRole('button')).toBeNull();
  });

  it('a song of My songs: nothing about a band; its card is first in what scrolls, its row after Edit', async () => {
    known();
    const act1 = vi.fn();
    render(<SongPage {...props({ mySongs: { own: true, state: <button type="button">Only you</button>, action: { key: 'mine', label: 'Your song, your bands', onSelect: act1 } } })} />);
    const card = within(music()).getByRole('button', { name: 'Only you' });
    expect(card.compareDocumentPosition(within(music()).getByRole('note')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const sheet = await options();
    expect(rows(sheet)).toEqual(['pencil', 'edit', 'mine', 'live', 'notes', 'files', 'more']);
    expect(within(sheet).getByRole('button', { name: /^Edit song/ }).textContent).toContain('Only you see this song');
    expect(sheet.textContent).not.toMatch(/whole band|band note|suggest/i);
    // One note left: no page in between.
    fireEvent.click(within(sheet).getByRole('button', { name: /^My note/ }));
    expect(screen.queryByRole('dialog', { name: 'Notes' })).toBeNull();
  });

  it('a song of My songs plays its band’s recording, says whose it is, and never saves it as its own', async () => {
    known();
    const onSuggestChange = vi.fn();
    const files = { audio_url: 'https://example.com/velvet-take.mp3', recordingFrom: 'Velvet Static', recordingBandId: 'velvet', chart_url: null, chartFrom: '', score: null };
    render(<SongPage {...props({ song: { ...song, audio_url: null } as unknown as Song, onSuggestChange, mySongs: { own: true, files } })} />);
    const sheet = await options();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Files/ }));
    const list = await screen.findByRole('dialog', { name: 'Files' });
    expect(list.textContent).toContain('velvet-take.mp3');
    expect(list.textContent).toContain('From Velvet Static');
    // Its editor opens on the song as it is saved: no recording of its own.
    fireEvent.click(within(list).getByRole('button', { name: 'Add a file' }));
    await waitFor(() => expect(screen.queryByTestId('song-reading')).toBeNull());
    expect(document.body.textContent).not.toContain('velvet-take.mp3');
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
    // The page's main button, in its bar at the foot (2.0), once.
    const add = within(page()).getByRole('button', { name: 'Add lyrics' });
    expect(bar('bottom').contains(add)).toBe(true);
    expect(add.getAttribute('data-variant')).toBe('primary');
    expect(within(page()).queryByRole('button', { name: 'Play' })).toBeNull();
    unmount();
    const p = props({ song: bare, isAdmin: false });
    render(<SongPage {...p} />);
    fireEvent.click(within(page()).getByRole('button', { name: 'Suggest the lyrics' }));
    expect(screen.getByTestId('song-editor').querySelector('[data-editor-step="words"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send to the admins' })).toBeTruthy();
  });
});
