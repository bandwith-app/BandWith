/**
 * Live v2 Q4 on Part U's Home: a song hidden on the To practice page leaves
 * Home's "Your turn" too. The page and Home each hold a `useBandNotes`; once
 * the hide was sent (and left the outbox), Home still had its old copy and
 * showed the song again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/rehearsalNotes', () => ({
  fetchOpenBandNotes: vi.fn(async () => []),
  fetchMyHiddenNotes: vi.fn(async () => null),
  saveNote: vi.fn(async () => ({ error: null })),
  deleteNote: vi.fn(async () => ({ error: null })),
  setPractised: vi.fn(async () => ({ error: null })),
  setNoteOk: vi.fn(async () => ({ error: null })),
  setNoteHidden: vi.fn(async () => ({ error: null })),
}));
vi.mock('@/lib/livePackStore', () => ({ openBandNotesFromPacks: vi.fn(async () => null) }));

import { clearBandNotesCache, useBandNotes } from '../useBandNotes';
import { readOutbox } from '@/lib/rehearsalNotesOutbox';

beforeEach(() => {
  localStorage.clear();
  clearBandNotesCache();
});
afterEach(cleanup);

describe('useBandNotes: one hidden list for every screen', () => {
  it('hidden on one screen (the page) is hidden on the other (Home), also after it was sent', async () => {
    const home = renderHook(() => useBandNotes('band-1', 'user-1'));
    const page = renderHook(() => useBandNotes('band-1', 'user-1'));
    act(() => page.result.current.hide(['note-1', 'note-2'], true));
    // Sent: nothing waits in the outbox any more.
    await waitFor(() => expect(readOutbox('user-1')).toEqual([]));
    await waitFor(() => expect([...home.result.current.hidden].sort()).toEqual(['note-1', 'note-2']));

    act(() => page.result.current.hide(['note-1'], false));
    await waitFor(() => expect(readOutbox('user-1')).toEqual([]));
    await waitFor(() => expect([...home.result.current.hidden]).toEqual(['note-2']));
  });
});
