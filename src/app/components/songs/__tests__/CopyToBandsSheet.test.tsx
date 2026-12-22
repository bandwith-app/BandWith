import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, renderHook } from '@testing-library/react';

// Dec 20 feedback, case 55: copy a song to my other bands where I'm admin.
// Made-up bands and song (New York).
const b = vi.hoisted(() => ({
  bands: [] as Array<{ id: string; name: string; user_role: 'admin' | 'member' }>,
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ bands: b.bands, selectedBand: b.bands[0], isAdmin: true }),
  useOptionalBand: () => ({ bands: b.bands, selectedBand: b.bands[0], isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const svc = vi.hoisted(() => ({
  copy: vi.fn(async (_s: unknown, ids: string[]) => ({ copied: ids, failed: [] as string[], error: null as Error | null })),
  has: vi.fn(async () => new Set(['hudson'])),
}));
vi.mock('@/lib/services/copySong', () => ({ copySongToBands: svc.copy, bandsWithSong: svc.has }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: toast }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CopyToBandsSheet, useCopyToBands } from '../CopyToBandsSheet';

const song = { id: 's1', band_id: 'velvet', title: 'Ferry Lights', artist: 'The Hudson Trio' };
const FOUR = [
  { id: 'velvet', name: 'Velvet Static', user_role: 'admin' as const },
  { id: 'owls', name: 'Night Owls', user_role: 'admin' as const },
  { id: 'brass', name: 'Brooklyn Brass', user_role: 'admin' as const },
  { id: 'hudson', name: 'Hudson Trio', user_role: 'admin' as const },
  { id: 'jam', name: 'Sunday Jam', user_role: 'member' as const },
];

afterEach(() => {
  cleanup();
  svc.copy.mockClear();
  svc.has.mockClear();
  toast.mockClear();
});

describe('Copy to my bands', () => {
  it('lists the other bands I run; one that has the song can’t be picked; copies to the ticked ones', async () => {
    b.bands = FOUR;
    const onClose = vi.fn();
    render(<CopyToBandsSheet open song={song} onClose={onClose} />);
    const owls = await screen.findByRole('checkbox', { name: /Night Owls/ });
    expect(owls.textContent).toContain('Admin');
    const hudson = await screen.findByRole('checkbox', { name: /Hudson Trio/ });
    await waitFor(() => expect(hudson.textContent).toContain('Already has this song'));
    expect((hudson as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('checkbox', { name: /Sunday Jam/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /Velvet Static/ })).toBeNull();
    expect(screen.getByText(/My notes stay with you/)).toBeTruthy();
    fireEvent.click(owls);
    fireEvent.click(screen.getByRole('checkbox', { name: /Brooklyn Brass/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy to 2 bands' }));
    await waitFor(() => expect(svc.copy).toHaveBeenCalledWith(song, ['owls', 'brass'], expect.any(Map)));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith('Copied to 2 bands.', 'success');
  });

  it('until it’s known which bands have the song, none can be picked; a failed check says so, with Try again', async () => {
    b.bands = FOUR;
    svc.has.mockRejectedValueOnce(new Error('Failed to fetch'));
    render(<CopyToBandsSheet open song={song} onClose={vi.fn()} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t check which bands already have this song.');
    const owls = screen.getByRole('checkbox', { name: /Night Owls/ }) as HTMLButtonElement;
    expect(owls.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(owls.disabled).toBe(false));
    expect(svc.has).toHaveBeenCalledTimes(2);
    expect((screen.getByRole('checkbox', { name: /Hudson Trio/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a band that failed stays ticked, with the error and Try again', async () => {
    b.bands = FOUR;
    svc.copy.mockResolvedValueOnce({ copied: ['owls'], failed: ['brass'], error: new Error('Failed to fetch') });
    const onClose = vi.fn();
    render(<CopyToBandsSheet open song={song} onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Hudson Trio/ }).textContent).toContain('Already has this song'));
    fireEvent.click(screen.getByRole('checkbox', { name: /Night Owls/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Brooklyn Brass/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy to 2 bands' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Brooklyn Brass');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: /Night Owls/ }).textContent).toContain('Copied');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(svc.copy).toHaveBeenLastCalledWith(song, ['brass'], expect.any(Map)));
    // The same ids both times: a copy that went in is found, not made again (audit of #725, M2).
    expect((svc.copy.mock.calls as unknown[][])[1][2]).toBe((svc.copy.mock.calls as unknown[][])[0][2]);
  });

  it('the option shows only for an admin with another band to copy to', () => {
    b.bands = [FOUR[0], FOUR[4]];
    expect(renderHook(() => useCopyToBands(song, true)).result.current.actions).toEqual([]);
    b.bands = FOUR;
    expect(renderHook(() => useCopyToBands(song, false)).result.current.actions).toEqual([]);
    const { result } = renderHook(() => useCopyToBands(song, true));
    expect(result.current.actions.map((a) => a.label)).toEqual(['Copy to my bands']);
  });
});
