/**
 * The band's transpose takes the digital score along: songs.score_shift counts
 * the semitones the band has moved a song since its score was added, saved in
 * the same update as the key.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Song } from '../services/songs';
import { draftChanges, draftOf, mergeWithTheirs, transposeDraft, type SongDraft } from '../songDraft';
import { bandScore, withScore } from '../score/stage';
import type { SongScore } from '../score/parts';

const song = {
  id: 's1', band_id: 'b1', title: 'Night Ferry', artist: '', key: 'F', bpm: 112, status: 'ready', lyrics: '[F]Night [C]ferry',
  chord_chart: null, notes: null, score_shift: 0, created_at: '', updated_at: 'a',
} as unknown as Song;

const move = (s: Song, ...by: number[]) => by.reduce((d, n) => transposeDraft(d, n), draftOf(s));
const save = (s: Song, d: SongDraft) => ({ ...s, ...draftChanges(s, d) }) as Song;

describe('songs.score_shift in the band’s save', () => {
  it('moved up: the number goes in the same update as the key', () => {
    expect(draftChanges(song, move(song, 1, 1))).toMatchObject({ key: 'G', score_shift: 2 });
  });

  it('moved down', () => {
    expect(draftChanges(song, move(song, -1, -1, -1))).toMatchObject({ key: 'D', score_shift: -3 });
  });

  it('back to 0', () => {
    const up = save(song, move(song, 2));
    expect(draftChanges(up, move(up, -2))).toMatchObject({ key: 'F', score_shift: 0 });
  });

  it('twice in two saves, folded to the nearest way round', () => {
    const first = save(song, move(song, 2));
    expect(save(first, move(first, 2)).score_shift).toBe(4);
    const six = save(song, move(song, 6));
    expect(save(six, move(six, 2)).score_shift).toBe(-4);
  });

  it('a key typed by hand leaves it', () => {
    expect(draftChanges(song, { ...draftOf(song), key: 'A' })).toEqual({ key: 'A' });
  });

  it('a database without the column is not sent it', () => {
    const { score_shift: _none, ...old } = song as Song & { score_shift?: number };
    expect(draftChanges(old as Song, move(old as Song, 2))).not.toHaveProperty('score_shift');
  });

  it('a file picked in this draft moves with what is transposed after it', () => {
    const picked = { ...draftOf(song), digital: { file: {} as never, players: {}, on: null } };
    expect(transposeDraft(transposeDraft(picked, 1), 1).digital?.shift).toBe(2);
  });

  it('a bandmate replaced the file meanwhile: only my moves count on the new one', () => {
    const base = { ...song, score_shift: 3 } as Song;
    const merged = mergeWithTheirs(base, move(base, 2), { ...base, score_shift: 0 } as Song);
    expect(merged.write).toMatchObject({ score_shift: 2 });
  });
});

describe('the score as the band plays it', () => {
  const form = { measures: [0, 1], chart: { key: 'F', sections: [{ name: 'A', bars: [{ chords: ['F'] }, { chords: ['Bb', 'C7/E'] }] }] } };
  const score = { songId: 's1', bandId: 'b1', parts: [], form, players: {} } as unknown as SongScore;
  const chords = (s?: SongScore) => s!.form!.chart.sections.flatMap((x) => x.bars.flatMap((b) => b.chords));

  it('the same object when the band hasn’t moved it', () => {
    expect(bandScore(score, 0)).toBe(score);
    expect(bandScore(score, undefined)).toBe(score);
  });

  it('carries the number, and its form’s chords in the band’s key', () => {
    const moved = bandScore(score, 2)!;
    expect(moved.shift).toBe(2);
    expect(chords(moved)).toEqual(['G', 'C', 'D7/F#']);
    expect(bandScore(score, 2)).toBe(moved);
  });

  it('a song of Live takes both', () => {
    const live = withScore({ songId: 's1', scoreShift: 2 }, new Map([['s1', score]]));
    expect(live.digital?.shift).toBe(2);
    expect(live.form).toBe(live.digital?.form?.chart);
  });
});
