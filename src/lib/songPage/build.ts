import type { ChartBar, SongChart } from '@/lib/ireal';
import { addPhraseBar, dropPhraseBar, phraseAt } from '@/lib/phrase';
import { parseLyrics } from '@/lib/lyrics';
import { normalizeLyrics } from '@/lib/songFormat';
import { toToken } from './charts';

/** Building a chart by hand, on a big screen: sections and bars put in, moved, taken out. Its repeats are play.ts's. */
type Sections = SongChart['sections'];
const on = (c: SongChart, f: (s: Sections) => Sections): SongChart => ({ ...c, sections: f(c.sections) });
const put = <T,>(l: T[], i: number, ...x: T[]) => [...l.slice(0, i), ...x, ...l.slice(i)];
export const EMPTY = '%';
const blank = (n: number): ChartBar[] => Array.from({ length: n }, () => ({ chords: [EMPTY] }));
/** What a copy of a bar leaves behind: its repeats and jumps are its own. */
const plain = (b: ChartBar): ChartBar => ({ chords: [...b.chords], ...(b.cue ? { cue: b.cue } : {}), ...(b.fermata ? { fermata: true } : {}), ...(b.rhythm ? { rhythm: b.rhythm } : {}), ...(b.phrase?.bars === 1 ? { phrase: b.phrase } : {}) });
/** A song as it is stored: what a new chart starts from. */
export interface ChartSource { title: string; key?: string | null; bpm?: number | null; time_signature?: string | null; lyrics?: string | null }
export const blankChart = (s: ChartSource): SongChart => ({ v: 1, source: 'audio-analysis', title: s.title, key: s.key?.replace(/m$/, '-') || undefined, bpm: s.bpm || undefined, time: s.time_signature || '4/4', sections: [] });
/** From the chords on the words: one bar for each. */
export const fromWords = (s: ChartSource): SongChart => ({
  ...blankChart(s),
  sections: parseLyrics(normalizeLyrics(s.lyrics))
    .map((x) => ({ label: x.name ?? '', bars: x.lines.flatMap((l) => [...l.matchAll(/\[([^\]]+)\]/g)].flatMap((m) => { const c = toToken(m[1]); return c ? [{ chords: [c] }] : []; })) }))
    .filter((x) => x.bars.length),
});
export const addSection = (c: SongChart, label: string, first = 'C') => { const n = label === 'Verse' ? c.sections.filter((s) => /^Verse/.test(s.label ?? '')).length : 0; return on(c, (s) => [...s, { label: n ? `Verse ${n + 1}` : label, bars: [{ chords: [first] }, ...blank(3)] }]); };
export const nameSection = (c: SongChart, i: number, label: string) => on(c, (s) => s.map((x, k) => (k === i ? { ...x, label } : x)));
export const copySection = (c: SongChart, i: number) => on(c, (s) => put(s, i + 1, { ...s[i], bars: s[i].bars.map((b) => ({ ...b, chords: [...b.chords] })) }));
export const dropSection = (c: SongChart, i: number) => on(c, (s) => s.filter((_, k) => k !== i));
export const moveSection = (c: SongChart, i: number, by: number) => on(c, (s) => { const j = i + by; if (j < 0 || j >= s.length) return s; const l = [...s]; [l[i], l[j]] = [l[j], l[i]]; return l; });
const bars = (c: SongChart, i: number, f: (b: ChartBar[]) => ChartBar[]) => on(c, (s) => s.map((x, k) => (k === i ? { ...x, bars: f(x.bars) } : x)));
/** A bar after this one. What closes the section (a repeat, the last bar line) stays at its end. */
export const addBar = (c: SongChart, i: number, j: number, copy = false) => bars(c, i, (b) => {
  // Inside a phrase, the phrase gets an empty bar there too.
  const p = phraseAt(b, j); if (p >= 0 && p + b[p].phrase!.bars - 1 > j) b = b.map((x, k) => (k === p ? { ...x, phrase: addPhraseBar(x.phrase!, j - p) } : x));
  const { repeatEnd, final, doubleEnd, text, ...rest } = b[j], last = j === b.length - 1, next: ChartBar = copy ? plain(b[j]) : { chords: [EMPTY] };
  if (!last || (!repeatEnd && !final && !doubleEnd)) return put(b, j + 1, next);
  return [...b.slice(0, j), rest, { ...next, ...(repeatEnd ? { repeatEnd } : {}), ...(final ? { final } : {}), ...(doubleEnd ? { doubleEnd } : {}), ...(text ? { text } : {}) }];
});
/** A section's last bar goes with the section. The signs that open or close it go to the bar left at that end. */
export const dropBar = (c: SongChart, i: number, j: number) => {
  const b = c.sections[i].bars; if (b.length < 2) return dropSection(c, i);
  // A phrase loses the bar that goes, and starts from the next one if that was its first.
  const p = phraseAt(b, j), ph = p >= 0 ? dropPhraseBar(b[p].phrase!, j - p) : undefined;
  const x = b[j], left = (p < 0 ? b : b.map((y, k) => (k === p ? { ...y, phrase: ph } : p === j && k === j + 1 && ph ? { ...y, phrase: ph } : y))).filter((_, k) => k !== j);
  if (!j && x.repeatStart) left[0] = { ...left[0], repeatStart: true };
  if (j === b.length - 1) left[j - 1] = { ...left[j - 1], ...(x.repeatEnd ? { repeatEnd: true } : {}), ...(x.final ? { final: true } : {}), ...(x.doubleEnd ? { doubleEnd: true } : {}), ...(x.text && !left[j - 1].text ? { text: x.text } : {}) };
  return bars(c, i, () => left);
};
/** The next bar to write on, or none after the last. */
export const nextBar = (c: SongChart, i: number, j: number): [number, number] | null => (j + 1 < c.sections[i].bars.length ? [i, j + 1] : c.sections[i + 1]?.bars.length ? [i + 1, 0] : null);
