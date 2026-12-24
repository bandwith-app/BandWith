/**
 * The short note texts of a reading ("Bb4:q.", "r:e", "G4:e/3~") as data, and
 * back. Lengths are whole ticks, so sums are exact: a quarter is 3360, which
 * divides by every group a page can print (3, 5, 6, 7) down to a sixty-fourth.
 */
import { NOTE_RE } from './format';

export const QUARTER = 3360;

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export const STEPS: readonly Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface Pitch {
  step: Step;
  /** -2 … 2 */
  alter: number;
  octave: number;
  /** A sharp, flat or natural sign is printed in front of this note. */
  printed: boolean;
  /** Only while a bar is being edited: this note was just changed by hand. */
  touched?: boolean;
}

export type LengthLetter = 'w' | 'h' | 'q' | 'e' | 's' | 't' | 'x';
export const LENGTHS: readonly LengthLetter[] = ['w', 'h', 'q', 'e', 's', 't', 'x'];
const LENGTH_TICKS: Record<LengthLetter, number> = {
  w: QUARTER * 4,
  h: QUARTER * 2,
  q: QUARTER,
  e: QUARTER / 2,
  s: QUARTER / 4,
  t: QUARTER / 8,
  x: QUARTER / 16,
};

/** A group's number → how many plain notes it takes the time of. */
export const GROUP_OF: Record<number, number> = { 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 8: 6, 9: 8 };

export interface NoteItem {
  kind: 'note' | 'rest' | 'bar-rest' | 'grace';
  /** Lowest first; empty for a rest. */
  pitches: Pitch[];
  length: LengthLetter;
  dots: number;
  /** 3 in a triplet, 0 outside any group. */
  group: number;
  tied: boolean;
}

