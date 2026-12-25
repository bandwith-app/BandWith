import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

// Dec 20 feedback, case 65: when the import of a song list failed, the
// preview closed, "Import failed" showed in the list and the ticked choices
// were lost. Now the preview stays, with my choices, "Couldn't import" and
// Try again. Made-up band (New York).

const band = vi.hoisted(() => ({ now: { id: 'band-1', name: 'Hudson Line' } }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: band.now, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));

const svc = vi.hoisted(() => ({ bulkCreateSongs: vi.fn(), songsThere: vi.fn(async (ids: string[]): Promise<string[] | null> => ids), deleteSongs: vi.fn(async (ids: string[]) => ({ deleted: ids.length, error: null })) }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [{ id: 'song-a', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', status: 'ready', genre: null }], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(), createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: svc.bulkCreateSongs, deleteSongs: svc.deleteSongs, songsThere: svc.songsThere,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { getSongs } from '@/lib/services/songs';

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

  /** A server that adds the songs, then loses the first answer. */
  const losesTheFirstAnswer = () => {
    const table = new Set<string>();
    let answers = 0;
    svc.bulkCreateSongs.mockImplementation(async (_b: string, rows: { id: string }[], again?: boolean) => {
      const added = rows.filter((r) => !(again && table.has(r.id)));
      if (added.some((r) => !r.id || table.has(r.id))) return { data: null, error: new Error('duplicate key') };
      added.forEach((r) => table.add(r.id));
      answers += 1;
      return answers === 1 ? { data: null, error: new Error('Failed to fetch') } : { data: added, error: null };
    });
    svc.songsThere.mockImplementation(async (ids: string[]) => ids.filter((x) => table.has(x)));
    svc.deleteSongs.mockClear();
    return table;
  };
  const pick = async (list = LIST) => {
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File([list], 'hudson-line.txt', { type: 'text/plain' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(list).buffer });
    fireEvent.change(input, { target: { files: [file] } });
    return screen.findByRole('dialog', { name: 'Import song list' });
  };
  const undoes = async (table: Set<string>) => {
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(svc.deleteSongs).toHaveBeenCalledTimes(1));
    expect(new Set(svc.deleteSongs.mock.calls[0][0])).toEqual(table);
  };

  // Audit of #725, M3: the songs went in, the answer was lost, and Try again added them all a second time.
  it('the first try had gone in: nothing twice, and Undo takes them all away', async () => {
    const table = losesTheFirstAnswer();
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const preview = await pick();
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 3 songs' }));
    const alert = await within(preview).findByRole('alert');
    // One left out before trying again: it had gone in with the others, so it is counted and undone with them.
    fireEvent.click(within(preview).getByRole('checkbox', { name: /Route 9 Diner/ }));
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await screen.findByText('Imported 3 songs.');
    expect(table.size).toBe(3);
    await undoes(table);
  });

  it('other songs ticked for the second try: all of them counted and undone (review R3)', async () => {
    const table = losesTheFirstAnswer();
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const preview = await pick('Bay Ridge Shuffle\nGowanus Moon\nLantern Street\n');
    const tick = (name: RegExp) => fireEvent.click(within(preview).getByRole('checkbox', { name }));
    tick(/Lantern Street/);
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 2 songs' }));
    await within(preview).findByRole('alert');
    tick(/Bay Ridge Shuffle/);
    tick(/Gowanus Moon/);
    tick(/Lantern Street/);
    fireEvent.click(within(within(preview).getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await screen.findByText('Imported 3 songs.');
    expect(table.size).toBe(3);
    await undoes(table);
  });

  it('closed instead of tried again, then the same file picked again: still nothing twice (review R2)', async () => {
    const table = losesTheFirstAnswer();
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const preview = await pick('Astoria Sunday\nPier 17\nCanal Street Blues\n');
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 3 songs' }));
    await within(preview).findByRole('alert');
    fireEvent.click(within(preview).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Import song list' })).toBeNull());
    // The library couldn't be read again: the list doesn't know they are in.
    const second = await pick('Astoria Sunday\nPier 17\nCanal Street Blues\n');
    fireEvent.click(within(second).getByRole('button', { name: 'Add 3 songs' }));
    await screen.findByText('Imported 3 songs.');
    expect(table.size).toBe(3);
    await undoes(table);
  });

  it('renamed since, then the same file picked again: a new song, and Undo leaves the renamed one alone (second look S1)', async () => {
    const table = losesTheFirstAnswer();
    render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const preview = await pick('Harlem Nocturne\n');
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 1 song' }));
    await within(preview).findByRole('alert');
    const [first] = [...table];
    const before = await getSongs('band-1');
    vi.mocked(getSongs).mockResolvedValue({ ...before, data: [...before.data!, { ...before.data![0], id: first, title: 'Harlem Nocturne (acoustic)' }] } as Awaited<ReturnType<typeof getSongs>>);
    fireEvent.click(within(preview).getByRole('button', { name: 'Close' }));
    await screen.findByText('Harlem Nocturne (acoustic)');
    const second = await pick('Harlem Nocturne\n');
    fireEvent.click(within(second).getByRole('button', { name: 'Add 1 song' }));
    await screen.findByText('Imported 1 song.');
    expect(table.size).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(svc.deleteSongs).toHaveBeenCalledTimes(1));
    expect(svc.deleteSongs.mock.calls[0][0]).not.toContain(first);
    vi.mocked(getSongs).mockResolvedValue(before);
  });

  it('another band opened with the preview open: the songs go to the band they were picked for (second look S5)', async () => {
    losesTheFirstAnswer();
    const view = render(<SetlistManagerView onClose={() => {}} />);
    await screen.findByText('Empire State of Mind');
    const preview = await pick('Atlantic Avenue\n');
    band.now = { id: 'band-2', name: 'Canal Street Quartet' };
    view.rerender(<SetlistManagerView onClose={() => {}} />);
    fireEvent.click(within(preview).getByRole('button', { name: 'Add 1 song' }));
    await waitFor(() => expect(svc.bulkCreateSongs).toHaveBeenCalledTimes(1));
    expect(svc.bulkCreateSongs.mock.calls[0][0]).toBe('band-1');
    band.now = { id: 'band-1', name: 'Hudson Line' };
  });
});
