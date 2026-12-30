/**
 * Repertoire on a tablet on its side and a computer (owner, Dec 27): the list, and beside it always a song or
 * a setlist: the one being learned first. Shown by itself it plays nothing, takes no focus, is no step of Back.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const now = vi.hoisted(() => ({ admin: true, shell: 'rail' as 'rail' | 'top', band: { id: 'band-1', name: 'Velvet Static', members: [] } }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: now.band, bands: [{ id: 'band-1', name: 'Velvet Static' }, { id: 'band-2', name: 'Night Owls' }], isAdmin: now.admin });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => now.shell }));
// HubLayout reads the window itself: the same wide one.
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return {
    ...real,
    useRailLayout: () => {
      const layout = real.useRailLayout();
      return now.shell === 'rail' ? { ...layout, wide: true, rail: false, twoPane: true, navDock: 'left' as const } : layout;
    },
  };
});
const places = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/app/components/mysongs/RepertoirePlaces', async (o) => {
  const real = await o<typeof import('@/app/components/mysongs/RepertoirePlaces')>();
  return { ...real, useRepertoirePlace: (...a: Parameters<typeof real.useRepertoirePlace>) => { const its = real.useRepertoirePlace(...a); return places.value ?? its; } };
});
const song = (id: string, title: string, status = 'ready') => ({ id, band_id: 'band-1', title, artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, status, genre: null, lyrics: `## Verse\n[G]${title} words` });
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlist: vi.fn(), getSetlists: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  ...svc,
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
import { __resetPracticeSession, practiceSession } from '@/lib/practiceSession';
import { handleBackFromStack } from '@/lib/backStack';
import { askSpot, clearSpot, spotGoneLine } from '@/lib/spotlight';
import { SITE_SETLIST_EVENT } from '@/lib/siteSetlist';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { closeSongSuggestions, openSongSuggestions, songSuggestionsOpen, useSongSuggestionsScreen } from '@/lib/services/songSuggestions';
import { REPERTOIRE_LIST, openSongAt, takeSongTarget } from '@/lib/songEdit';

vi.setConfig({ testTimeout: 20_000 });
const songs = [song('s1', 'Superstition'), song('s2', 'Ferry Lights'), song('s3', 'Valerie', 'learning')];
beforeEach(() => {
  localStorage.setItem('bw-song-page-v2', 'on');
  svc.getSongs.mockResolvedValue({ data: songs, error: null });
  svc.getSetlists.mockResolvedValue({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 1 }, { id: 'sl-2', band_id: 'band-1', name: 'Wedding set', song_count: 1 }], error: null });
  svc.getSetlist.mockImplementation(async (id: string) => ({
    data: { id, band_id: 'band-1', name: id === 'sl-1' ? 'Rooftop set' : 'Wedding set', songs: [{ id: `ss-${id}`, setlist_id: id, song_id: 's2', position: 0, set_number: 1, key: null, song: songs[1] }] },
    error: null,
  }));
});
afterEach(() => {
  cleanup();
  takeSongTarget();
  __resetPracticeSession();
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  now.shell = 'rail';
  now.admin = true;
  places.value = null;
  now.band = { id: 'band-1', name: 'Velvet Static', members: [] };
  localStorage.clear();
});
const beside = () => [...document.querySelectorAll<HTMLElement>('[data-bw-beside]')];
const marked = () => document.querySelector('.bw-hub-list [aria-current="true"]')?.textContent ?? '';
const shows = (words: string) => waitFor(() => expect(beside().map((b) => b.textContent).join()).toContain(words));

it('the song being learned first; it doesn’t play, take the focus or add a step of Back', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  expect(marked()).toContain('Valerie');
  expect(beside()[0].contains(document.activeElement)).toBe(false);
  expect(practiceSession()).toBeNull();
  expect(handleBackFromStack()).toBe(false);
});

it('one list: those being learned come first and say so, with no heading that costs a row', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  const rows = [...document.querySelectorAll<HTMLElement>('.bw-hub-list [data-hub-row]')];
  expect(rows.map((r) => r.textContent!.match(/Valerie|Ferry Lights|Superstition/)![0])).toEqual(['Valerie', 'Superstition', 'Ferry Lights']);
  expect(rows[0].textContent).toContain('Learning');
  expect(new Set(rows.map((r) => r.closest('ul'))).size).toBe(1);
  expect(document.querySelectorAll('.bw-hub-list h2, .bw-hub-list h3')).toHaveLength(0);
});

it('another song takes its place, and Back still leaves the page', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getAllByText('Superstition')[0]);
  await shows('Superstition words');
  await waitFor(() => expect(beside()).toHaveLength(1));
  expect(marked()).toContain('Superstition');
  expect(handleBackFromStack()).toBe(false);
});

it('Setlists: the first is open; another takes its place', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^Setlists/ }));
  await shows('Rooftop set');
  expect(marked()).toContain('Rooftop set');
  fireEvent.click(screen.getByText('Wedding set'));
  await waitFor(() => expect(beside()).toHaveLength(1));
  await shows('Wedding set');
});

it('no songs yet: nothing beside the page', async () => {
  svc.getSongs.mockResolvedValue({ data: [], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('No songs in library');
  expect(beside()).toHaveLength(0);
});

// Walk 12-30, C2: a member can only suggest, and was told to add and import.
it.each(['rail', 'top'] as const)('no songs yet, a member (%s): told what they can do, with Suggest the one action', async (shell) => {
  now.admin = false;
  now.shell = shell;
  svc.getSongs.mockResolvedValue({ data: [], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('Suggest the first song. The admins add it to the repertoire.');
  expect(document.body.textContent).not.toContain('import your song list');
  expect(screen.getAllByRole('button', { name: /suggest a song/i })).toHaveLength(1);
});

it('a suggestion, or a song being added, beside the list: no song or setlist is marked as the open one', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  expect(marked()).toContain('Valerie');
  act(() => openSongSuggestions({ bandId: 'band-1' }));
  await waitFor(() => expect(marked()).toBe(''));
  act(() => closeSongSuggestions());
  await waitFor(() => expect(marked()).toContain('Valerie'));
  fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
  await screen.findByTestId('song-add-page');
  await waitFor(() => expect(marked()).toBe(''));
});

describe('the suggestions stand beside the list (SongSuggestionsView leaves as this one does)', () => {
  const Suggestions: React.FC = () => {
    useLeavesWithList(!!useSongSuggestionsScreen(), closeSongSuggestions, { typed: true });
    return null;
  };
  beforeEach(() => document.documentElement.setAttribute('data-bw-two-pane', ''));
  afterEach(() => {
    document.documentElement.removeAttribute('data-bw-two-pane');
    act(() => closeSongSuggestions());
  });
  const draw = async () => {
    render(<><SetlistManagerView onClose={() => {}} /><Suggestions /></>);
    await shows('Valerie words');
  };
  const covered = () => {
    act(() => openSongSuggestions({ bandId: 'band-1' }));
    expect(songSuggestionsOpen()).toBe(true);
    expect(marked()).toBe('');
  };
  const row = (name: string) => [...document.querySelectorAll<HTMLElement>('.bw-hub-list [data-hub-row]')].find((r) => r.textContent!.includes(name))!;
  const leaves = async (name: string) => {
    fireEvent.click(row(name));
    await waitFor(() => expect(songSuggestionsOpen()).toBe(false));
    await waitFor(() => expect(marked()).toContain(name));
  };

  it.each(['Valerie', 'Superstition'])('a tap on the song under them, or on another, brings it in front: %s', async (name) => {
    await draw();
    covered();
    await leaves(name);
  });

  it.each(['Rooftop set', 'Wedding set'])('and so with the setlists: %s', async (name) => {
    await draw();
    fireEvent.click(screen.getByRole('tab', { name: /^Setlists/ }));
    await shows('Rooftop set');
    covered();
    await leaves(name);
  });
});

it('a setlist tapped while a song is being added: it takes its place', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
  await screen.findByTestId('song-add-page');
  const tab = screen.queryByRole('tab', { name: /^Setlists/ });
  if (!tab) throw new Error('no tabs beside Add song');
  fireEvent.click(tab);
  fireEvent.click(await screen.findByText('Wedding set'));
  await waitFor(() => expect(screen.queryByTestId('song-add-page')).toBeNull());
  await waitFor(() => expect(marked()).toContain('Wedding set'));
});

it('Add song stays on top with what is typed, turned upright and flat again', async () => {
  const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  const turn = (to: 'rail' | 'top') => {
    now.shell = to;
    rerender(<SetlistManagerView onClose={() => {}} />);
  };
  fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
  const page = await screen.findByTestId('song-add-page');
  // Nothing that opened by itself is under it either.
  await waitFor(() => expect(beside()).toHaveLength(0));
  const title = page.querySelector('input')!;
  fireEvent.change(title, { target: { value: 'Pier Lights' } });
  turn('top');
  turn('rail');
  expect(screen.getByTestId('song-add-page')).toBe(page);
  expect(page.querySelector('input')!.value).toBe('Pier Lights');
  // Two pages in one place: the later one in the document is the one seen.
  const pages = [...document.querySelectorAll('.bw-pane-detail')];
  expect(pages[pages.length - 1]).toBe(page);
  expect(beside()).toHaveLength(0);
});

it('the open song is another band’s: the new band’s first is there, not nothing', async () => {
  const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getAllByText('Superstition')[0]);
  await shows('Superstition words');
  svc.getSongs.mockResolvedValue({ data: [{ ...song('o1', 'Night Train'), band_id: 'band-2' }], error: null });
  now.band = { id: 'band-2', name: 'Night Owls', members: [] };
  rerender(<SetlistManagerView onClose={() => {}} />);
  await shows('Night Train words');
  expect(marked()).toContain('Night Train');
  expect(screen.queryByText(spotGoneLine('song'))).toBeNull();
});

it('the open song is deleted elsewhere: it is said, and another is there', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getAllByText('Superstition')[0]);
  await shows('Superstition words');
  svc.getSongs.mockResolvedValue({ data: songs.filter((s) => s.id !== 's1'), error: null });
  window.dispatchEvent(new Event(SITE_SETLIST_EVENT));
  await shows('Valerie words');
  expect(await screen.findByText(spotGoneLine('song'))).toBeTruthy();
  expect(marked()).toContain('Valerie');
});

it('“it was deleted” stays said while the first setlist opens by itself', async () => {
  svc.getSetlist.mockImplementation(async (id: string) =>
    id === 'gone' ? { data: null, error: { code: 'PGRST116' } } : { data: { id, band_id: 'band-1', name: 'Rooftop set', songs: [] }, error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  act(() => askSpot({ kind: 'setlist', id: 'gone' }, { scope: 'repertoire' }));
  clearSpot();
  await waitFor(() => expect(svc.getSetlist).toHaveBeenCalledWith('gone'));
  await shows('Rooftop set');
  expect(screen.getByText(spotGoneLine('setlist'))).toBeTruthy();
});

it('the score opened with Enter: its button goes, the focus stays in the page', async () => {
  svc.getSongs.mockResolvedValue({ data: [{ ...song('p1', 'Paper Boats'), lyrics: '', chart_url: 'https://example.com/paper-boats.png' }], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  const button = await screen.findByRole('button', { name: 'Open the score' });
  button.focus();
  fireEvent.keyDown(button, { key: 'Enter' });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Open the score' })).toBeNull());
  await waitFor(() => expect(beside()[0].contains(document.activeElement)).toBe(true));
});

/** An answer as it comes: `answer(list)` when the test says. */
const later = () => {
  let answer!: (r: { data: unknown; error: unknown }) => void;
  svc.getSongs.mockImplementationOnce(() => new Promise((r) => (answer = r)));
  return (r: { data: unknown; error: unknown }) => act(async () => answer(r));
};
const again = () => act(async () => void window.dispatchEvent(new Event(SITE_SETLIST_EVENT)));
const added = song('s9', 'Pier Lights');