const PITCH = /^([A-G])(##|#|bb|b)?([0-9])(!)?$/;

function readPitch(s: string): Pitch | null {
  const m = PITCH.exec(s);
  if (!m) return null;
  const alter = m[2] === '#' ? 1 : m[2] === '##' ? 2 : m[2] === 'b' ? -1 : m[2] === 'bb' ? -2 : 0;
  return { step: m[1] as Step, alter, octave: Number(m[3]), printed: m[4] === '!' };
}

/** One text → a note, or null when it isn't one. */
export function parseNote(token: string): NoteItem | null {
  if (!NOTE_RE.test(token)) return null;
  if (token === 'R') return { kind: 'bar-rest', pitches: [], length: 'w', dots: 0, group: 0, tied: false };
  if (token.startsWith('g:')) {
    const p = readPitch(token.slice(2));
    return p && { kind: 'grace', pitches: [p], length: 'e', dots: 0, group: 0, tied: false };
  }
  const m = /^(.+):([whqestx])(\.{0,2})(?:\/([2-9]))?(~)?$/.exec(token);
  if (!m) return null;
  const base = { length: m[2] as LengthLetter, dots: m[3].length, group: Number(m[4] ?? 0), tied: m[5] === '~' };
  if (m[1] === 'r') return { kind: 'rest', pitches: [], ...base, tied: false };
  const pitches = m[1].split('+').map(readPitch);
  if (pitches.some((p) => !p)) return null;
  return { kind: 'note', pitches: (pitches as Pitch[]).sort((a, b) => midi(a) - midi(b)), ...base };
}

/** The notes of a voice; texts that aren't notes are left out. */
export const parseVoice = (tokens: readonly string[]): NoteItem[] => tokens.map(parseNote).filter((n): n is NoteItem => !!n);

const sign = (alter: number) => (alter > 0 ? '#'.repeat(alter) : 'b'.repeat(-alter));
export const pitchName = (p: Pitch) => `${p.step}${sign(p.alter)}${p.octave}`;

export function noteText(n: NoteItem): string {
  if (n.kind === 'bar-rest') return 'R';
  const pitches = n.pitches.map((p) => `${pitchName(p)}${p.printed ? '!' : ''}`).join('+');
  if (n.kind === 'grace') return `g:${pitches}`;
  return `${n.kind === 'rest' ? 'r' : pitches}:${n.length}${'.'.repeat(n.dots)}${n.group ? `/${n.group}` : ''}${n.tied ? '~' : ''}`;
}

/** Ticks this note lasts (a grace note takes none; a whole bar of rest fills `bar`). */
export function noteTicks(n: NoteItem, bar: number): number {
  if (n.kind === 'grace') return 0;
  if (n.kind === 'bar-rest') return bar;
  let ticks = LENGTH_TICKS[n.length];
  for (let d = 0, add = ticks / 2; d < n.dots; d++, add /= 2) ticks += add;
  if (n.group) ticks = (ticks * (GROUP_OF[n.group] ?? n.group)) / n.group;
  return Math.round(ticks);
}

export const voiceTicks = (notes: readonly NoteItem[], bar: number) => notes.reduce((sum, n) => sum + noteTicks(n, bar), 0);

/** "3/4" → the ticks of a full bar. */
export function barTicks(time: string): number {
  const [beats, type] = time.split('/').map(Number);
  return Math.round((beats * QUARTER * 4) / type);
}

/** The ticks of one beat as a musician counts it: a dotted quarter in 6/8, a quarter in 3/4. */
export function beatTicks(time: string): number {
  const [beats, type] = time.split('/').map(Number);
  const unit = (QUARTER * 4) / type;
  return type >= 8 && beats >= 6 && beats % 3 === 0 ? unit * 3 : unit;
}

/** The ticks of the meter's lower number: what chord symbols and beats are counted in. */
export const countTicks = (time: string) => (QUARTER * 4) / Number(time.split('/')[1]);

export const midi = (p: Pitch) => (p.octave + 1) * 12 + SEMITONES[p.step] + p.alter;
/** Lines and spaces, counted from C0: one more is one place higher on the staff. */
export const staffPlace = (p: Pick<Pitch, 'step' | 'octave'>) => p.octave * 7 + STEPS.indexOf(p.step);

const SHARPS: readonly Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

/** What the key signature does to a step. */
export function keyAlter(key: number, step: Step): number {
  const at = SHARPS.indexOf(step);
  if (key > 0) return at < key ? 1 : 0;
  if (key < 0) return 6 - at < -key ? -1 : 0;
  return 0;
}

/** For every note of a voice, the pitches tied into it from the note before (`into`: from the bar before). */
export function tiedInto(notes: readonly NoteItem[], into: ReadonlySet<number>): Set<number>[] {
  let open: ReadonlySet<number> = into;
  return notes.map((n) => {
    if (n.kind === 'grace') return new Set();
    const now = new Set(n.pitches.map(midi).filter((m) => open.has(m)));
    open = new Set(n.tied ? n.pitches.map(midi) : []);
    return now;
  });
}

/** What a voice leaves tied to the next bar. */
export function tiedOut(notes: readonly NoteItem[]): Set<number> {
  const last = notes.filter((n) => n.kind !== 'grace').pop();
  return new Set(last?.tied ? last.pitches.map(midi) : []);
}

/** One note tied over a bar line: from which voice (0 or 1), into which. */
export interface Joined {
  from: number;
  to: number;
  pitch: number;
}
/**
 * The ties over a bar line that lead to the same note: each start meets one
 * end, in its own voice when it can, else in the other one.
 */
export function joinedOver(before: readonly (readonly NoteItem[])[], after: readonly (readonly NoteItem[])[]): Joined[] {
  const free = after.map((v) => new Set(v.find((n) => n.kind !== 'grace')?.pitches.map(midi)));
  const open = before.map(tiedOut);
  const out: Joined[] = [];
  for (const own of [true, false]) {
    open.forEach((pitches, from) => {
      for (const pitch of [...pitches]) {
        const to = free.findIndex((f, v) => (v === from) === own && f.has(pitch));
        if (to < 0) continue;
        free[to].delete(pitch);
        pitches.delete(pitch);
        out.push({ from, to, pitch });
      }
    });
  }
  return out;
}

/**
 * The words of a bar, each on its note (by its place in the voice). A note
 * tied from the one before has an empty text of its own; readings that skip
 * it are understood too.
 */
export function syllables(notes: readonly NoteItem[], lyrics: readonly string[], into: ReadonlySet<number>): (string | null)[] {
  const tied = tiedInto(notes, into);
  const sung = notes.map((n, i) => ({ n, i })).filter(({ n }) => n.kind === 'note');
  const holds = (i: number) => tied[i].size > 0;
  const own = sung.every(({ i }, k) => !holds(i) || !lyrics[k]);
  const out: (string | null)[] = notes.map(() => null);
  let k = 0;
  for (const { i } of sung) {
    if (!own && holds(i)) continue;
    out[i] = lyrics[k++] || null;
  }
  return out;
}
