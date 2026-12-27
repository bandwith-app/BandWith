import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';

// Audit 09 #4: on iPad / Duo the setlists stay listed next to the editor.
// Tap setlist A, then B at once: when A's load finishes last, the editor
// must keep B (name, songs, save target), never show A's songs under B.
// Made-up band and setlists (New York).

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));

const songs = [
  { id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 200, status: 'ready', genre: null },
  { id: 'song-b', band_id: 'band-1', title: 'Brooklyn Bridge', artist: 'Trad.', duration_seconds: 180, status: 'ready', genre: null },
];
const setlist = (id: string, name: string, songId: string) => ({
  id, band_id: 'band-1', name, song_count: 1,
  songs: [{ id: `row-${id}`, setlist_id: id, song_id: songId, position: 1, set_number: 1 }],
});
type Load = { data: ReturnType<typeof setlist>; error: null };
// Every load still waiting for its answer, per setlist, oldest first.
const pending = new Map<string, ((v: Load) => void)[]>();
const answer = (id: string, n: number, v: Load) => pending.get(id)![n](v);
const svc = vi.hoisted(() => ({ replaceSetlistSongs: vi.fn(async () => ({ error: null, previous: [] })) }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: songs, error: null })),
  getSetlists: vi.fn(async () => ({
    data: [
      { id: 'sl-a', band_id: 'band-1', name: 'Rooftop Session', song_count: 1, total_duration_seconds: 200, rows: [{ id: 'row-sl-a', setlist_id: 'sl-a', song_id: 'song-a', position: 1, set_number: 1 }] },
      { id: 'sl-b', band_id: 'band-1', name: 'Brooklyn Wedding', song_count: 1 },
    ],
    error: null,
  })),
  getSetlist: vi.fn((id: string) => new Promise<Load>((resolve) => pending.set(id, [...(pending.get(id) ?? []), resolve]))),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: svc.replaceSetlistSongs, bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { SONG_SAVED } from '@/lib/songEdit';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
// The signed-in account, as the app sets it (saves look at its offline queue first, 317).
setOfflineQueueUser('me');

afterEach(() => {
  cleanup();
  pending.clear();
});

describe('SetlistManagerView: a slow load never lands on another setlist', () => {
  it('A answered after B: the editor shows B and Save writes B', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByText('Brooklyn Wedding'));
    await waitFor(() => expect(pending.size).toBe(2));

    await act(async () => answer('sl-b', 0, { data: setlist('sl-b', 'Brooklyn Wedding', 'song-b'), error: null }));
    await act(async () => answer('sl-a', 0, { data: setlist('sl-a', 'Rooftop Session', 'song-a'), error: null }));

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const name = (await screen.findByDisplayValue(/Brooklyn Wedding|Rooftop Session/)) as HTMLInputElement;
    expect(name.value).toBe('Brooklyn Wedding');
    expect(screen.queryByRole('button', { name: /remove empire state of mind/i })).toBeNull();

    // Save is on once something changed.
    fireEvent.change(name, { target: { value: 'Brooklyn Wedding (late)' } });
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalled());
    expect(svc.replaceSetlistSongs).toHaveBeenCalledWith('sl-b', [{ id: 'row-sl-b', song_id: 'song-b', set_number: 1 }], expect.objectContaining({ name: 'Brooklyn Wedding (late)' }));

    // Its page can't be read: it still has the name just given.
    await waitFor(() => expect(pending.get('sl-b')?.length).toBe(2));
    await act(async () => answer('sl-b', 1, { data: null, error: { message: 'offline' } } as never));
    expect(await screen.findByRole('heading', { name: 'Brooklyn Wedding (late)' })).toBeInTheDocument();
  });

  it('a song’s length changed since: the list says the setlist as it lasts now', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    const row = (await screen.findByText('Rooftop Session')).closest('button')!;
    expect(row).toHaveTextContent('1 song · 3 min');
    act(() => void window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: 'song-a', patch: { duration_seconds: 600 } } })));
    await waitFor(() => expect(row).toHaveTextContent('1 song · 10 min'));
  });

  // Round 2 (Codex B5): A, then B, then A again. The first A answer arrives
  // last, after the second one and after the user started editing.
  it('A, B, A again: the first A answer, arriving last, never replaces the edits', async () => {
    svc.replaceSetlistSongs.mockClear();
    render(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^setlists/i }));
    fireEvent.click(await screen.findByText('Rooftop Session'));
    fireEvent.click(await screen.findByText('Brooklyn Wedding'));
    fireEvent.click((await screen.findAllByText('Rooftop Session'))[0]);
    await waitFor(() => expect(pending.get('sl-a')?.length).toBe(2));

    await act(async () => answer('sl-a', 1, { data: setlist('sl-a', 'Rooftop Session', 'song-a'), error: null }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const name = (await screen.findByDisplayValue('Rooftop Session')) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Rooftop Session · Saturday' } });
    await act(async () => answer('sl-b', 0, { data: setlist('sl-b', 'Brooklyn Wedding', 'song-b'), error: null }));
    // The old answer: the setlist before the user's edit.
    await act(async () => answer('sl-a', 0, { data: setlist('sl-a', 'Rooftop Session', 'song-b'), error: null }));

    expect((screen.getByDisplayValue(/Rooftop Session/) as HTMLInputElement).value).toBe('Rooftop Session · Saturday');
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(svc.replaceSetlistSongs).toHaveBeenCalled());
    expect(svc.replaceSetlistSongs).toHaveBeenCalledWith('sl-a', [{ id: 'row-sl-a', song_id: 'song-a', set_number: 1 }], {
      name: 'Rooftop Session · Saturday',
      // Saved only over what the second load showed.
      expected: { name: 'Rooftop Session', songs: [{ id: 'row-sl-a', song_id: 'song-a', set_number: 1, vocal_parts: null }] },
    });
  });
});
