/**
 * Case 51 (12-20 feedback): an opened setlist was an editor for everyone
 * who could edit (a name field, Save setlist) and had no way to practice it.
 * Now it reads first: "Rooftop set", 12 min large with its 3 songs, each song with its
 * length, "Practice setlist" for everyone (the songs in order), "Edit"
 * apart for admins.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const band = vi.hoisted(() => ({ isAdmin: false, id: 'band-1' }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: band.id, name: 'Velvet Static' }, isAdmin: band.isAdmin });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const practice = vi.hoisted(() => ({ start: vi.fn(), resume: vi.fn(), update: vi.fn(), toggle: vi.fn(), session: null as null | object, status: 'idle' }));
vi.mock('@/lib/practiceSession', async (orig) => ({ ...(await orig<typeof import('@/lib/practiceSession')>()), startPractice: practice.start, resumePractice: practice.resume, updatePractice: practice.update, usePracticeSession: () => practice.session }));
vi.mock('@/lib/audioPlayer', async (orig) => ({ ...(await orig<typeof import('@/lib/audioPlayer')>()), playTrack: vi.fn(), togglePlay: practice.toggle, usePlayerStatus: () => practice.status }));

const songs = [
  { id: 's1', band_id: 'band-1', title: 'Superstition', artist: 'Stevie Wonder', duration_seconds: 245, status: 'ready', genre: null },
  { id: 's2', band_id: 'band-1', title: 'Ferry Lights', artist: 'Hudson Line', duration_seconds: 192, status: 'ready', genre: null, audio_url: 'sb://song-files/band-1/ferry.m4a' },
  { id: 's3', band_id: 'band-1', title: 'Valerie', artist: 'The Zutons', duration_seconds: 263, status: 'ready', genre: null },
];
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 3 }], error: null })),
  getSetlist: vi.fn(async () => ({
    data: {
      id: 'sl-1',
      band_id: 'band-1',
      name: 'Rooftop set',
      song_count: 3,
      songs: ['s2', 's1', 's3'].map((id, i) => ({ id: `ss-${i}`, setlist_id: 'sl-1', song_id: id, position: i, set_number: 1 })),
    },
    error: null,
  })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// The Add song sheet, stood in for by a button that reports an import finished late.
const sheet = vi.hoisted(() => ({ onSavedMany: null as null | ((songs: unknown[], info: unknown) => void) }));
vi.mock('@/app/components/songs/QuickAddSong', async (orig) => ({
  ...(await orig<typeof import('@/app/components/songs/QuickAddSong')>()),
  AddSongSheet: (p: { onSavedMany?: (songs: unknown[], info: unknown) => void }) => {
    if (p.onSavedMany) sheet.onSavedMany = p.onSavedMany;
    return null;
  },
}));

import { playTrack } from '@/lib/audioPlayer';
import { SetlistManagerView } from '../SetlistManagerView';
import { getSetlist, getSongs } from '@/lib/services/songs';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

vi.setConfig({ testTimeout: 20_000 });
afterEach(() => {
  cleanup();
  practice.start.mockClear();
  practice.resume.mockClear();
  practice.toggle.mockClear();
  practice.session = null;
  practice.status = 'idle';
});

const open = async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
  fireEvent.click(await screen.findByText('Rooftop set'));
  return screen.findByRole('button', { name: 'Practice setlist' });
};

/** On the black display under the name (2.0): how long in large dots, how many songs beside it. */
const expectLength = (songs: string, long: string) => {
  const display = within(screen.getByTestId('setlist-display'));
  expect(display.getByRole('img', { name: `Total running time ${long}` })).toBeTruthy();
  expect(display.getByText(songs)).toBeTruthy();
};

