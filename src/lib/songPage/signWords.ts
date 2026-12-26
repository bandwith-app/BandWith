import type { BandMarks } from './bandMarks';
import { BAR_SIGNS, SECTION_SIGNS } from './charts';

/**
 * A sign in the reader's language. The ready ones are stored in English and
 * said in every language; the band's own words are said as written. Several on
 * one place are joined with " · ", and one time only is "2nd: Build".
 */
type Say = (key: string, vars?: Record<string, string | number>) => string;
const READY = new Set([...BAR_SIGNS, ...SECTION_SIGNS]);
export const signText = (text: string, t: Say): string =>
  text
    .split(' · ')
    .map((x) => {
      const once = x.match(/^(\d+)(?:st|nd|rd|th): (.+)$/);
      const say = (w: string) => (READY.has(w) ? t(w, { context: 'sign' }) : w);
      return once ? `${nthTime(Number(once[1]), t)}: ${say(once[2])}` : say(x);
    })
    .join(' · ');
/** "1st", "2nd"… as each language writes it. */
export const nthTime = (n: number, t: Say): string => (n === 1 ? t('1st', { context: 'time' }) : n === 2 ? t('2nd', { context: 'time' }) : n === 3 ? t('3rd', { context: 'time' }) : t('{n}th', { n }));
/** What is written on a part with no words (bandSigns' `before`): "Bass only, bar 4: Stop". */
export const waitText = (text: string, t: Say): string =>
  text
    .split(', ')
    .map((x) => {
      const bar = x.match(/^bar (\d+) (.+)$/);
      return bar ? t('bar {n}: {sign}', { n: Number(bar[1]), sign: signText(bar[2], t) }) : signText(x, t);
    })
    .join(', ');
/** What a band wrote on a song, in a line: "Stop · Soft · Harmony". Where two versions are compared. */
export const marksText = (marks: BandMarks | null | undefined, t: Say): string =>
  [
    ...(marks?.signs ?? []).map((s) => signText([s.t, s.hold ? 'Hold' : ''].filter(Boolean).join(' · '), t)),
    ...Object.values(marks?.names ?? {}),
    ...(marks?.inks || marks?.tints ? [t('Colors')] : []),
    ...(marks?.shapes ? [t('Chord shapes')] : []),
  ].join(' · ');
