/**
 * How far the band plays a song from its digital score's file, in semitones. Nothing is counted up as the song is
 * written: it is measured each time from what is there, so it doesn't matter who wrote what, in which order, or with
 * which app. Two steps, added up:
 *
 *   1. from the file to the anchor, what the song was when the file arrived (song_scores.anchor, 346);
 *   2. from the anchor to the song now (its chart, else the chords over its words).
 *
 * Where the file's key and the anchor's label differ and the chords don't confirm it, nothing moves at all; nor when the
 * key moved since the file arrived and the chords don't confirm that.
 *
 * Without an anchor (a database without 346): from the file to the song now.
 *
 * A step moves notes only with two witnesses that agree: the key moved by t (as key signatures: C and Am are one),
 * and the chords fit at t and nowhere else. A label typed or put right alone moves nothing; neither does a chart replaced by another
 * section of the song. With a key missing on a side, only the whole sequence transposed exactly can say. With no chords
 * to compare, the label alone moves a file that has none, or a song of words whose label the file's key agreed with,
 * and only while the song has none either. A song that had none when the file arrived and has them now is measured
 * against the file's own.
 * Anything else: that step is 0, the notes stay as written. Pure.
 */
import { keyLabel, type SongChart } from '../ireal';
import { isChordToken } from '../lyrics';
import { chordTokenSymbol } from '../musicSymbols';
import { foldSemitones, parseKey, pitchClass, transposeKey } from '../transpose';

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

/** A chart as it was stored: an old one may lack a section's bars or a bar's chords. */
const chartChords = (chart: SongChart | null | undefined): string[] =>
  (Array.isArray(chart?.sections) ? chart.sections : [])
    .flatMap((s) => (Array.isArray(s?.bars) ? s.bars : []))
    .flatMap((b) => (Array.isArray(b?.chords) ? b.chords : []))
    .filter((c) => typeof c === 'string');
const wordChords = (lyrics: string | null | undefined): string[] => [...(lyrics ?? '').matchAll(/\[([^\]\s]{1,16})\]/g)].map((m) => m[1]).filter(isChordToken);

export const anchorOf = (song: SongNow): Anchor => ({ key: song.key || null, chart: chartChords(song.chart).slice(0, MOST), lyrics: wordChords(song.lyrics).slice(0, MOST) });

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 4000 && v.every((x) => typeof x === 'string');

