// The band's number through the offline queue, the editor's score sheet, two saves at once and a save the server moves.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  now: null as unknown,
  sent: [] as unknown[],
  selects: [] as string[],
  row: {} as Record<string, unknown>,
  error: null as unknown,
  writes: [] as unknown[],
}));
vi.mock('@/lib/supabase', () => {
  const chain = (cols?: unknown) => {
    const q: Record<string, unknown> = {
      eq: () => q,
      is: () => q,
      select: (c: string) => (h.selects.push(c), Promise.resolve({ data: [h.row], error: null })),
      then: (done: (v: unknown) => unknown) => done({ error: h.error }),
      cols,
    };
    return q;
  };
  // What a save reads on the side (the other recording's times): nothing there.
  const none = () => {
    const q: Record<string, unknown> = { eq: () => q, maybeSingle: () => Promise.resolve({ data: null, error: null }), single: () => Promise.resolve({ data: null, error: null }) };
    return q;
  };
  return { supabase: { from: () => ({ select: none, update: (row: unknown) => (h.writes.push(row), chain()) }) }, isDemoMode: false };
});
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: () => Promise.resolve() }));
vi.mock('@/lib/tellBand', () => ({ songNewsBefore: () => null }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/flags', async (real) => ({ ...(await real<typeof import('@/lib/flags')>()), useBandFlag: () => true }));
vi.mock('@/lib/songBand', () => ({ useSongBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', members: [] } }), useOnlyMine: () => false }));
vi.mock('@/lib/score/store', async (real) => ({ ...(await real<typeof import('@/lib/score/store')>()), useSongScore: () => null, loadScores: () => Promise.resolve(true), heldScore: () => ({ path: 'old' }) }));
vi.mock('@/lib/services/songScores', () => ({
  readScoreFile: () => Promise.resolve({ file: null, problem: 'offline' }),
  saveScore: () => Promise.resolve({ problem: null }),
  removeScore: () => Promise.resolve(null),
  assignParts: () => Promise.resolve({ problem: null }),
}));

import { useScoreParts } from '@/app/components/songs/editor/ScoreParts';
import { replaySongEdit, withSongEdit } from '@/lib/offline/songEditReplay';
import * as save from '@/lib/songDraftSave';
import { draftOf, mergeWithTheirs, transposeDraft, type SongDraft } from '@/lib/songDraft';
import { saveDigital } from '@/lib/score/draft';
import type { Song } from '@/lib/services/songs';
import type { SongEdit } from '@/app/components/songs/useSongEdit';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  h.selects = [];
  h.writes = [];
  h.row = {};
  h.error = null;
});

const song = (more: Record<string, unknown> = {}) =>
  ({ id: 's1', band_id: 'b1', title: 'Night Ferry', artist: '', key: 'F', bpm: 112, status: 'ready', lyrics: '[F]Night [C]ferry', chord_chart: null, notes: null, score_shift: 0, created_at: '', updated_at: 'a', ...more }) as unknown as Song;
const move = (s: Song, by: number) => transposeDraft(draftOf(s), by);
const after = (s: Song, d: SongDraft) => ({ ...s, key: d.key, chord_chart: d.chart, lyrics: d.lyrics, score_shift: d.scoreShift }) as Song;

describe('a transpose waiting offline while the score’s file is replaced', () => {
  const opened = song({ score_shift: 3 });
  const queued = { songId: 's1', bandId: 'b1', title: 'Night Ferry', base: draftOf(opened), draft: move(opened, 2) };

  it('is sent, with only my move on the new file', async () => {
    vi.spyOn(save, 'readSongNow').mockResolvedValue(song({ score_shift: 0, updated_at: 'b' }) as never);
    const sent = vi.spyOn(save, 'saveSongDraft').mockImplementation(async (s, d) => ({ saved: after(s, d) }));
    expect(await replaySongEdit(queued)).toEqual({ ok: true });
    expect(sent.mock.calls[0][1].scoreShift).toBe(2);
  });

  it('and shows so while it waits', () => {
    expect(withSongEdit(song({ score_shift: 0 }), queued).score_shift).toBe(2);
  });
});

describe('two admins transposing a song with no key and no chart at once', () => {
  it('counts once: the chords in the words say they moved it', () => {
    const base = song({ key: null });
    expect(mergeWithTheirs(base, move(base, 2), after(base, move(base, 2))).draft.scoreShift).toBe(2);
    expect(mergeWithTheirs(base, move(base, 3), after(base, move(base, 2))).draft.scoreShift).toBe(3);
  });

  it('with nothing to compare, mine; after a new file, my move', () => {
    const bare = song({ key: null, lyrics: '' });
    expect(mergeWithTheirs(bare, move(bare, 2), after(bare, move(bare, 2))).draft.scoreShift).toBe(2);
    const three = song({ key: null, lyrics: '', score_shift: 3 });
    expect(mergeWithTheirs(three, move(three, 2), song({ key: null, lyrics: '', score_shift: 0 })).draft.scoreShift).toBe(2);
  });
});

describe('a list row the chord editor patched, transposed with its old timestamp', () => {
  it('the number the database wrote stays, and my move goes on top', () => {
    const row = song({ lyrics: '[G]Night [D]ferry' });
    const stored = song({ lyrics: '[G]Night [D]ferry', score_shift: 2, updated_at: 'b' });
    expect(mergeWithTheirs(row, move(row, 2), stored).draft.scoreShift).toBe(4);
  });
});

describe('the parts opened again on a file transposed before Save', () => {
  it('keeps what it was transposed', async () => {
    const file = { parts: [{ id: 'P1', name: 'Voice' }], form: { chart: { sections: [] }, measures: [] } };
    let draft = { ...draftOf(song()), digital: { file, players: {}, shift: 2, on: null } } as unknown as SongDraft;
    const setDraft = (next: (d: SongDraft) => SongDraft) => {
      draft = next(draft);
    };
    const Editor = () => {
      const parts = useScoreParts({ edit: { draft, setDraft, loaded: song() } as unknown as SongEdit })!;
      return <>{parts.row}{parts.sheet}</>;
    };
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: 'Who plays what' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the song' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add to the song' })).toBeNull());
    expect(draft.digital?.shift).toBe(2);
  });
});

describe('the score uploaded and its number not written', () => {
  it('says so, apart from a score that didn’t go up', async () => {
    h.error = { message: 'no' };
    expect(await saveDigital('u', { id: 's1', band_id: 'b1' }, { file: {} as never, players: {}, on: 'old', shift: 2 })).toBe('shift');
  });
});

describe('a save the server moves the number on', () => {
  it('gives the song back with the number as stored', async () => {
    h.row = { id: 's1', updated_at: 'b', score_shift: 2 };
    const res = await save.saveSongDraft(song(), { ...draftOf(song()), key: 'G', lyrics: '[G]Night [D]ferry' });
    expect(res.saved?.score_shift).toBe(2);
  });

  it('a database without the column is not asked for it', async () => {
    h.row = { id: 's1', updated_at: 'b' };
    const { score_shift: _none, ...old } = song() as Song & { score_shift?: number };
    await save.saveSongDraft(old as Song, { ...draftOf(old as Song), key: 'G' });
    expect(h.selects).toEqual(['id, updated_at']);
  });
});
