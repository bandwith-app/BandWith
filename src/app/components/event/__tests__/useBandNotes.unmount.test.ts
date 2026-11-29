/**
 * Plan live v2 A7 (part 2): `useBandNotes` read on after its screen was gone.
 * A read that failed (the Repertoire tests mock `supabase` as `{}`: CI run
 * 46229145263, "supabase.from is not a function") was an unhandled rejection;
 * a read that finished after the screen closed still set state and opened
 * the live packs. Now: a failed read counts as no signal, and nothing runs
 * for a screen that is gone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

let resolveOpen: (rows: RehearsalNote[] | null) => void = () => {};
let openMode: 'wait' | 'throw' = 'wait';
const fetchOpenBandNotes = vi.fn(
  () =>
    new Promise<RehearsalNote[] | null>((resolve, reject) => {
      if (openMode === 'throw') reject(new TypeError('supabase.from is not a function'));
      else resolveOpen = resolve;
    }),
);
const fetchMyHiddenNotes = vi.fn(async (): Promise<string[] | null> => {
  throw new TypeError('supabase.rpc is not a function');
});
vi.mock('@/lib/services/rehearsalNotes', () => ({
  fetchOpenBandNotes: () => fetchOpenBandNotes(),
  fetchMyHiddenNotes: () => fetchMyHiddenNotes(),
  saveNote: vi.fn(async () => ({ error: null })),
  deleteNote: vi.fn(async () => ({ error: null })),
  setPractised: vi.fn(async () => ({ error: null })),
  setNoteOk: vi.fn(async () => ({ error: null })),
  setNoteHidden: vi.fn(async () => ({ error: null })),
}));
const openBandNotesFromPacks = vi.fn(async () => null as RehearsalNote[] | null);
vi.mock('@/lib/livePackStore', () => ({ openBandNotesFromPacks: () => openBandNotesFromPacks() }));

import { useBandNotes } from '../useBandNotes';

// No node types in the app's tsconfig: the test runner's process, typed by hand.
const proc = (globalThis as unknown as { process: { on: (e: string, f: (r: unknown) => void) => void; off: (e: string, f: (r: unknown) => void) => void } }).process;
const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => unhandled.push(reason);

beforeEach(() => {
  localStorage.clear();
  unhandled.length = 0;
  openMode = 'wait';
  fetchOpenBandNotes.mockClear();
  openBandNotesFromPacks.mockClear();
  proc.on('unhandledRejection', onUnhandled);
});
afterEach(() => {
  proc.off('unhandledRejection', onUnhandled);
  cleanup();
});

const settle = () => new Promise((r) => setTimeout(r, 20));

describe('useBandNotes after the screen is gone (A7)', () => {
  it('a read that fails is no signal, not an unhandled error', async () => {
    openMode = 'throw';
    const { result } = renderHook(() => useBandNotes('band-throw', 'u1'));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await settle();
    expect(result.current.notes).toEqual([]);
    expect(unhandled).toEqual([]);
  });

  it('a read that ends after unmount opens no live pack and sets nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = renderHook(() => useBandNotes('band-late', 'u1'));
    await waitFor(() => expect(fetchOpenBandNotes).toHaveBeenCalledOnce());
    unmount();
    resolveOpen(null); // no signal: the live packs would be next
    await settle();
    expect(openBandNotesFromPacks).not.toHaveBeenCalled();
    expect(unhandled).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
