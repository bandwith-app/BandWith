/**
 * How far the band plays a song from its digital score's file, in semitones. Nothing is counted up as the song is
 * written: it is measured each time from what is there, so it doesn't matter who wrote what, in which order, or with
 * which app.
 *
 *   1. the chords of the file against the song's (its chart, else the chords over its words);
 *   2. else through the anchor, what the song was when the file arrived (song_scores.anchor, 346): how far it stood
 *      from the file then, and how far it has moved since;
 *   3. else, only with no chords to compare, its key label then and now.
 *
 * Chords always win over the label: a label put right moves no note. Pure.
 */
import type { SongChart } from '../ireal';
import { isChordToken } from '../lyrics';
import { chordTokenSymbol } from '../musicSymbols';
import { foldSemitones, parseKey, pitchClass } from '../transpose';

/** The song as it was when its score's file arrived. */
export interface Anchor {
  key: string | null;
  /** The chords of its chart, and those over its words, as written. */
  chart: string[];
  lyrics: string[];
}

/** The song as it is now: its own key and words, never a gig's. */
export interface SongNow {
  key?: string | null;
  chart?: SongChart | null;
  lyrics?: string | null;
}

/** A song is read this far. */
const MOST = 400;

const chartChords = (chart: SongChart | null | undefined): string[] => chart?.sections.flatMap((s) => s.bars.flatMap((b) => b.chords)) ?? [];
const wordChords = (lyrics: string | null | undefined): string[] => [...(lyrics ?? '').matchAll(/\[([^\]\s]{1,16})\]/g)].map((m) => m[1]).filter(isChordToken);

export const anchorOf = (song: SongNow): Anchor => ({ key: song.key || null, chart: chartChords(song.chart).slice(0, MOST), lyrics: wordChords(song.lyrics).slice(0, MOST) });

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 4000 && v.every((x) => typeof x === 'string');

/** A stored anchor, or one an app sent with the file: only in its shape. */
export function asAnchor(v: unknown): Anchor | null {
  const a = v as Anchor | null;
  return a && typeof a === 'object' && (a.key === null || typeof a.key === 'string') && texts(a.chart) && texts(a.lyrics) ? a : null;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/**
 * The changes of chord, each as its root and whether it is minor (or diminished): a chart simplified keeps both.
 * Sevenths, tensions and basses don't count.
 */
function changes(chords: readonly string[]): number[] {
  const out: number[] = [];
  for (const c of chords) {
    if (chordTokenSymbol(c)) continue;
    const m = c.match(/^([A-G][b#♭♯]?)([^/]*)/);
    if (!m) continue;
    const code = pitchClass(m[1])! * 2 + (/^(-|m(?!aj)|dim|o|h|ø|°)/.test(m[2]) ? 1 : 0);
    if (code !== out[out.length - 1]) out.push(code);
  }
  return out.slice(0, MOST);
}

const up = (seq: number[], by: number) => seq.map((c) => mod12((c >> 1) + by) * 2 + (c & 1));

/** Which chords there are and which follows which, the last back to the first: the same however often it repeats. */
const shape = (seq: number[]) => {
  const round = seq.length > 1 && seq[0] === seq[seq.length - 1] ? seq.slice(0, -1) : seq;
  return [...new Set([...round, ...(round.length > 1 ? round.map((c, i) => 100 + c * 24 + round[(i + 1) % round.length]) : [])])].sort((a, b) => a - b).join();
};

/** The longest run of changes both have, in order (others may stand between). */
function common(a: number[], b: number[]): number {
  const row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    let left = 0;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = x === b[j - 1] ? left + 1 : Math.max(above, row[j - 1]);
      left = above;
    }
  }
  return row[b.length];
}

/**
 * How far `now` is from `ref`, both as changes of chord; null: they can't say. The same chords in the same order of
 * changes count at any length. Otherwise most of them must be there, enough of them, and no other way nearly as good.
 * Where two ways fit alike, the key labels may pick between those two, never anything else.
 */
function measure(ref: number[], now: number[], hint: number | null): number | null {
  if (!ref.length || !now.length) return null;
  const all = Array.from({ length: 12 }, (_, t) => t);
  const is = shape(now);
  let fits = all.filter((t) => shape(up(ref, t)) === is);
  if (!fits.length) {
    const short = ref.length < now.length ? ref : now;
    const n = short.length;
    if (n < 4 && new Set(short).size < 3) return null;
    const found = all.map((t) => common(up(ref, t), now));
    const best = Math.max(...found);
    if (best < 0.75 * n) return null;
    const near = Math.max(1, Math.round(0.15 * n));
    fits = all.filter((t) => found[t] > best - near);
  }
  if (fits.length === 1) return foldSemitones(fits[0]);
  return hint !== null && fits.includes(mod12(hint)) ? foldSemitones(hint) : null;
}

/** How far the second key label is from the first, in the same mode; null: they can't say. */
function labels(from: string | null | undefined, to: string | null | undefined): number | null {
  const [a, b] = [parseKey(from), parseKey(to)];
  return a && b && a.minor === b.minor ? foldSemitones(b.pc - a.pc) : null;
}

/** `file`: the chords the score's file has (its form's chart). */
export function scoreMove(file: SongChart | null | undefined, anchor: Anchor | null | undefined, now: SongNow): number {
  const inFile = changes(chartChords(file));
  const chart = changes(chartChords(now.chart));
  const words = changes(wordChords(now.lyrics));
  const song = chart.length ? chart : words;
  const direct = measure(inFile, song, labels(file?.key, now.key));
  if (direct !== null) return direct;
  if (!anchor) return 0;
  const chartThen = changes(anchor.chart);
  // The database keeps every word in brackets ("Chorus" too).
  const wordsThen = changes(anchor.lyrics.filter(isChordToken));
  const then = chartThen.length ? chartThen : wordsThen;
  const stood = measure(inFile, then, labels(file?.key, anchor.key)) ?? 0;
  const hint = labels(anchor.key, now.key);
  // Chart against chart and words against words, whenever both times had them.
  const moved =
    (chart.length && chartThen.length ? measure(chartThen, chart, hint) : measure(then, song, hint)) ??
    measure(wordsThen, words, hint) ??
    (!song.length || !then.length ? hint : null);
  return foldSemitones(stood + (moved ?? 0));
}
