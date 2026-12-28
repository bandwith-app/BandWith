/**
 * Transposing chords and keys by semitones: iReal tokens in chord charts
 * ("Eb^7", "A-7/G"), chords inline in lyrics ("[F#m7b5]") and the song's key
 * ("Bb", "F#m", "C maj"). Spelling follows the target key: flats in F, Bb,
 * Eb… (and their minors), sharps elsewhere.
 */
import { fifthsOf, fold, type Phrase } from './phrase';
import { chordTokenSymbol } from './musicSymbols';
import type { SongChart } from './ireal';
import { isChordToken } from './lyrics';

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Pitch class of a note name ("Bb" → 10, "F#" → 6, "E♭" → 3), or null. */
export function pitchClass(note: string): number | null {
  const m = note.match(/^([A-Ga-g])([b#♭♯]*)$/);
  if (!m) return null;
  let pc = PC[m[1].toUpperCase()];
  for (const c of m[2]) pc += c === '#' || c === '♯' ? 1 : -1;
  return ((pc % 12) + 12) % 12;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Major keys written with flats (by pitch class): F, Bb, Eb, Ab, Db (F# rather than Gb). */
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1]);
/** Minor keys written with flats: Dm, Gm, Cm, Fm, Bbm, Ebm. */
const FLAT_MINORS = new Set([2, 7, 0, 5, 10, 3]);

/** A key in any of the app's spellings: "Bb", "F#m", "C-", "A minor", "Eb maj". */
export function parseKey(key: string | null | undefined): { pc: number; minor: boolean; rest: string } | null {
  const m = (key || '').trim().match(/^([A-Ga-g][b#♭♯]?)(.*)$/);
  if (!m) return null;
  const pc = pitchClass(m[1]);
  if (pc == null) return null;
  const rest = m[2];
  const minor = /^\s*(-|m(?!aj)|min)/i.test(rest);
  return { pc, minor, rest };
}

/** Flats or sharps for a key moved by `semitones` (no key: flats for the common pop keys). */
export function prefersFlats(key: string | null | undefined, semitones: number): Spelling {
  const k = parseKey(key);
  if (!k) return true;
  const pc = mod12(k.pc + semitones);
  if (k.minor) return pc === 9 ? 'am' : FLAT_MINORS.has(pc);
  return FLAT_MAJORS.has(pc) || pc === 0;
}

/** A minor and the chords around it: Bb and Eb, but G#, C# and F#. */
const MIXED = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

/** How accidentals are written: all flats, all sharps, or A minor's own mix. */
export type Spelling = boolean | 'am';

const noteName = (pc: number, flats: Spelling) => (flats === 'am' ? MIXED : flats ? FLATS : SHARPS)[mod12(pc)];

/** One note name moved: "Bb" +2 → "C". Unknown text comes back as is. */
const moveNote = (note: string, semitones: number, flats: Spelling) => {
  const pc = pitchClass(note);
  return pc == null ? note : noteName(pc + semitones, flats);
};

/**
 * One chord moved by `semitones`: root and bass note, the quality untouched.
 * Works for iReal tokens ("Eb^7", "Bh7/F", "W/C") and plain chords ("F#m7b5", "Bb/D").
 */
export function transposeChord(chord: string, semitones: number, flats: Spelling = true): string {
  if (!semitones || chordTokenSymbol(chord)) return chord;
  const m = chord.match(/^([A-G][b#♭♯]?|W)(.*?)(?:\/([A-G][b#♭♯]?))?$/);
  if (!m) return chord;
  const [, root, quality, bass] = m;
  const r = root === 'W' ? 'W' : moveNote(root, semitones, flats);
  return `${r}${quality}${bass ? `/${moveNote(bass, semitones, flats)}` : ''}`;
}

/** The song's key moved, keeping its own style ("F#m" -2 → "Em", "Bb" +1 → "B", "C-" → "D-"). */
export function transposeKey(key: string, semitones: number): string {
  const k = parseKey(key);
  if (!k || !semitones) return key;
  return `${noteName(k.pc + semitones, prefersFlats(key, semitones))}${k.rest}`;
}

/** Inline chords of lyrics ("[Am]words") moved; other bracketed text stays. */
export function transposeLyrics(lyrics: string, semitones: number, flats: Spelling = true): string {
  if (!semitones) return lyrics;
  return lyrics.replace(/\[([^\]\s]{1,16})\]/g, (all, c: string) => (isChordToken(c) ? `[${transposeChord(c, semitones, flats)}]` : all));
}

/**
 * All the chords of a chart in short: how high the first one is, and how each of the others stands to it. Two charts
 * with the same second part are the same chords, moved together. Null: one chord, or none, proves nothing.
 */
function chordsMark(chart: SongChart): string | null {
  let first: number | null = null;
  let hash = 5381;
  const roots = new Set<number>();
  const add = (s: string) => {
    for (let i = 0; i < s.length; i++) hash = ((hash * 33) ^ s.charCodeAt(i)) >>> 0;
  };
  for (const c of chart.sections.flatMap((s) => s.bars.flatMap((b) => [...b.chords, '|']))) {
    const m = c === '|' || chordTokenSymbol(c) ? null : c.match(/^([A-G][b#♭♯]?)(.*?)(?:\/([A-G][b#♭♯]?))?$/);
    if (!m) {
      add(c);
      continue;
    }
    const root = pitchClass(m[1])!;
    first ??= root;
    roots.add(root);
    add(`${mod12(root - first)}${m[2]}${m[3] ? `/${mod12(pitchClass(m[3])! - first)}` : ''};`);
  }
  return first == null || roots.size < 2 ? null : `${first}:${hash.toString(36)}`;
}

/** How far a chart's chords moved, all together, since `at`; 0: not at all, or it can't be told (a chord changed too). */
function movedSince(at: unknown, now: string | null): number {
  if (typeof at !== 'string' || !now) return 0;
  const [from, was] = at.split(':');
  const [to, is] = now.split(':');
  return was === is ? fold(Number(to) - Number(from)) : 0;
}

const rootsOf = (chords: string[]) => chords.flatMap((c) => (chordTokenSymbol(c) ? [] : [pitchClass(c.match(/^[A-G][b#♭♯]?/)?.[0] ?? '')])).filter((pc): pc is number => pc != null);
/** The chords of a chart, and those written in lyrics, as pitch classes in order. */
export const chartRoots = (chart: SongChart | null | undefined): number[] => rootsOf(chart?.sections.flatMap((s) => s.bars.flatMap((b) => b.chords)) ?? []);
export const lyricRoots = (lyrics: string): number[] => rootsOf([...lyrics.matchAll(/\[([^\]\s]{1,16})\]/g)].map((m) => m[1]).filter(isChordToken));

/** How far most of the same chords moved, −5…+6; null: they can't say (none, another count, no common move). */
export function chordsApart(from: number[], to: number[]): number | null {
  if (!from.length || from.length !== to.length) return null;
  const seen = new Map<number, number>();
  from.forEach((pc, i) => seen.set(mod12(to[i] - pc), (seen.get(mod12(to[i] - pc)) ?? 0) + 1));
  const most = [...seen].find(([, n]) => 2 * n > from.length);
  return most ? fold(most[0]) : null;
}

/**
 * A chart moved by an app that doesn't know about phrases (1.1.0) has its new
 * key and its phrases still in the old one: brought along, the shortest way.
 * With no key, its chords say it, when they are the same ones moved together.
 * The same object when there is nothing to do.
 */
export function phrasesInKey(chart: SongChart): SongChart {
  const key = chart.key;
  const phrases = chart.sections.flatMap((s) => s.bars.flatMap((b) => (b.phrase ? [b.phrase] : [])));
  const now = phrases.some((p) => p.at && !(key && p.key)) ? chordsMark(chart) : null;
  const by = (p: Phrase) => (key && p.key ? (p.key === key ? 0 : (fifthsOf(key) - fifthsOf(p.key)) * 7) : movedSince(p.at, now));
  const behind = (p?: Phrase): p is Phrase => !!p && (key && p.key ? p.key !== key : by(p) !== 0);
  if (!phrases.some(behind)) return chart;
  return {
    ...chart,
    sections: chart.sections.map((s) => ({
      ...s,
      bars: s.bars.map((b) => (behind(b.phrase) ? { ...b, phrase: { ...b.phrase, up: fold((b.phrase.up ?? 0) + by(b.phrase)), ...(key ? { key } : {}), ...(b.phrase.at && now ? { at: now } : {}) } } : b)),
    })),
  };
}

/** A chart about to be saved: a phrase says what key it stands in, or beside which chords when the chart has no key. `behind` false: they are known to be in place. */
export function phrasesSigned(original: SongChart, behind = true): SongChart {
  if (!original.sections.some((s) => s.bars.some((b) => b.phrase))) return original;
  const chart = behind ? phrasesInKey(original) : original;
  const { key } = chart;
  const at = key ? null : chordsMark(chart);
  const signed = (p: Phrase): Phrase => {
    const { key: _key, at: _at, ...rest } = p;
    return { ...rest, ...(key ? { key } : at ? { at } : {}) };
  };
  return { ...chart, sections: chart.sections.map((s) => ({ ...s, bars: s.bars.map((b) => (b.phrase ? { ...b, phrase: signed(b.phrase) } : b)) })) };
}

/** A chord chart moved: every chord and the key. */
export function transposeChart(original: SongChart, semitones: number): SongChart {
  const chart = phrasesInKey(original);
  if (!semitones) return chart;
  const flats = prefersFlats(chart.key, semitones);
  const key = chart.key ? transposeKey(chart.key, semitones) : undefined;
  const moved = {
    ...chart,
    ...(key ? { key } : {}),
    sections: chart.sections.map((s) => ({ ...s, bars: s.bars.map((b) => ({ ...b, chords: b.chords.map((c) => transposeChord(c, semitones, flats)), ...(b.phrase ? { phrase: { ...b.phrase, up: fold((b.phrase.up ?? 0) + semitones), ...(b.phrase.key && key ? { key } : {}) } } : {}) })) })),
  };
  // With no key, its chords are what tells a phrase where it stands.
  return key ? moved : phrasesSigned(moved, false);
}

/** −11…+11 folded to the nearest way round (−5…+6), e.g. +10 → −2. */
export const foldSemitones = (n: number) => {
  const m = mod12(n);
  return m > 6 ? m - 12 : m;
};

/** "+2", "−3", "0". */
export const semitoneLabel = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
