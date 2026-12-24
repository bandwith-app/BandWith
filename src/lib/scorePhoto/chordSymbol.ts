/** A chord symbol as printed ("Bb7", "F#m7b5/C", "CΔ7") → its root, kind, degrees and bass. */
import { STEPS, type Step } from './notes';
import { inLetters } from './format';

export interface ChordSymbol {
  root: { step: Step; alter: number };
  bass: { step: Step; alter: number } | null;
  /** MusicXML's name for the kind. */
  kind: string;
  /** What is printed after the root, for display. */
  text: string;
  /** Alterations and added notes: value, change, how it got there. */
  degrees: { value: number; alter: number; type: 'add' | 'alter' | 'subtract' }[];
  /** Semitones above the root. */
  tones: number[];
  /** false: something in the symbol isn't chord writing we know. */
  known: boolean;
}

const NATURAL: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const pitchClass = (p: { step: Step; alter: number }) => (NATURAL[p.step] + p.alter + 24) % 12;

/** The many ways to write "major" and "minor", brought to "maj" and "m"; any dash is a minus, any triangle a major seventh. */
const plainWords = (s: string) =>
  s
    .replace(/[△∆Δ▵]/g, '^')
    .replace(/[–−—‑‐]/g, '-')
    .replace(/MAJ|Maj|maj|MA(?![a-z])|Ma(?![a-z])|ma(?![a-z])|major|Major/g, 'maj')
    .replace(/MIN|Min|min|MI(?![a-z])|Mi(?![a-z])|mi(?![a-z])/g, 'm')
    .replace(/M(?=7|9|11|13|[()/]|$)/g, 'maj')
    .replace(/\((maj7|\^7?)\)/g, '$1')
    .replace(/maj\((7|9|11|13)\)/g, 'maj$1');