it('a list asked for before a song was added answers late: the song stays, and is not called gone', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  const older = later();
  await again();
  svc.getSongs.mockResolvedValue({ data: [added, ...songs], error: null });
  await again();
  fireEvent.click((await screen.findAllByText('Pier Lights'))[0]);
  await shows('Pier Lights words');
  await older({ data: songs, error: null });
  expect(screen.queryByText('This song is no longer in the repertoire.')).toBeNull();
  await shows('Pier Lights words');
  expect(document.querySelectorAll('.bw-hub-list [data-hub-row]')).toHaveLength(4);
});

it('the first list answers after a second was asked for: it shows; the second fails: it stays', async () => {
  const [first, second] = [later(), later()];
  render(<SetlistManagerView onClose={() => {}} />);
  await waitFor(() => expect(svc.getSongs).toHaveBeenCalled());
  await again();
  await first({ data: songs, error: null });
  await shows('Valerie words');
  await second({ data: null, error: { message: 'boom' } });
  await shows('Valerie words');
  expect(document.querySelectorAll('.bw-hub-list [data-hub-row]')).toHaveLength(3);
});

it('the second fails, then the first answers: the list is there, no longer "could not load"', async () => {
  const [first, second] = [later(), later()];
  render(<SetlistManagerView onClose={() => {}} />);
  await waitFor(() => expect(svc.getSongs).toHaveBeenCalled());
  await again();
  await second({ data: null, error: { message: 'boom' } });
  await first({ data: songs, error: null });
  await shows('Valerie words');
  expect(screen.queryByText('Could not load your songs and setlists')).toBeNull();
});