/** A stored anchor, or one an app sent with the file: only in its shape. */
export function asAnchor(v: unknown): Anchor | null {
  const a = v as Anchor | null;
  return a && typeof a === 'object' && (a.key === null || typeof a.key === 'string') && texts(a.chart) && texts(a.lyrics) ? a : null;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const ALL = Array.from({ length: 12 }, (_, t) => t);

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
 * The ways `now` can be `ref` moved, both as changes of chord; none: they can't say. The same chords in the same order
 * of changes count at any length. Otherwise most of them must be there and enough of them; every way within a third of
 * the best counts too, so a part of a song that sits in several places says nothing (step takes one way only).
 */
function fits(ref: number[], now: number[]): number[] {
  const is = shape(now);
  const same = ALL.filter((t) => shape(up(ref, t)) === is);
  if (same.length) return same;
  const short = ref.length < now.length ? ref : now;
  const n = short.length;
  if (n < 4 && new Set(short).size < 3) return [];
  const found = ALL.map((t) => common(up(ref, t), now));
  const best = Math.max(...found);
  return best < 0.75 * n ? [] : ALL.filter((t) => found[t] > best - Math.max(1, Math.round(n / 3)));
}

const near = (n: number) => Math.max(1, Math.round(0.15 * n));

/** `now` is all of `ref` moved, chord for chord, long enough to say so, and no other way comes close; else null. */
function exact(ref: number[], now: number[]): number | null {
  if (now.length < 4 && new Set(now.map((c) => c >> 1)).size < 3) return null;
  const as = now.join();
  const t = ALL.find((x) => up(ref, x).join() === as);
  if (t === undefined || ALL.some((x) => x !== t && common(up(ref, x), now) > now.length - near(now.length))) return null;
  return foldSemitones(t);
}

/** The key signature a label says, as its major key: C and Am are one. Null: no key. */
function signature(label: string | null | undefined): number | null {
  const k = parseKey(label);
  return k && mod12(k.pc + (k.minor ? 3 : 0));
}

/** How far the second key is from the first; null: a side has none. */
function keys(from: string | null | undefined, to: string | null | undefined): number | null {
  const [a, b] = [signature(from), signature(to)];
  return a === null || b === null ? null : foldSemitones(b - a);
}

/**
 * The key the notes are in, moved `by` from the file, when that isn't the song's (as key signatures, in concert
 * pitch: a transposing instrument's part is in the song's key too); null when it is, or a side has no key.
 */
export function notesKey(file: string | null | undefined, by: number, song: string | null | undefined): string | null {
  const apart = keys(file, song);
  return apart === null || mod12(apart - by) === 0 ? null : transposeKey(keyLabel(file!)!, by);
}

/**
 * The song's chords, taken back `by`, are another key's than the notes': against the file's chords, or what the song
 * had when the file arrived where the file has none. False when they can't say.
 */
export function chordsAstray(file: SongChart | null | undefined, anchor: Anchor | null | undefined, by: number, now: SongNow): boolean {
  const inFile = changes(chartChords(file));
  const ref = inFile.length ? inFile : changes(anchor?.chart.length ? anchor.chart : (anchor?.lyrics.filter(isChordToken) ?? []));
  const chart = changes(chartChords(now.chart));
  const song = chart.length ? chart : changes(wordChords(now.lyrics));
  if (!ref.length || !song.length) return false;
  const ways = fits(ref, up(song, -by));
  return ways.length > 0 && !ways.includes(0);
}

type Pair = [ref: number[], now: number[]];

/**
 * One step. `pairs`: the chords to compare, the first that can say something does; `by`: how far the key moved;
 * `bare`: with no chords to compare, the label may speak alone.
 */
function step(pairs: Pair[], by: number | null, bare: boolean): number {
  const both = pairs.filter(([ref, now]) => ref.length && now.length);
  if (!both.length) return bare ? (by ?? 0) : 0;
  if (by === 0) return 0;
  for (const [ref, now] of both) {
    if (by === null) {
      const t = exact(ref, now);
      if (t !== null) return t;
    } else {
      const ways = fits(ref, now);
      if (ways.length) return ways.length === 1 && ways[0] === mod12(by) ? by : 0;
    }
  }
  return 0;
}

/** `file`: the chords and the key the score's file has (its form's chart). */
export function scoreMove(file: SongChart | null | undefined, anchor: Anchor | null | undefined, now: SongNow): number {
  const inFile = changes(chartChords(file));
  const chart = changes(chartChords(now.chart));
  const words = changes(wordChords(now.lyrics));
  const song = chart.length ? chart : words;
  if (!anchor) return step([[inFile, chart], [inFile, words]], keys(file?.key, now.key), false);
  const chartThen = changes(anchor.chart);
  // The database keeps every word in brackets ("Chorus" too).
  const wordsThen = changes(anchor.lyrics.filter(isChordToken));
  const then = chartThen.length ? chartThen : wordsThen;
  // Chords written since on a song that had none: only the file's own can be compared with them.
  if (!then.length && song.length) return step([[inFile, chart], [inFile, words]], keys(file?.key, now.key), false);
  /** How far the file's key is from the label the song had when the file arrived; null: one of them had none. */
  const apart = keys(file?.key, anchor.key);
  // A file added to a song is never moved by the label alone.
  const stood = step([[inFile, chartThen], [inFile, wordsThen]], apart, false);
  // The two keys differ and the chords don't say why: which is right isn't known, so the file stays in its own key
  // whatever the song did since. Never a third one.
  if (apart && !stood) return 0;
  // Chart against chart and words against words, whenever both times had them. With no chords to compare, the label
  // speaks alone only for notes without chords, or once the file's key showed it was right.
  const since = keys(anchor.key, now.key);
  const moved = step(
    [chart.length && chartThen.length ? [chartThen, chart] : [then, song], [wordsThen, words]],
    since,
    !then.length && !song.length && (!inFile.length || apart === 0),
  );
  // The key moved since and the chords don't say the same: not where it stood either, the file's own.
  if (since && !moved) return 0;
  return foldSemitones(stood + moved);
}
