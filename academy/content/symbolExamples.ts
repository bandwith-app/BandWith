/**
 * A few numbered bars for each sign that changes the order they are played in (guide `chart-symbols`).
 * The order isn't written here: it is the one the app itself plays (src/lib/unrollChart.ts), so the guide
 * can't say another one. The bars are numbers in every language, so they are not part of the translations.
 */
import type { ChartBar } from '@/lib/ireal';
import { unrollChart } from '@/lib/unrollChart';

export type ExampleBar = Omit<ChartBar, 'chords'> & { again?: '%' | '%%' };

const EXAMPLES: Record<string, ExampleBar[]> = {
  'repeat-start': [{}, { repeatStart: true }, { repeatEnd: true }],
  'repeat-end': [{}, { repeatEnd: true }, {}],
  'repeat-times:3': [{ repeatStart: true }, { repeatEnd: true, text: '3x' }],
  'ending:1': [{ repeatStart: true }, { ending: 1, repeatEnd: true }, { ending: 2 }],
  'ending:2': [{ repeatStart: true }, { ending: 1, repeatEnd: true }, { ending: 2 }],
  'repeat-bar': [{}, { again: '%' }],
  'repeat-two-bars': [{}, {}, { again: '%%', span: 2 }],
  segno: [{}, { segno: true }, { text: 'D.S.' }],
  coda: [{}, { coda: true }, { text: 'D.C. al Coda' }, { coda: true }],
  'to-coda': [{}, { text: 'To Coda' }, { text: 'D.C. al Coda' }, { coda: true }],
  dc: [{}, {}, { text: 'D.C.' }],
  'dc-al-coda': [{}, { coda: true }, { text: 'D.C. al Coda' }, { coda: true }],
  'dc-al-fine': [{}, { text: 'Fine' }, { text: 'D.C. al Fine' }],
  'dc-al-ending:2': [{ repeatStart: true }, { ending: 1, repeatEnd: true }, { ending: 2, text: 'D.C. al 2nd End.' }],
  ds: [{}, { segno: true }, { text: 'D.S.' }],
  'ds-al-coda': [{}, { segno: true, coda: true }, { text: 'D.S. al Coda' }, { coda: true }],
  'ds-al-fine': [{}, { segno: true }, { text: 'Fine' }, { text: 'D.S. al Fine' }],
  'ds-al-ending:2': [{}, { segno: true, repeatStart: true }, { ending: 1, repeatEnd: true }, { ending: 2, text: 'D.S. al 2nd End.' }],
  fine: [{}, { text: 'Fine' }, { text: 'D.C. al Fine' }],
};

/** The bars of a sign's example and the numbers played, or null for a sign that leaves the order as written. */
export function symbolExample(r: { symbol: string; n?: number }): { bars: ExampleBar[]; plays: string[] } | null {
  const bars = EXAMPLES[r.n ? `${r.symbol}:${r.n}` : r.symbol];
  if (!bars) return null;
  const played = unrollChart({ v: 1, source: 'ireal', title: '', sections: [{ label: null, bars: bars.map(({ again, ...b }, i) => ({ ...b, chords: [again ?? String(i + 1)] })) }] });
  return { bars, plays: played.map((b) => b.chords[0]) };
}

/** The same bars as one line of text, for the static pages: "1 |: 2 | 3 :|". */
export const exampleLine = (bars: ExampleBar[]): string =>
  bars
    .map((b, i) => [b.repeatStart ? '|:' : i ? '|' : '', b.ending ? `${b.ending}.` : '', b.segno ? '(segno)' : '', b.again ?? String(i + 1), b.coda ? '(coda)' : '', b.text ?? '', b.repeatEnd ? ':|' : ''].filter(Boolean).join(' '))
    .join(' ')
    .replace(/:\| \|:?/g, (m) => (m.endsWith(':') ? ':| |:' : ':|'));
