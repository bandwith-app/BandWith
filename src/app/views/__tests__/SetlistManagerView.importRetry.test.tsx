import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

// Dec 20 feedback, case 65: when the import of a song list failed, the
// preview closed, "Import failed" showed in the list and the ticked choices
// were lost. Now the preview stays, with my choices, "Couldn't import" and
// Try again. Made-up band (New York).

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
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

const LIST = 'Brooklyn Bridge\nQueens Express\nRoute 9 Diner\n';

describe('Import song list: a failed import can be tried again', () => {
  it('keeps the preview with my choices, says it couldn’t import, and Try again imports them', async () => {
    svc.bulkCreateSongs
      .mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') })
      .mockResolvedValueOnce({ data: [{ id: 'n1' }, { id: 'n2' }], error: null });
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File([LIST], 'hudson-line.txt', { type: 'text/plain' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(LIST).buffer });
    fireEvent.change(input, { target: { files: [file] } });
    const preview = await screen.findByRole('dialog', { name: 'Import song list' });
    // My choice: Route 9 Diner left out.
    fireEvent.click(within(preview).getByRole('checkbox', { name: /Route 9 Diner/ }));
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 2 songs' }));
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(1));

    const alert = await within(preview).findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t import');
    expect(screen.getByRole('dialog', { name: 'Import song list' })).toBeTruthy();
    expect(within(preview).getByRole('checkbox', { name: /Route 9 Diner/ }).getAttribute('aria-checked')).toBe('false');
    expect(within(preview).getByRole('checkbox', { name: /Brooklyn Bridge/ }).getAttribute('aria-checked')).toBe('true');

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(2));
    const rows = svc.bulkCreateSongs.mock.calls[1][1] as { title: string }[];
    expect(rows.map((r) => r.title)).toEqual(['Brooklyn Bridge', 'Queens Express']);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Import song list' })).toBeNull());
  });
});
