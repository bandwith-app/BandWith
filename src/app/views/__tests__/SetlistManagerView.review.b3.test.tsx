/**
 * Review of block 3 (12-21): a setlist that can't be loaded never shows
 * another one's name or an empty count and can always be tried again; a band
 * changed under the Repertoire leaves none of the other band's songs, and a
 * draft open meanwhile still belongs to its own band; a song added late never
 * lands in the setlist opened since.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const band = vi.hoisted(() => ({ id: 'band-1' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: band.id, name: 'Velvet Static' }, isAdmin: true }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const queue = vi.hoisted(() => ({
  create: vi.fn(async (a: { name: string }) => ({ setlist: { id: 'sl-new', band_id: 'band-1', name: a.name, song_count: 0 } })),
  save: vi.fn(async (_a: { bandId: string; songs: { song_id: string }[] }) => ({ queued: true })),
}));
vi.mock('@/lib/offline/repertoireQueue', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/repertoireQueue')>()),
  createSetlistOrQueue: queue.create,
  saveSetlistOrQueue: queue.save,
}));

const song = (id: string, title: string, band_id = 'band-1') => ({ id, band_id, title, artist: 'Hudson Line', duration_seconds: 192, status: 'ready', genre: null });
const SONGS = [song('s1', 'Superstition'), song('s2', 'Ferry Lights')];
const LISTS = [
  { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 2 },
  { id: 'sl-2', band_id: 'band-1', name: 'Wedding set', song_count: 2 },
];
const loaded = (id: string) => ({
  data: { ...LISTS.find((x) => x.id === id)!, songs: ['s1', 's2'].map((s, i) => ({ id: `${id}-r${i}`, setlist_id: id, song_id: s, position: i, set_number: 1 })) },
  error: null,
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn(),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

type Fn = (...a: any[]) => void;
const sheet = vi.hoisted(() => ({ onSaved: null as null | Fn }));
vi.mock('@/app/components/songs/QuickAddSong', async (orig) => ({
  ...(await orig<typeof import('@/app/components/songs/QuickAddSong')>()),
  AddSongSheet: (p: { onSaved: Fn; onSavedMany?: Fn }) => {
    if (p.onSavedMany) sheet.onSaved = p.onSaved;
    return null;
  },
}));
const picker = vi.hoisted(() => ({ onSelect: null as null | Fn, bandId: '' }));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: { onSelect: Fn; bandId?: string }) => {
    picker.onSelect = p.onSelect;
    picker.bandId = p.bandId ?? '';
    return <div>the picker</div>;
  },
}));

import { SetlistManagerView } from '../SetlistManagerView';
import { getSetlist, getSetlists, getSongs } from '@/lib/services/songs';

vi.setConfig({ testTimeout: 20_000 });
const failed = { data: null, error: new Error('nope') } as never;
beforeEach(() => {
  band.id = 'band-1';
  queue.save.mockClear();
  vi.mocked(getSongs).mockReset().mockImplementation((async (id: string) => ({ data: id === 'band-1' ? SONGS : [song('b2', 'Harlem Nights', 'band-2')], error: null })) as never);
  vi.mocked(getSetlists).mockReset().mockImplementation((async (id: string) => ({ data: id === 'band-1' ? LISTS : [], error: null })) as never);
  vi.mocked(getSetlist).mockReset().mockImplementation((async (id: string) => loaded(id)) as never);
});
afterEach(cleanup);

const view = () => <SetlistManagerView onClose={() => {}} />;
const lists = async () => {
  const r = render(view());
  fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
  await screen.findByText('Rooftop set');
  return r;
};
const editRooftop = async () => {
  const r = await lists();
  fireEvent.click(screen.getByText('Rooftop set'));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  await screen.findByDisplayValue('Rooftop set');
  return r;
};
const toBand2 = async (rerender: (n: React.ReactElement) => void) => {
  band.id = 'band-2';
  await act(async () => rerender(view()));
};

describe('a setlist that can’t be loaded', () => {
  it('is called by its own name, not the one opened before, and never counts its songs', async () => {
    await lists();
    fireEvent.click(screen.getByText('Rooftop set'));
    fireEvent.click(await screen.findByRole('button', { name: 'Back to repertoire' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Practice setlist' })).toBeNull());
    vi.mocked(getSetlist).mockResolvedValueOnce(failed);
    fireEvent.click(await screen.findByText('Wedding set'));
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('heading', { name: 'Wedding set' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Rooftop set' })).toBeNull();
    expect(screen.queryByText(/0 songs/)).toBeNull();
  });

  it('just made: Try again is there, and opens it ready to edit', async () => {
    await lists();
    fireEvent.click(screen.getAllByRole('button', { name: /new setlist/i })[0]);
    fireEvent.change(await screen.findByLabelText(/setlist name/i), { target: { value: 'Asbury Park Friday' } });
    vi.mocked(getSetlist).mockResolvedValueOnce(failed);
    fireEvent.click(screen.getByRole('button', { name: /^create setlist/i }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: /add songs/i })).toBeNull();
    vi.mocked(getSetlist).mockResolvedValueOnce({ data: { id: 'sl-new', band_id: 'band-1', name: 'Asbury Park Friday', songs: [] }, error: null } as never);
    fireEvent.click(again);
    expect(await screen.findByDisplayValue('Asbury Park Friday')).toBeTruthy();
  });
});

it('the songs can’t be read but the setlist can: its rows show, never “Setlist is empty”', async () => {
  vi.mocked(getSongs).mockResolvedValue(failed);
  await lists();
  fireEvent.click(screen.getByText('Rooftop set'));
  expect((await screen.findAllByText('Untitled song')).length).toBe(2);
  expect(screen.queryByText('Setlist is empty')).toBeNull();
});

describe('the band changes under the Repertoire', () => {
  it('a song saved for the other band doesn’t enter this list', async () => {
    const { rerender } = render(view());
    await screen.findByText('Superstition');
    const late = sheet.onSaved!;
    await toBand2(rerender);
    await screen.findByText('Harlem Nights');
    await act(async () => late(song('x1', 'Hoboken Rain')));
    expect(screen.queryByText('Hoboken Rain')).toBeNull();
  });

  it('the new band can’t be read: the other band’s songs are not left there', async () => {
    const { rerender } = render(view());
    await screen.findByText('Superstition');
    vi.mocked(getSongs).mockResolvedValue(failed);
    vi.mocked(getSetlists).mockResolvedValue(failed);
    await toBand2(rerender);
    await waitFor(() => expect(screen.queryByText('Superstition')).toBeNull());
  });

  it('a setlist open with nothing changed closes', async () => {
    const { rerender } = await editRooftop();
    await toBand2(rerender);
    await waitFor(() => expect(screen.queryByDisplayValue('Rooftop set')).toBeNull());
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
  });

  it('a setlist open with changes asks, and saves to its own band', async () => {
    const { rerender } = await editRooftop();
    fireEvent.change(screen.getByDisplayValue('Rooftop set'), { target: { value: 'Rooftop set, late' } });
    await toBand2(rerender);
    expect(await screen.findByText('Save the setlist changes?')).toBeTruthy();
    expect(screen.queryByText('Untitled song')).toBeNull();
    const saves = screen.getAllByRole('button', { name: /^save/i });
    fireEvent.click(saves[saves.length - 1]);
    await waitFor(() => expect(queue.save).toHaveBeenCalledTimes(1));
    expect(queue.save.mock.calls[0][0]).toMatchObject({ bandId: 'band-1', name: 'Rooftop set, late' });
  });
});

it('a song added late from one setlist never lands in the setlist opened since', async () => {
  await editRooftop();
  fireEvent.click(screen.getAllByRole('button', { name: /add songs/i })[0]);
  await screen.findByText('the picker');
  const late = picker.onSelect!;
  fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
  await waitFor(() => expect(screen.queryByText('the picker')).toBeNull());
  fireEvent.click(await screen.findByText('Wedding set'));
  await screen.findByRole('button', { name: 'Practice setlist' });
  expect(screen.getByText('2 songs · 6 min')).toBeTruthy();
  await act(async () => late({ id: 's9', title: 'Hoboken Rain', artist: '' }));
  expect(screen.getByText('2 songs · 6 min')).toBeTruthy();
});
