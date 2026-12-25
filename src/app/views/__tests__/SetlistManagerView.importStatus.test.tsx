import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// Owner 12-15 (ux-band L3): an imported song list landed as Ready, as if the
// band already played every song. Now it comes in as Learning, unless the
// admin switches on "Ready to play". Made-up band (New York).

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

const svc = vi.hoisted(() => ({ bulkCreateSongs: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [{ id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', status: 'ready', genre: null }], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(), createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: svc.bulkCreateSongs,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

afterEach(() => {
  cleanup();
  svc.bulkCreateSongs.mockReset();
});

async function importList() {
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('Empire State of Mind');
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  const file = new File(['Brooklyn Bridge\nQueens Express\n'], 'hudson-line.txt', { type: 'text/plain' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode('Brooklyn Bridge\nQueens Express\n').buffer });
  fireEvent.change(input, { target: { files: [file] } });
  return screen.findByRole('button', { name: /add 2 songs/i });
}

describe('Import song list: status of the new songs', () => {
  it('comes in as Learning by default', async () => {
    svc.bulkCreateSongs.mockResolvedValueOnce({ data: [{ id: 'n1' }, { id: 'n2' }], error: null });
    const add = await importList();
    expect(screen.getByRole('switch', { name: 'Ready to play' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(add);
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(1));
    const rows = svc.bulkCreateSongs.mock.calls[0][1] as { title: string; status: string }[];
    expect(rows.map((r) => r.status)).toEqual(['learning', 'learning']);
  });

  it('"Ready to play" on: they come in as Ready', async () => {
    svc.bulkCreateSongs.mockResolvedValueOnce({ data: [{ id: 'n1' }, { id: 'n2' }], error: null });
    const add = await importList();
    fireEvent.click(screen.getByRole('switch', { name: 'Ready to play' }));
    expect(screen.getByText('They come in as Ready.')).toBeTruthy();
    fireEvent.click(add);
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(1));
    const rows = svc.bulkCreateSongs.mock.calls[0][1] as { status: string }[];
    expect(rows.map((r) => r.status)).toEqual(['ready', 'ready']);
  });
});
