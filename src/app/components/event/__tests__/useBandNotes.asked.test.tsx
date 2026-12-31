import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const read = vi.fn();
vi.mock('@/lib/services/rehearsalNotes', async (real) => ({ ...(await real<object>()), fetchOpenBandNotes: (...a: unknown[]) => read(...a), fetchMyHiddenNotes: () => hiddenRead() }));
const hiddenRead = vi.fn(async () => new Set<string>());

const pack = vi.fn();
vi.mock('@/lib/livePackStore', async (real) => ({ ...(await real<object>()), openBandNotesFromPacks: async (_u: string, _b: string, withSent: (rows: unknown[], at?: string) => unknown[]) => {
  const kept = await pack();
  return kept && withSent(kept.rows, kept.at);
} }));

import { bandNotesChanged, clearBandNotesCache, useBandNotes } from '../useBandNotes';
import { flushOutbox, queueNoteOp, readOutbox } from '@/lib/rehearsalNotesOutbox';

const ask = (id: string) => ({ id, bandId: 'b', eventId: '', date: '2026-12-30', sessionId: null, songId: 's1', songTitle: 'Paper Boats', preset: null, section: null, body: 'The ending', scope: 'members', status: 'open', markedAtS: null, createdBy: 'a', okBy: null, okAt: null, createdAt: '2026-12-30T10:00:00Z', assignees: [{ userId: 'me', practisedAt: null }] });
afterEach(cleanup);

it('an ask that just arrived is there at once, on the screens open and on the one opened by its notice (review of 370)', async () => {
  read.mockResolvedValue([]);
  const home = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(home.result.current.loaded).toBe(true));
  read.mockResolvedValue([ask('n1')]);
  // Read less than a minute ago: a page opened now shows that copy...
  const before = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(before.result.current.loaded).toBe(true));
  expect(before.result.current.notes).toEqual([]);
  // ...unless something new came.
  act(() => bandNotesChanged('b'));
  const song = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(song.result.current.notes.map((n) => n.id)).toEqual(['n1']));
  await waitFor(() => expect(home.result.current.notes.map((n) => n.id)).toEqual(['n1']));
});

it('three screens, one read; one still under way when something new comes never puts the old list back', async () => {
  act(() => bandNotesChanged('b'));
  let old: (v: unknown) => void = () => {};
  read.mockReset().mockImplementationOnce(() => new Promise((r) => (old = r))).mockResolvedValue([ask('new')]);
  const screens = [1, 2, 3].map(() => renderHook(() => useBandNotes('b', 'me')));
  expect(read).toHaveBeenCalledTimes(1);
  act(() => bandNotesChanged('b'));
  await waitFor(() => screens.forEach((s) => expect(s.result.current.notes.map((n) => n.id)).toEqual(['new'])));
  expect(read).toHaveBeenCalledTimes(2);
  await act(async () => old([]));
  screens.forEach((s) => expect(s.result.current.notes.map((n) => n.id)).toEqual(['new']));
  const later = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(later.result.current.notes.map((n) => n.id)).toEqual(['new']));
});

it('practiced with no signal, sent later by the app itself: never back to not practiced, on this screen or the next (walk of Dec 31)', async () => {
  act(() => bandNotesChanged('b'));
  read.mockReset().mockResolvedValue([ask('n1')]);
  const song = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(song.result.current.notes).toHaveLength(1));
  const practised = (r: typeof song) => !!r.result.current.notes[0]?.assignees[0].practisedAt;
  act(() => void queueNoteOp('me', { kind: 'practised', id: 'n1', userId: 'me', value: true }));
  expect(practised(song)).toBe(true);
  // The signal is back; the read after it is slow, or finds none.
  read.mockResolvedValue(null);
  const seen: boolean[] = [];
  const ok = async () => ({ error: null });
  await act(async () => {
    const sent = flushOutbox('me', { save: ok, remove: ok, practised: ok, ok });
    window.addEventListener('bw:rehearsal-notes-outbox', () => seen.push(practised(song)));
    await sent;
  });
  expect(seen).not.toContain(false);
  expect(practised(song)).toBe(true);
  const home = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(home.result.current.loaded).toBe(true));
  expect(practised(home)).toBe(true);
});

it('the app opened with no signal (its list is the copy on the device): sent later, still practiced, there and on a screen opened after', async () => {
  clearBandNotesCache();
  read.mockReset().mockResolvedValue(null);
  pack.mockResolvedValue({ rows: [ask('n2')], at: '2026-12-30T10:00:00Z' });
  const song = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(song.result.current.notes).toHaveLength(1));
  const practised = (r: typeof song) => !!r.result.current.notes[0]?.assignees[0].practisedAt;
  act(() => void queueNoteOp('me', { kind: 'practised', id: 'n2', userId: 'me', value: true }));
  const ok = async () => ({ error: null });
  await act(async () => void (await flushOutbox('me', { save: ok, remove: ok, practised: ok, ok })));
  // The reads after it get no answer: the old copy is asked for again.
  await waitFor(() => expect(pack.mock.calls.length).toBeGreaterThan(1));
  await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  expect(practised(song)).toBe(true);
  const home = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(home.result.current.loaded).toBe(true));
  expect(practised(home)).toBe(true);
});

it('a copy read after my change went: what is in it stays, nothing of mine is put back over it (review of Dec 31)', async () => {
  const ok = async () => ({ error: null });
  queueNoteOp('me', { kind: 'save', before: [], note: { ...ask('n5'), body: 'My old words' } as never });
  await flushOutbox('me', { save: ok, remove: ok, practised: ok, ok });
  clearBandNotesCache();
  read.mockReset().mockResolvedValue(null);
  pack.mockResolvedValue({ rows: [{ ...ask('n5'), body: 'Their new words' }], at: new Date(Date.now() + 1000).toISOString() });
  const song = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(song.result.current.notes.find((n) => n.id === 'n5')?.body).toBe('Their new words'));
});

it('hidden while my hidden list is being read: it stays hidden (review of Dec 31)', async () => {
  clearBandNotesCache();
  read.mockReset().mockResolvedValue([ask('n6')]);
  let answer: (ids: Set<string>) => void = () => {};
  hiddenRead.mockImplementationOnce(() => new Promise((r) => (answer = r)));
  const home = renderHook(() => useBandNotes('b', 'me'));
  await waitFor(() => expect(home.result.current.loaded).toBe(true));
  const ok = async () => ({ error: null });
  act(() => void queueNoteOp('me', { kind: 'hide', id: 'n6', userId: 'me', value: true }));
  await act(async () => void (await flushOutbox('me', { save: ok, remove: ok, practised: ok, ok, hide: ok })));
  expect(readOutbox('me')).toEqual([]);
  await act(async () => answer(new Set()));
  expect(home.result.current.hidden.has('n6')).toBe(true);
});