describe('51 an opened setlist reads first, Practice setlist for everyone', () => {
  it('a member: how long it is and its songs under the name, Practice setlist plays the songs in order', async () => {
    band.isAdmin = false;
    const button = await open();
    expectLength('3 songs', '12 min');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    fireEvent.click(button);
    expect(practice.start).toHaveBeenCalledTimes(1);
    const [list, index, opts] = practice.start.mock.calls[0];
    expect(list.map((s: { title: string }) => s.title)).toEqual(['Ferry Lights', 'Superstition', 'Valerie']);
    expect(index).toBe(0);
    expect(opts).toMatchObject({ name: 'Rooftop set' });
  });

  it('an admin: Edit apart; the name field and Save setlist only after Edit', async () => {
    band.isAdmin = true;
    await open();
    expect(screen.queryByDisplayValue('Rooftop set')).toBeNull();
    expect(screen.queryByRole('button', { name: /save setlist/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByDisplayValue('Rooftop set')).toBeTruthy();
    expect(screen.getByRole('button', { name: /save setlist/i })).toBeTruthy();
  });
});

// Owner, 12-22: with the setlist playing its page still said "Practice setlist", as if nothing had started.
describe('the setlist being practiced', () => {
  const session = (over: object = {}) => ({ songs: [songs[1], songs[0], songs[2]], index: 1, name: 'Rooftop set', setlistId: 'sl-1', ...over });
  const show = async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop set'));
    await screen.findByTestId('setlist-display');
  };

  it('its button pauses it and its song is marked', async () => {
    practice.session = session();
    practice.status = 'playing';
    await show();
    expect(screen.queryByRole('button', { name: 'Practice setlist' })).toBeNull();
    expect(screen.getByTestId('practiced-row').parentElement?.textContent).toContain('Superstition');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(practice.toggle).toHaveBeenCalledTimes(1);
  });

  it('the page open on it hands over its songs and name, as last saved', async () => {
    practice.session = session({ name: 'Old name' });
    await show();
    expect(practice.update).toHaveBeenLastCalledWith('sl-1', expect.arrayContaining([expect.objectContaining({ id: 's2' })]), 'Rooftop set');
  });

  it('paused: its button resumes it', async () => {
    practice.session = session();
    practice.status = 'paused';
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(practice.resume).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another setlist', { setlistId: 'sl-2' }],
    ['this one, played to its end', { done: true }],
  ])('%s: Practice setlist starts it, no song marked', async (_, over) => {
    practice.session = session(over);
    practice.status = 'playing';
    await show();
    expect(screen.queryByTestId('practiced-row')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Practice setlist' }));
    expect(practice.start.mock.calls[0][2]).toMatchObject({ setlistId: 'sl-1' });
  });
});

describe('a setlist that can’t be loaded', () => {
  it('says so with Try again, never “Setlist is empty”', async () => {
    band.isAdmin = true;
    vi.mocked(getSetlist).mockResolvedValueOnce({ data: null, error: new Error('nope') } as never);
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop set'));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/Could not load this setlist/)).toBeTruthy();
    expect(screen.queryByText('Setlist is empty')).toBeNull();
    fireEvent.click(again);
    await screen.findByRole('button', { name: 'Practice setlist' });
    expect(screen.queryByText(/Could not load this setlist/)).toBeNull();
  });
});

describe('an import that ends after the band was changed', () => {
  it('leaves the new band’s list as it is, and never on the spinner', async () => {
    band.isAdmin = true;
    const { rerender } = render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Superstition');
    const fromBand1 = sheet.onSavedMany!;
    band.id = 'band-2';
    try {
      vi.mocked(getSongs).mockResolvedValue({ data: [{ ...songs[1], id: 'b2', band_id: 'band-2', title: 'Harlem Nights' }], error: null } as never);
      rerender(<SetlistManagerView onClose={() => {}} />);
      await screen.findByText('Harlem Nights');
      await act(async () => {
        fromBand1([{ ...songs[1], id: 'x1', title: 'Hoboken Rain' }], { alreadyThere: 0, kept: [], late: true });
      });
      expect(screen.getByText('Harlem Nights')).toBeTruthy();
      expect(screen.queryByText('Hoboken Rain')).toBeNull();
    } finally {
      band.id = 'band-1';
      vi.mocked(getSongs).mockResolvedValue({ data: songs, error: null } as never);
    }
  });
});

describe('Play on a song of the list', () => {
  it('tells the player the song, so it sounds in its key', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Play Ferry Lights' }));
    expect(vi.mocked(playTrack)).toHaveBeenCalledWith(expect.objectContaining({ id: 's2', song: expect.objectContaining({ audio_url: 'sb://song-files/band-1/ferry.m4a' }) }), 'sb://song-files/band-1/ferry.m4a');
  });
});
