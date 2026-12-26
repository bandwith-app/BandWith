import type { SongChart } from '../ireal';
import { scoreBarIndex, type ScoreForm, type SongScore } from './parts';

/** What a song in Live or in Practice has when it has a digital score. */
export interface WithScore {
  digital?: SongScore;
  /** The score's bars: followed when the song has no chart and no words of its own (playhead.ts). */
  form?: SongChart;
}

/** The song with its score, if it has one. The same object when it hasn't. */
export function withScore<S extends { songId?: string }>(song: S, scores: ReadonlyMap<string, SongScore>): S & WithScore {
  const digital = song.songId ? scores.get(song.songId) : undefined;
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
