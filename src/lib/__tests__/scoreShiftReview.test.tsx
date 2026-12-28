// The band's number when two saves meet, when the score's file changes under it, and how the moved chords are spelled.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ reads: [] as unknown[], shift: 0 as number | null }));
vi.mock('@/lib/supabase', () => {
  const answer = () => (h.shift === null ? { data: null, error: { message: 'no column' } } : { data: { score_shift: h.shift }, error: null });
  const from = (table: string) => ({
    select: (cols: string) => ({
      eq: (_c: string, id: string) => ({
        maybeSingle: () => {
          h.reads.push([table, cols, id]);
          return Promise.resolve(answer());
        },
      }),
    }),
  });
  return { supabase: { from }, isDemoMode: false };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/songScores', () => ({
  readScoreFile: () => Promise.resolve({ file: { parts: [{ id: 'P1', name: 'Voice' }], form: { chart: { sections: [] }, measures: [] } }, problem: null }),
  saveScore: () => Promise.resolve({ problem: null }),
  removeScore: () => Promise.resolve(null),
  assignParts: () => Promise.resolve({ problem: null }),
}));

import { ScorePartsSheet } from '@/app/components/score/ScorePartsSheet';
import { useScoreShift } from '@/lib/score/useScoreShift';
import { draftOf, mergeWithTheirs, resolvedShift, transposeDraft, type SongDraft } from '@/lib/songDraft';
import { prefersFlats, transposeChord, transposeKey } from '@/lib/transpose';
import type { Song } from '@/lib/services/songs';

afterEach(() => {
  cleanup();
  h.reads = [];
  h.shift = 0;
});

const chart = (...chords: string[]) => ({ title: 'Night Ferry', sections: [{ label: 'A', bars: chords.map((c) => ({ chords: [c] })) }] });
const song = (more: Record<string, unknown> = {}) =>
  ({ id: 's1', band_id: 'b1', title: 'Night Ferry', artist: '', key: 'F', bpm: 112, status: 'ready', lyrics: '[F]Night [C]ferry', chord_chart: chart('F', 'C'), notes: null, score_shift: 3, created_at: '', updated_at: 'a', ...more }) as unknown as Song;
const move = (s: Song, by: number) => transposeDraft(draftOf(s), by);
const after = (s: Song, d: SongDraft) => ({ ...s, key: d.key, chord_chart: d.chart, lyrics: d.lyrics, score_shift: d.scoreShift }) as Song;

describe('two saves meeting', () => {
  it('a bandmate put a typo right meanwhile and I take theirs: my key and chart stay moved, so does the score', () => {
    const base = song({ score_shift: 0 });
    const theirs = song({ score_shift: 0, lyrics: '[F]Night [C]ferries', updated_at: 'b' });
    const merged = mergeWithTheirs(base, move(base, 2), theirs);
    expect(merged.conflicts.map((c) => c.field)).toEqual(['lyrics']);
    const next = { ...merged.draft, lyrics: draftOf(theirs).lyrics };
    expect(resolvedShift('theirs', next, draftOf(theirs), ['lyrics'])).toBe(2);
  });

  it('their chords taken, their number with them', () => {
    const base = song({ score_shift: 0 });
    const theirs = after(base, move(base, -2));
    const merged = mergeWithTheirs(base, move(base, 2), theirs);
    const next = { ...merged.draft, key: draftOf(theirs).key, chart: draftOf(theirs).chart, lyrics: draftOf(theirs).lyrics };
    expect(resolvedShift('theirs', next, draftOf(theirs), merged.conflicts.map((c) => c.field))).toBe(-2);
  });

  it('a song of words only: their words are the chords on the page', () => {
    const base = song({ score_shift: 0, key: null, chord_chart: null });
    const theirs = draftOf(song({ score_shift: 0, key: null, chord_chart: null, lyrics: '[F]Night [C]ferries' }));
    expect(resolvedShift('theirs', { ...move(base, 2), lyrics: theirs.lyrics }, theirs, ['lyrics'])).toBe(0);
  });

  it('their file replaced and their chart put right: my move counts on the new file', () => {
    const base = song();
    const theirs = song({ score_shift: 0, chord_chart: chart('F', 'C7'), updated_at: 'b' });
    expect(mergeWithTheirs(base, move(base, 2), theirs).draft.scoreShift).toBe(2);
  });

  it('their file replaced and the song moved again, mine kept: by the interval from theirs, never my number', () => {
    const base = song();
    // On the new file (in F) they went down a tone's half: E, -1.
    const theirs = after(song({ score_shift: 0 }), move(song({ score_shift: 0 }), -1));
    expect(mergeWithTheirs(base, move(base, 2), theirs).draft.scoreShift).toBe(2);
  });

  it('both moved it, mine kept: the number of my chords', () => {
    const base = song({ score_shift: 0 });
    expect(mergeWithTheirs(base, move(base, 3), after(base, move(base, 2))).draft.scoreShift).toBe(3);
    expect(mergeWithTheirs(base, move(base, 2), after(base, move(base, 2))).draft.scoreShift).toBe(2);
  });
});

