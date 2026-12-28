import type { SongChart } from '../ireal';
import { transposeChart } from '../transpose';
import { anchorOf, scoreMove, type SongNow } from './move';
import { scoreBarIndex, type ScoreForm, type SongScore } from './parts';

/** What a song in Live or in Practice has when it has a digital score. */
export interface WithScore {
  digital?: SongScore;
  /** The score's bars: followed when the song has no chart and no words of its own (playhead.ts). */
  form?: SongChart;
}

const moved = new WeakMap<SongScore, Map<number, SongScore>>();
/** What was measured for a score and a song as it stood: measuring reads both through. */
const measured = new WeakMap<SongScore, Map<string, number>>();

function moveOf(score: SongScore, song: SongNow): number {
  const had = measured.get(score) ?? new Map<string, number>();
  measured.set(score, had);
  const as = JSON.stringify(anchorOf(song));
  let by = had.get(as);
  if (by === undefined) had.set(as, (by = scoreMove(score.form?.chart, score.anchor, song)));
  return by;
}

/**
 * The score as the band plays the song now: `shift`, measured from the song (move.ts), goes with it to whoever
 * draws its notes, and its form's chords are in the band's key, like the song's own. The same object for the same two.
 */
export function bandScore<S extends SongScore | null | undefined>(score: S, song: SongNow): S {
  const by = score ? moveOf(score, song) : 0;
  if (!score || !by) return score;
  const made = moved.get(score) ?? new Map<number, SongScore>();
  moved.set(score, made);
  let out = made.get(by);
  if (!out) made.set(by, (out = { ...score, shift: by, form: score.form && { ...score.form, chart: transposeChart(score.form.chart, by) } }));
  return out as S;
}

/** The song with its score, if it has one. The same object when it hasn't. `ownKey`: the song's, where `key` is the gig's. */
export function withScore<S extends { songId?: string; key?: string; ownKey?: string; chart?: SongChart | null; lyrics?: string }>(song: S, scores: ReadonlyMap<string, SongScore>): S & WithScore {
  const found = song.songId ? scores.get(song.songId) : undefined;
  const digital = found && bandScore(found, { key: song.ownKey ?? song.key, chart: song.chart, lyrics: song.lyrics });
  return digital ? { ...song, digital, ...(digital.form ? { form: digital.form.chart } : {}) } : song;
}

/**
 * The form a score's bars light up with, for a song that follows `chart` (its
 * own) or its words. Null when those are not the score's bars: the score then
 * stays still rather than light the wrong one.
 */
export function followedForm(score: Pick<SongScore, 'form'>, song: { chart?: SongChart | null; lyrics?: string | null }): ScoreForm | null {
  if (!score.form) return null;
  if (song.chart) {
    const at = scoreBarIndex(song.chart, score.form);
    if (!at) return null;
    // The cells are the song's chart's, also when it has no sections.
    const measures = song.chart.sections.flatMap((s, i) => s.bars.flatMap((_, b) => at(i, b) ?? []));
    const same = song.chart.sections.length === score.form.chart.sections.length && `${measures}` === `${score.form.measures}`;
    return same ? score.form : { chart: song.chart, measures };
  }
  return song.lyrics?.trim() ? null : score.form;
}
