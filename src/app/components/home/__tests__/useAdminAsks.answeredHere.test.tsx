import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ asks: [] as Array<{ except: string[]; answer: (n: number | null) => void }> }));
vi.mock('@/lib/services/songSuggestions', () => ({
  SUGGESTIONS_CHANGED: 'bw:song-suggestions-changed',
  countSongSuggestions: (_band: string, o: { except?: string[] }) => new Promise((answer) => db.asks.push({ except: o.except ?? [], answer })),
}));
vi.mock('@/lib/services/deputies', () => ({ SUBS_CHANGED: 'subs', listSubPlaces: async () => ({}) }));

import { useSuggestionsToReview } from '../useAdminAsks';
import { noteIdeasSent, writeOutbox, type NoteOp } from '@/lib/rehearsalNotesOutbox';

/** 371: Home's count while an idea said yes to with no signal waits, goes, and has gone. It never comes back up. */
it('an idea answered on this device leaves the count at once and for good', async () => {
  const seen: number[] = [];
  const h = renderHook(() => {
    const n = useSuggestionsToReview('b', 1, 'u');
    seen.push(n);
    return n;
  });
  await act(async () => db.asks[db.asks.length - 1].answer(2));
  expect(h.result.current).toBe(2);
  seen.length = 0;
  act(() => void writeOutbox('u', [{ kind: 'save', note: { id: 'n1', bandId: 'b', ideas: ['i1'], assignees: [] }, before: [], isNew: true } as unknown as NoteOp]));
  expect(h.result.current).toBe(1);
  // No signal: the count can't be read again.
  await act(async () => db.asks[db.asks.length - 1].answer(null));
  expect(h.result.current).toBe(1);
  // It goes: told while it still waits, then out of the outbox.
  await act(async () => {
    noteIdeasSent(['i1']);
    window.dispatchEvent(new Event('bw:song-suggestions-changed'));
    writeOutbox('u', []);
  });
  expect(h.result.current).toBe(1);
  expect(db.asks[db.asks.length - 1].except).toEqual(['i1']);
  await act(async () => db.asks[db.asks.length - 1].answer(1));
  expect(h.result.current).toBe(1);
  expect(Math.max(...seen)).toBe(2 - 1);
});