describe('a key in A minor', () => {
  it('writes Bb and Eb, and keeps the sharps of its own notes', () => {
    const flats = prefersFlats('Gm', 2);
    expect(transposeKey('Gm', 2)).toBe('Am');
    expect(transposeChord('G#maj7', 2, flats)).toBe('Bbmaj7');
    expect(transposeChord('Db', 2, flats)).toBe('Eb');
    expect(transposeChord('D7/F#', 2, flats)).toBe('E7/G#');
    expect(transposeChord('B', 2, flats)).toBe('C#');
    expect(transposeChord('E', 2, flats)).toBe('F#');
  });
});

describe('the number for a reader opened without it', () => {
  it('is read', async () => {
    h.shift = 2;
    const { result } = renderHook(() => useScoreShift('s1', undefined, true));
    await waitFor(() => expect(result.current).toBe(2));
    expect(h.reads).toEqual([['songs', 'score_shift', 's1']]);
  });

  it('given, or with no score, nothing is asked', () => {
    expect(renderHook(() => useScoreShift('s1', -3, true)).result.current).toBe(-3);
    expect(renderHook(() => useScoreShift('s1', undefined, false)).result.current).toBeUndefined();
    expect(h.reads).toEqual([]);
  });

  it('a database without the column says nothing', async () => {
    h.shift = null;
    const { result } = renderHook(() => useScoreShift('s1', undefined, true));
    await waitFor(() => expect(h.reads).toHaveLength(1));
    expect(result.current).toBeUndefined();
  });
});

describe('the score’s file changed from the song’s page', () => {
  const score = { songId: 's1', bandId: 'b1', path: 'p', fileName: 'a.musicxml', players: {}, parts: [{ id: 'P1', name: 'Voice' }], source: 'file', updatedAt: '' } as never;
  const open = () => {
    const changed = vi.fn();
    render(<ScorePartsSheet open onClose={() => {}} song={song({ score_shift: 2, time_signature: '4/4' })} score={score} onSongChanged={changed} />);
    return changed;
  };

  it('replaced: the song on screen takes the number as it is now', async () => {
    const changed = open();
    fireEvent.change(screen.getByTestId('score-file'), { target: { files: [new File(['x'], 'b.musicxml')] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Share the parts' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ score_shift: 0 })));
  });

  it('removed: the same', async () => {
    const changed = open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the score' }));
    const asks = await screen.findByRole('alertdialog').catch(() => screen.getAllByRole('dialog').slice(-1)[0]);
    fireEvent.click(within(asks).getByRole('button', { name: 'Remove the score' }));
    await waitFor(() => expect(changed).toHaveBeenCalledWith(expect.objectContaining({ score_shift: 0 })));
  });
});