// Longest first: "maj7" before "m". [after plainWords, MusicXML kind, tones]
const KINDS: [RegExp, string, number[]][] = [
  [/^[m-]7maj/, 'major-minor', [0, 3, 7, 11]],
  [/^7maj/, 'major-seventh', [0, 4, 7, 11]],
  [/^(?:m|-)(?:maj7?|\^7?)/, 'major-minor', [0, 3, 7, 11]],
  [/^(?:[m-]7\(?b5\)?|ø7?|h7)/, 'half-diminished', [0, 3, 6, 10]],
  [/^(?:dim7|o7|°7)/, 'diminished-seventh', [0, 3, 6, 9]],
  [/^(?:dim|o|°)/, 'diminished', [0, 3, 6]],
  [/^(?:maj|\^)13/, 'major-13th', [0, 4, 7, 11, 14, 21]],
  [/^(?:maj|\^)11/, 'major-11th', [0, 4, 7, 11, 14, 17]],
  [/^(?:maj|\^)9/, 'major-ninth', [0, 4, 7, 11, 14]],
  [/^(?:maj7|\^7?|j7)/, 'major-seventh', [0, 4, 7, 11]],
  [/^(?:aug7|\+7|7\+|7#5|7\(#5\))/, 'augmented-seventh', [0, 4, 8, 10]],
  [/^(?:aug|\+)/, 'augmented', [0, 4, 8]],
  [/^[m-]13/, 'minor-13th', [0, 3, 7, 10, 14, 17, 21]],
  [/^[m-]11/, 'minor-11th', [0, 3, 7, 10, 14, 17]],
  [/^[m-]9/, 'minor-ninth', [0, 3, 7, 10, 14]],
  [/^[m-]7/, 'minor-seventh', [0, 3, 7, 10]],
  [/^[m-]6/, 'minor-sixth', [0, 3, 7, 9]],
  [/^sus2/, 'suspended-second', [0, 2, 7]],
  [/^sus4?/, 'suspended-fourth', [0, 5, 7]],
  [/^maj/, 'major', [0, 4, 7]],
  [/^[m-]/, 'minor', [0, 3, 7]],
  [/^13/, 'dominant-13th', [0, 4, 7, 10, 14, 21]],
  [/^11/, 'dominant-11th', [0, 4, 7, 10, 14, 17]],
  [/^9/, 'dominant-ninth', [0, 4, 7, 10, 14]],
  [/^7/, 'dominant', [0, 4, 7, 10]],
  [/^6/, 'major-sixth', [0, 4, 7, 9]],
  [/^5/, 'power', [0, 7]],
];

const DEGREE_TONE: Record<number, number> = { 2: 2, 4: 5, 5: 7, 6: 9, 7: 10, 9: 14, 11: 17, 13: 21 };

const note = (s: string): { step: Step; alter: number } => ({ step: s[0] as Step, alter: s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0 });

/** null when the text isn't a chord symbol ("N.C." included). */
export function parseChord(symbol: string): ChordSymbol | null {
  const s = symbol.replace(/♭/g, 'b').replace(/♯/g, '#').trim();
  const m = /^([A-G](?:#|b)?)(.*)$/.exec(s);
  if (!m || !STEPS.includes(m[1][0] as Step)) return null;
  let rest = m[2];
  let bass: ChordSymbol['bass'] = null;
  const slash = /\/([A-G](?:#|b)?)$/.exec(rest);
  if (slash) {
    bass = note(slash[1]);
    rest = rest.slice(0, slash.index);
  }
  const text = rest;
  rest = plainWords(rest);
  let kind = 'major';
  let tones = [0, 4, 7];
  for (const [re, name, t] of KINDS) {
    const hit = re.exec(rest);
    if (!hit) continue;
    kind = name;
    tones = [...t];
    rest = rest.slice(hit[0].length);
    break;
  }
  const degrees: ChordSymbol['degrees'] = [];
  const sus = /sus(2|4)?/.exec(rest);
  if (sus) {
    // "7sus4": the third gives way.
    const to = sus[1] === '2' ? 2 : 4;
    degrees.push({ value: 3, alter: 0, type: 'subtract' }, { value: to, alter: 0, type: 'add' });
    tones = tones.filter((t) => t !== 4 && t !== 3).concat(DEGREE_TONE[to]);
    rest = rest.replace(sus[0], '');
  }
  const DEGREE = /(add|no|omit)?\s*(b|#|-|\+)?(13|11|9|7|6|5|4|2|3)/g;
  // "7alt" leaves the altered notes to the player: known, nothing to add.
  // "Do7": D diminished, or C7 in a book that writes Do Re Mi (inLetters knows when the page says so).
  const known = !/^Do7?$/.test(m[1] + text) && !rest.replace(/^alt/, '').replace(DEGREE, '').replace(/[(),/\s]+/g, '');
  for (const d of rest.matchAll(DEGREE)) {
    const value = Number(d[3]);
    const alter = d[2] === 'b' || d[2] === '-' ? -1 : d[2] ? 1 : 0;
    if (d[1] === 'no' || d[1] === 'omit') {
      degrees.push({ value, alter: 0, type: 'subtract' });
      tones = tones.filter((t) => (value === 3 ? t !== 4 && t !== 3 : t !== DEGREE_TONE[value]));
      continue;
    }
    const base = DEGREE_TONE[value];
    if (base === undefined) continue;
    const altersFifth = value === 5 && alter !== 0;
    degrees.push({ value, alter, type: altersFifth ? 'alter' : 'add' });
    if (altersFifth) tones = tones.filter((t) => t !== 7);
    tones.push(base + alter);
  }
  return { root: note(m[1]), bass, kind, text, degrees, tones, known };
}

/** The same chord however it is written: "Cmin7", "C-7" and "Cm7" are one. */
export function chordKey(symbol: string): string {
  const c = parseChord(symbol);
  if (!c) return symbol.replace(/\s+/g, '').toUpperCase();
  const root = pitchClass(c.root);
  const tones = [...new Set(c.tones.map((t) => t % 12))].sort((a, b) => a - b).join('.');
  return `${root}:${tones}${c.bass && pitchClass(c.bass) !== root ? `/${pitchClass(c.bass)}` : ''}${c.known ? '' : `?${plainWords(c.text)}`}`;
}

/** Pitch classes of the chord, the bass note included. */
export function chordTones(c: ChordSymbol): Set<number> {
  const root = pitchClass(c.root);
  const out = new Set(c.tones.map((t) => (root + t) % 12));
  if (c.bass) out.add(pitchClass(c.bass));
  return out;
}

/** "Bb7@2.5" → the symbol and the beat. */
export function splitChord(token: string): { symbol: string; beat: number } {
  const at = token.lastIndexOf('@');
  return { symbol: token.slice(0, at), beat: Number(token.slice(at + 1)) || 1 };
}

export const isNoChord = (symbol: string) => /^N\.?C\.?$/i.test(symbol);

/** A symbol the person typed ("am7", "bb7", "nc") → as it is written on paper, or null when it is no chord. */
export function typedChord(text: string): string | null {
  const typed = text.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[@\s]+/g, '');
  const s = inLetters([typed.slice(0, 1).toUpperCase() + typed.slice(1)])[0];
  if (isNoChord(s)) return 'N.C.';
  const up = s.slice(0, 1).toUpperCase() + s.slice(1).replace(/\/([a-g])(?=[#b]?$)/, (_, b: string) => `/${b.toUpperCase()}`);
  return up.length <= 25 && parseChord(up)?.known ? up : null;
}