it('the song shown by itself says so, for what is opened there to be over it; touched, it is the person’s', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  expect(beside()[0].dataset.bwBeside).toBe('resting');
  fireEvent.pointerDown(beside()[0]);
  await waitFor(() => expect(beside()[0].dataset.bwBeside).toBe(''));
});

it('Repertoire asked for with a song in its editor: the song is beside the list, not its editor over it', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getAllByText('Superstition')[0]);
  await shows('Superstition words');
  fireEvent.click(await within(screen.getByTestId('song-page')).findByRole('button', { name: 'Options', hidden: true }));
  fireEvent.click(await screen.findByRole('button', { name: /^Edit song/, hidden: true }));
  await screen.findByTestId('song-editor');
  act(() => void window.dispatchEvent(new Event(REPERTOIRE_LIST)));
  await waitFor(() => expect(screen.queryByTestId('song-editor')).toBeNull());
  await shows('Superstition words');
  expect(marked()).toContain('Superstition');
});

describe('upright, over the dimmed list: a song opened from a gig (Dec 29)', () => {
  const back = vi.fn();
  const scrim = () => document.querySelector<HTMLElement>('.bw-hub-scrim');
  const row = (title: string) => [...document.querySelectorAll<HTMLElement>('.bw-hub-list [data-hub-row]')].find((r) => r.textContent!.includes(title))!;
  const tapOver = (el: Element | null) => {
    (document as { elementFromPoint?: unknown }).elementFromPoint = () => el;
    fireEvent.click(scrim()!);
  };
  const fromGig = () => {
    back.mockClear();
    now.shell = 'top';
    openSongAt({ id: 's2', page: true, title: 'Ferry Lights', setlistId: 'sl-1', back });
    render(<SetlistManagerView onClose={() => {}} />);
  };
  const reading = () => screen.findByTestId('song-reading');

  it('another song tapped opens, and the gig’s Back is not pressed', async () => {
    fromGig();
    await waitFor(async () => expect((await reading()).textContent).toContain('Ferry Lights words'));
    tapOver(row('Superstition'));
    await waitFor(async () => expect((await reading()).textContent).toContain('Superstition words'));
    expect(back).not.toHaveBeenCalled();
    expect(scrim()).toBeTruthy();
  });

  it('beside the rows it closes, back to the gig', async () => {
    fromGig();
    await waitFor(async () => expect((await reading()).textContent).toContain('Ferry Lights words'));
    tapOver(null);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('another tab: its list, with nothing over it', async () => {
    fromGig();
    await waitFor(async () => expect((await reading()).textContent).toContain('Ferry Lights words'));
    tapOver(screen.getByRole('tab', { name: /^Setlists/ }));
    await waitFor(() => expect(scrim()).toBeNull());
    expect(back).not.toHaveBeenCalled();
    expect(row('Wedding set')).toBeTruthy();
  });

  it('My songs, or another band: the list goes there, with nothing over it', async () => {
    const go = vi.fn();
    const band = { id: 'band-1', name: 'Velvet Static', user_role: 'admin', members: [] };
    places.value = {
      place: 'band', band, bands: [band, { ...band, id: 'band-2', name: 'Night Owls' }], openBand: band, canAll: true, mineId: 'my-space', go, open: null, links: [],
      lists: { 'band-1': { songs, setlists: [] } }, one: [], readAll: vi.fn(), others: [], nameOf: () => 'Velvet Static', refresh: vi.fn(), failed: false, retry: vi.fn(),
    };
    fromGig();
    await waitFor(async () => expect((await reading()).textContent).toContain('Ferry Lights words'));
    tapOver(screen.getByRole('tab', { name: /My songs/ }));
    await waitFor(() => expect(scrim()).toBeNull());
    expect(go).toHaveBeenCalledWith('mine', expect.anything());
    expect(back).not.toHaveBeenCalled();
  });

  it('its setlist still being read: the song tapped meanwhile opens and stays', async () => {
    let read!: () => void;
    const answer = svc.getSetlist.getMockImplementation()!;
    svc.getSetlist.mockImplementation(async (id: string) => {
      await new Promise<void>((r) => (read = r));
      return answer(id);
    });
    fromGig();
    await waitFor(() => expect(scrim() && row('Superstition')).toBeTruthy());
    tapOver(row('Superstition'));
    await waitFor(async () => expect((await reading()).textContent).toContain('Superstition words'));
    await act(async () => read());
    expect((await reading()).textContent).toContain('Superstition words');
    expect(back).not.toHaveBeenCalled();
  });
});

it('under "All" the right side reads every place: an empty selected band never offers to import into it', async () => {
  const band = { id: 'band-1', name: 'Velvet Static', user_role: 'admin', members: [] };
  const other = { ...band, id: 'band-2', name: 'Night Owls' };
  const theirs = { ...song('o1', 'Night Bus'), band_id: 'band-2' };
  svc.getSongs.mockResolvedValue({ data: [], error: null });
  svc.getSetlists.mockResolvedValue({ data: [], error: null });
  places.value = {
    place: 'all', band, bands: [band, other], openBand: band, canAll: true, mineId: 'my-space', go: vi.fn(), open: null, links: [], gone: new Set(),
    lists: { 'band-1': { songs: [], setlists: [] }, 'band-2': { songs: [theirs], setlists: [] } }, one: [{ id: 'o1', title: 'Night Bus', artist: 'Hudson Line', mine: null, bands: [theirs] }],
    mineState: 'read', readAll: vi.fn(), others: [], othersState: 'read', nameOf: () => 'Night Owls', refresh: vi.fn(), failed: false, retry: vi.fn(),
  };
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByTestId('all-bands-list');
  const all = document.body.textContent ?? '';
  expect(all).not.toContain('No songs in library');
  expect(all).not.toContain('Paste a list');
});

describe.each([
  ['a “My songs” result found by search', () => {
    fireEvent.change(screen.getAllByPlaceholderText(/Search songs/)[0], { target: { value: 'brooklyn' } });
    fireEvent.click(screen.getByText('Brooklyn Nights'));
  }],
  ['another place chosen under “Whose songs”', () => {
    fireEvent.click(screen.getByRole('button', { name: /^Whose songs/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: /Whose songs/ })).getByRole('button', { name: /My songs/ }));
  }],
  ['the Setlists tab', () => fireEvent.click(screen.getByRole('tab', { name: /^Setlists/ }))],
])('with a new song half typed beside the list: %s', (_what, tap) => {
  it('it is kept, without a question, and the move goes on (walk A12)', async () => {
    const go = vi.fn();
    const band = { id: 'band-1', name: 'Velvet Static', user_role: 'admin', members: [] };
    places.value = {
      place: 'band', band, bands: [band, { ...band, id: 'band-2', name: 'Night Owls' }], openBand: band, canAll: true, mineId: 'my-space', go, open: null, links: [],
      lists: { 'band-1': { songs, setlists: [] } }, one: [], readAll: vi.fn(), others: [{ ...song('m1', 'Brooklyn Nights'), band_id: 'my-space' }], nameOf: () => 'Velvet Static', refresh: vi.fn(), failed: false, retry: vi.fn(),
    };
    render(<SetlistManagerView onClose={() => {}} />);
    await shows('Valerie words');
    fireEvent.click(screen.getAllByRole('button', { name: /Add (a )?song/i })[0]);
    fireEvent.change(await screen.findByRole('textbox', { name: /title/i }), { target: { value: 'Half typed' } });
    tap();
    await waitFor(() => expect(screen.queryByTestId('song-add-page')).toBeNull());
    expect(screen.queryByRole('button', { name: /Discard/ })).toBeNull();
    expect(Array.from({ length: localStorage.length }, (_, n) => localStorage.getItem(localStorage.key(n)!)).join()).toContain('Half typed');
  });
});
