/**
 * Flake on main (CI of #441, 12-02): vitest passed every test but exited 1 on
 * "Unhandled Rejection: ReferenceError: window is not defined" from
 * AddSongModal's genre load. The band's genres came back after the test had
 * unmounted the form and torn jsdom down; the form still set its state, which
 * threw, and the catch set state again, which threw out of the promise.
 *
 * Rule: what the form asked for before it closed is dropped when it arrives.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Hudson Street Band' } }),
  useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', name: 'Hudson Street Band' } }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' } }),
  useOptionalAuth: () => ({ user: { id: 'u1' } }),
}));
const genres = vi.hoisted(() => ({ resolve: (_: unknown) => {}, reject: (_: unknown) => {} }));
vi.mock('@/lib/services/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songs')>()),
  getBandGenres: vi.fn(
    () =>
      new Promise((res, rej) => {
        genres.resolve = res;
        genres.reject = rej;
      }),
  ),
}));
vi.mock('@/lib/songGenres', async (orig) => {
  const real = await orig<typeof import('@/lib/songGenres')>();
  return { ...real, genresOf: vi.fn(real.genresOf) };
});

import { AddSongModal } from '../AddSongModal';
import { genresOf } from '@/lib/songGenres';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

describe('song form: the band genres arrive after it closed', () => {
  it('while open they fill the suggestions', async () => {
    render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    await act(async () => genres.resolve([{ genre: 'Funk, Soul' }]));
    await flush();
    expect(genresOf).toHaveBeenCalled();
  });

  it('closed first: the answer is dropped, no state is set', async () => {
    const { unmount } = render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    unmount();
    genres.resolve([{ genre: 'Funk, Soul' }]);
    await flush();
    expect(genresOf).not.toHaveBeenCalled();
  });

  it('closed first, then the load fails: nothing is set and nothing is left unhandled', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<AddSongModal isOpen onClose={() => {}} bandId="b1" />);
    unmount();
    genres.reject(new Error('offline'));
    await flush();
    expect(genresOf).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
