/**
 * Plan live v2 A7 (part 2): `useBandNotes` read on after its screen was gone.
 * Also main push run 46238847105: a read ending after HomeView.rsvpOnce's
 * environment was torn down called setSaved ("window is not defined").
 * A read that failed (the Repertoire tests mock `supabase` as `{}`: CI run
 * 46229145263, "supabase.from is not a function") was an unhandled rejection;
 * a read that finished after the screen closed still set state and opened
 * the live packs. Now: a failed read counts as no signal, and nothing runs
 * for a screen that is gone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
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
// The hidden-notes read fails at once, unless a test holds it to fail when it says.
let failHidden: (() => void) | null = null;
let holdHidden = false;
const fetchMyHiddenNotes = vi.fn(async (): Promise<string[] | null> => {
  if (holdHidden) await new Promise<void>((resolve) => (failHidden = resolve));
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
  holdHidden = false;
  failHidden = null;
  fetchOpenBandNotes.mockClear();
  openBandNotesFromPacks.mockClear();
  proc.on('unhandledRejection', onUnhandled);
});
afterEach(() => {
  proc.off('unhandledRejection', onUnhandled);
  cleanup();
});

const settle = () => new Promise((r) => setTimeout(r, 20));
// One timer turn: React's scheduler runs its tasks (a render, then its passive effects) on
// timers here, like RTL's waitFor, which ends on a setTimeout(0).
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * The hook's result, to compare with after unmount: taken once what is already on its way has
 * landed. A render React made outside act (the failed hidden read's) may be committed with its
 * passive effects, renderHook's `result.current = …` among them, still waiting for the
 * scheduler's next task; unmount() would run them, and the result would change although nothing
 * was set after unmount (CI run 49968249731).
 */
const snapshot = async <T,>(result: { current: T }) => {
  await act(() => settle());
  return result.current;
};

describe('useBandNotes after the screen is gone (A7)', () => {
  it('a read that fails is no signal, not an unhandled error', async () => {
    openMode = 'throw';
    const { result } = renderHook(() => useBandNotes('band-throw', 'u1'));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await settle();
    expect(result.current.notes).toEqual([]);
    // Offline study, Dec 24: "Nothing to practice" was said when nothing could be read.
    expect(result.current.unread).toBe(true);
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

  it('a read that ends with notes after unmount sets nothing (main run 46238847105)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useBandNotes('band-late-rows', 'u1'));
    await waitFor(() => expect(fetchOpenBandNotes).toHaveBeenCalledOnce());
    const before = await snapshot(result);
    unmount();
    // As when the test environment is gone: any setState reads window.event
    // (React's update priority) and throws, as in that run.
    const desc = Object.getOwnPropertyDescriptor(window, 'event');
    Object.defineProperty(window, 'event', {
      configurable: true,
      get() {
        throw new ReferenceError('window is not defined');
      },
    });
    try {
      resolveOpen([{ id: 'n1', bandId: 'band-late-rows' } as unknown as RehearsalNote]);
      await settle();
    } finally {
      if (desc) Object.defineProperty(window, 'event', desc);
      else delete (window as unknown as Record<string, unknown>).event;
    }
    expect(result.current).toBe(before);
    expect(unhandled).toEqual([]);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
  // CI run 49968249731 (#671): the hidden-notes read (it fails here) re-renders on its own,
  // outside act. React commits that render in one scheduler task and runs its passive effects
  // (renderHook's `result.current = …`) in the next: a snapshot taken between the two is the
  // old result, and unmount() then flushes the pending effect, so `result.current` changes
  // although nothing was set after unmount. Here that moment is forced.
  it('the snapshot before unmount is the settled one, even when the hidden read lands just before it', async () => {
    holdHidden = true;
    let renders = 0;
    const { result, unmount } = renderHook(() => {
      renders += 1;
      return useBandNotes('band-late-hidden', 'u1');
    });
    await waitFor(() => expect(fetchOpenBandNotes).toHaveBeenCalledOnce());
    const rendered = renders;
    // A slow runner: the render takes longer than the scheduler's 5 ms slice, so after the
    // commit it yields and leaves the passive effects for its next task.
    const realNow = performance.now.bind(performance);
    let skew = 0;
    const slow = vi.spyOn(performance, 'now').mockImplementation(() => realNow() + (skew += 10));
    failHidden?.(); // the hidden read fails now: its re-render is scheduled outside act
    // Until the render lands: ~36 timer turns with the whole folder running at once (12-17), so a
    // wide bound; the loop ends as soon as it has.
    for (let i = 0; i < 2000 && renders === rendered; i++) await tick();
    slow.mockRestore();
    expect(renders).toBeGreaterThan(rendered); // committed; is its passive effect still waiting?
    const before = await snapshot(result);
    unmount();
    resolveOpen([{ id: 'n1', bandId: 'band-late-hidden' } as unknown as RehearsalNote]);
    await settle();
    expect(result.current).toBe(before);
  });
});
