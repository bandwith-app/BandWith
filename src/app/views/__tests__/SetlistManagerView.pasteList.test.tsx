import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// Walk D5: the list of songs is a chat message, not a file. Made-up band and songs.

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

async function openPaste(typed: string) {
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('Empire State of Mind');
  fireEvent.click(screen.getByRole('button', { name: /options/i }));
  fireEvent.click(await screen.findByRole('button', { name: /paste a list/i }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'One song a line: title - artist' }), { target: { value: typed } });
  fireEvent.click(screen.getByRole('button', { name: 'See songs' }));
}

describe('Paste a list', () => {
  it('shows the preview of a file, with what the band has marked, and adds the ticked songs', async () => {
    svc.bulkCreateSongs.mockResolvedValueOnce({ data: [{ id: 'n1' }, { id: 'n2' }], error: null });
    await openPaste('1. Brooklyn Bridge - The Tin Roofs\n\u2022 Queens Express\n[12/27/26, 9:14 PM] Marco: Empire State of Mind - Jay-Z\n');
    const add = await screen.findByRole('button', { name: /add 2 songs/i });
    expect(screen.getByText('1 already in your library: left out.')).toBeTruthy();
    expect(document.querySelector('[data-already-in]')?.textContent).toBe('Empire State of Mind');
    expect(screen.getByText('Chat dates, names and marks were removed.')).toBeTruthy();
    fireEvent.click(add);
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(1));
    const rows = svc.bulkCreateSongs.mock.calls[0][1] as { title: string; artist?: string }[];
    expect(rows.map((r) => [r.title, r.artist])).toEqual([['Brooklyn Bridge', 'The Tin Roofs'], ['Queens Express', undefined]]);
  });
  it('says why nothing came of it, and keeps what was typed', async () => {
    await openPaste('Empire State of Mind');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'One song a line: title - artist' }) as HTMLTextAreaElement).value).toBe('Empire State of Mind');
  });
});

describe('a line of the preview, corrected before adding (walk 2-D3)', () => {
  it('title and artist changed there are what gets added', async () => {
    svc.bulkCreateSongs.mockResolvedValueOnce({ data: [{ id: 'n1' }], error: null });
    await openPaste('Salt and Static by The Tin Spoons');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Salt and Static by The Tin Spoons' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Salt and Static' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Artist' }), { target: { value: 'The Tin Spoons' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 song' }));
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalled());
    expect(JSON.stringify(svc.bulkCreateSongs.mock.calls[0])).toContain('"title":"Salt and Static"');
    expect(JSON.stringify(svc.bulkCreateSongs.mock.calls[0])).toContain('"artist":"The Tin Spoons"');
  });

  it('the line still open when "Add" is tapped is added as typed', async () => {
    svc.bulkCreateSongs.mockResolvedValueOnce({ data: [{ id: 'n1' }], error: null });
    await openPaste('Salt and Static by The Tin Spoons');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Salt and Static by The Tin Spoons' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Artist' }), { target: { value: 'The Tin Spoons' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 song' }));
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalled());
    // A title emptied is the one the line had.
    expect(JSON.stringify(svc.bulkCreateSongs.mock.calls[0])).toContain('"title":"Salt and Static by The Tin Spoons"');
    expect(JSON.stringify(svc.bulkCreateSongs.mock.calls[0])).toContain('"artist":"The Tin Spoons"');
  });
});

describe('a greeting in a pasted message (walk 3-R2)', () => {
  it('stays in the preview, unticked', async () => {
    await openPaste('Hi all\nSalt and Static - The Tin Spoons\nCopper Stairs - Ivy Lane');
    expect(await screen.findByRole('button', { name: 'Add 2 songs' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit Hi all' })).toBeTruthy();
    // Walk 6: what the headline calls new is what is ticked.
    expect(screen.getByText('2 new songs in this list.')).toBeTruthy();
  });
});
