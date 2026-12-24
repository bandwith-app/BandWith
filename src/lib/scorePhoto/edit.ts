/**
 * The person's part of the work: going through the doubtful bars and putting
 * right what was misread. Everything is a plain value and nothing is changed
 * in place, so undo is only the value before.
 */
import type { CheckedScore, Doubt, DoubtReason } from './checks';
import { checkBar } from './checks';
import {
  barTicks,
  keyAlter,
  noteText,
  noteTicks,
  parseNote,
  parseVoice,
  staffPlace,
  STEPS,
  voiceTicks,
  type LengthLetter,
  type NoteItem,
  type Pitch,
} from './notes';
import { emptyBar, type Bar, type Part } from './score';

export type VoiceKey = 'notes' | 'voice2';

/** A note of a bar: which voice, which one in it. */
export interface NoteAt {
  voice: VoiceKey;
  index: number;
}

// ------------------------------------------------------------- one bar --

interface Event {
  at: number;
  voice: VoiceKey;
  index: number;
  n: NoteItem;
}

/** All notes of the bar in the order they sound: a sign holds for what comes after it, in both voices. */
function inTime(voices: Record<VoiceKey, NoteItem[]>, full: number): Event[] {
  const out: Event[] = [];
  for (const voice of ['notes', 'voice2'] as const) {
    let at = 0;
    voices[voice].forEach((n, index) => {
      out.push({ at, voice, index, n });
      at += noteTicks(n, full);
    });
  }
  return out.sort((a, b) => a.at - b.at || (a.voice === b.voice ? a.index - b.index : a.voice === 'notes' ? -1 : 1));
}

type Voices = Record<VoiceKey, NoteItem[]>;
const read = (bar: Bar): Voices => {
  const list = (v: readonly string[]) => v.map(parseNote).filter((n): n is NoteItem => !!n);
  return { notes: list(bar.notes), voice2: list(bar.voice2) };
};

/** Back to texts. A note that no longer follows from the key and the signs before it gets its own sign. */
function write(bar: Bar, voices: Voices): Bar {
  const inForce = new Map<number, number>();
  for (const { at, n } of inTime(voices, barTicks(bar.time))) {
    for (const p of n.pitches) {
      const place = staffPlace(p);
      const now = inForce.get(place) ?? keyAlter(bar.key, p.step);
      // A first note may be tied over from the bar before and keep its sign from there.
      if (p.alter !== now && !p.printed && !(at === 0 && !inForce.has(place) && !p.touched)) p.printed = true;
      if (p.printed) inForce.set(place, p.alter);
      delete p.touched;
    }
  }
  return { ...bar, notes: voices.notes.map(noteText), voice2: voices.voice2.map(noteText), sure: true };
}

/** What a plain note on this line or space would be, right before this moment. */
function signBefore(bar: Bar, voices: Voices, to: NoteAt, place: number): number {
  let sign: number | null = null;
  for (const e of inTime(voices, barTicks(bar.time))) {
    if (e.voice === to.voice && e.index === to.index) break;
    for (const p of e.n.pitches) if (p.printed && staffPlace(p) === place) sign = p.alter;
  }
  return sign ?? keyAlter(bar.key, STEPS[((place % 7) + 7) % 7]);
}

function change(bar: Bar, to: NoteAt, how: (n: NoteItem, voices: Voices) => NoteItem | NoteItem[] | null): Bar {
  const voices = read(bar);
  const n = voices[to.voice][to.index];
  if (!n) return bar;
  const next = how(n, voices);
  if (!next) return bar;
  voices[to.voice].splice(to.index, 1, ...(Array.isArray(next) ? next : [next]));
  return write(bar, voices);
}

const LOWEST_PLACE = 0;
const HIGHEST_PLACE = 9 * 7 + 6;

/** One line or space up (1) or down (-1); every note of a chord moves. The key and the signs before it decide sharps and flats. */
export const movePitch = (bar: Bar, to: NoteAt, by: 1 | -1): Bar =>
  change(bar, to, (n, voices) => {
    if (!n.pitches.length) return null;
    const pitches = n.pitches.map((p): Pitch | null => {
      const place = staffPlace(p) + by;
      if (place < LOWEST_PLACE || place > HIGHEST_PLACE) return null;
      return { step: STEPS[place % 7], octave: Math.floor(place / 7), alter: signBefore(bar, voices, to, place), printed: false, touched: true };
    });
    return pitches.some((p) => !p) ? null : { ...n, pitches: pitches as Pitch[], tied: false };
  });

/** Natural (0), sharp (1) or flat (-1). Later notes on the same line that had no sign of their own go along. */
export const setAccidental = (bar: Bar, to: NoteAt, alter: number): Bar =>
  change(bar, to, (n, voices) => {
    if (!n.pitches.length) return null;
    // In a chord the top note is the one people mean.
    const top = n.pitches[n.pitches.length - 1];
    if (top.alter === alter) return null;
    const place = staffPlace(top);
    const old = top.alter;
    let after = false;
    for (const e of inTime(voices, barTicks(bar.time))) {
      if (e.voice === to.voice && e.index === to.index) {
        after = true;
        continue;
      }
      if (!after) continue;
      const same = e.n.pitches.find((p) => staffPlace(p) === place);
      if (!same) continue;
      if (same.printed || same.alter !== old) break;
      same.alter = alter;
      same.touched = true;
    }
    const changed: Pitch = { ...top, alter, printed: alter !== signBefore(bar, voices, to, place), touched: true };
    return { ...n, pitches: [...n.pitches.slice(0, -1), changed], tied: false };
  });

export const setLength = (bar: Bar, to: NoteAt, length: LengthLetter): Bar =>
  change(bar, to, (n) => (n.kind === 'grace' ? null : { ...n, kind: n.kind === 'bar-rest' ? 'rest' : n.kind, length, dots: 0 }));

export const toggleDot = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n) => (n.kind === 'grace' || n.kind === 'bar-rest' ? null : { ...n, dots: n.dots ? 0 : 1 }));

export const toggleTriplet = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n) => (n.kind === 'grace' || n.kind === 'bar-rest' ? null : { ...n, group: n.group ? 0 : 3 }));

export const toggleTie = (bar: Bar, to: NoteAt): Bar => change(bar, to, (n) => (n.kind === 'note' ? { ...n, tied: !n.tied } : null));

/** The middle line of the staff, where a rest turned into a note starts from. */
const MIDDLE: Record<string, number> = { treble: 34, bass: 22, alto: 28, tenor: 26, treble8vb: 27, percussion: 34 };

/** Note ↔ rest of the same length. */
export const toggleRest = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n, voices) => {
    if (n.kind === 'grace') return null;
    if (n.kind === 'note') return { ...n, kind: 'rest', pitches: [], tied: false };
    return { ...n, kind: 'note', length: n.length, pitches: [nearPitch(bar, voices, to)] };
  });

function nearPitch(bar: Bar, voices: Voices, to: NoteAt): Pitch {
  const near = voices[to.voice].slice(0, to.index).reverse().find((x) => x.pitches.length) ?? voices[to.voice].find((x) => x.pitches.length);
  const place = near ? staffPlace(near.pitches[near.pitches.length - 1]) : (MIDDLE[bar.clef] ?? MIDDLE.treble);
  return { step: STEPS[place % 7], octave: Math.floor(place / 7), alter: signBefore(bar, voices, to, place), printed: false, touched: true };
}

/** The same note once more, right after. */
export const addAfter = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n) => {
    if (n.kind === 'bar-rest') return [{ kind: 'rest', pitches: [], length: 'q', dots: 0, group: 0, tied: false }, { kind: 'rest', pitches: [], length: 'q', dots: 0, group: 0, tied: false }];
    const plain: NoteItem = { ...n, kind: n.kind === 'grace' ? 'note' : n.kind, tied: false, pitches: n.pitches.map((p) => ({ ...p, printed: false })) };
    return [n, plain];
  });

/** Takes the note out. The last one leaves a whole bar of rest. */
export const removeNote = (bar: Bar, to: NoteAt): Bar => {
  const next = change(bar, to, () => []);
  return next !== bar && !next.notes.length ? { ...next, notes: ['R'] } : next;
};

/** A chord symbol on a beat; empty takes it away. */
export function setChord(bar: Bar, index: number, symbol: string): Bar {
  const chords = [...bar.chords];
  const clean = symbol.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[@\s]+/g, '').slice(0, 24);
  const beat = chords[index]?.slice(chords[index].lastIndexOf('@') + 1) ?? '1';
  if (!clean) chords.splice(index, 1);
  else chords[index] = `${clean}@${beat}`;
  return { ...bar, chords };
}

/** Too much (+) or too little (-) in the bar, in ticks; the second voice only when the first is right. */
export function offBy(bar: Bar): number {
  const full = barTicks(bar.time);
  const first = voiceTicks(parseVoice(bar.notes), full) - full;
  return first || !bar.voice2.length ? first : voiceTicks(parseVoice(bar.voice2), full) - full;
}

// ------------------------------------------------------- the whole check --

export interface CheckItem extends Doubt {
  /** The person looked at it and said it is right (now). */
  done: boolean;
  /** The other reading is the one in the score now; `other` holds the first. */
  swapped?: boolean;
}

export interface CheckState {
  score: CheckedScore['score'];
  items: CheckItem[];
  /** What was before each step, newest last. */
  past: { score: CheckedScore['score']; items: CheckItem[] }[];
}

export type CheckAction =
  | { type: 'right'; part: number; bar: number }
  | { type: 'edit'; part: number; bar: number; to: Bar }
  | { type: 'other'; part: number; bar: number }
  | { type: 'add-bar'; after: number }
  | { type: 'remove-bar'; bar: number }
  | { type: 'undo' };

/** Undo goes back this far. */
const PAST = 100;

export const startCheck = ({ score, doubts }: CheckedScore): CheckState => ({
  score,
  items: doubts.map((d) => ({ ...d, done: false })),
  past: [],
});

export const leftToCheck = (s: Pick<CheckState, 'items'>) => s.items.filter((i) => !i.done).length;

const withBar = (parts: readonly Part[], part: number, bar: number, to: Bar): Part[] =>
  parts.map((p, k) => (k === part ? { ...p, bars: p.bars.map((b, i) => (i === bar ? to : b)) } : p));

export function checkReducer(s: CheckState, a: CheckAction): CheckState {
  if (a.type === 'undo') {
    const before = s.past[s.past.length - 1];
    return before ? { ...before, past: s.past.slice(0, -1) } : s;
  }
  const step = (score: CheckState['score'], items: CheckItem[]): CheckState => ({
    score,
    items,
    past: [...s.past, { score: s.score, items: s.items }].slice(-PAST),
  });
  switch (a.type) {
    case 'right': {
      if (!s.items.some((i) => i.part === a.part && i.bar === a.bar && !i.done)) return s;
      return step(s.score, s.items.map((i) => (i.part === a.part && i.bar === a.bar ? { ...i, done: true } : i)));
    }
    case 'edit': {
      const old = s.score.parts[a.part]?.bars[a.bar];
      if (!old || old === a.to) return s;
      return step({ ...s.score, parts: withBar(s.score.parts, a.part, a.bar, a.to) }, s.items);
    }
    case 'other': {
      const item = s.items.find((i) => i.part === a.part && i.bar === a.bar);
      const mine = s.score.parts[a.part]?.bars[a.bar];
      if (!item?.other || !mine) return s;
      // The two change places, so tapping again brings the first one back.
      return step(
        { ...s.score, parts: withBar(s.score.parts, a.part, a.bar, item.other) },
        s.items.map((i) => (i === item ? { ...i, other: mine, swapped: !i.swapped } : i)),
      );
    }
    case 'add-bar': {
      const at = a.after + 1;
      const parts = s.score.parts.map((p) => {
        const like = p.bars[a.after] ?? p.bars[p.bars.length - 1];
        const fresh: Bar = { ...emptyBar(), time: like.time, key: like.key, clef: like.clef };
        return { ...p, bars: [...p.bars.slice(0, at), fresh, ...p.bars.slice(at)] };
      });
      const places = [...s.score.places.slice(0, at), s.score.places[a.after] ?? null, ...s.score.places.slice(at)];
      const moved = s.items.map((i) => (i.bar >= at ? { ...i, bar: i.bar + 1 } : i));
      // The new bar is empty: it has to be filled in and looked at too.
      const added: CheckItem[] = parts.map((_, part) => ({ part, bar: at, reasons: ['missing'] as DoubtReason[], other: null, done: false }));
      return step({ ...s.score, parts, places }, [...moved, ...added].sort((x, y) => x.bar - y.bar || x.part - y.part));
    }
    case 'remove-bar': {
      if (s.score.places.length <= 1) return s;
      const without = <T,>(list: readonly T[]) => list.filter((_, i) => i !== a.bar);
      return step(
        { ...s.score, parts: s.score.parts.map((p) => ({ ...p, bars: without(p.bars) })), places: without(s.score.places) },
        s.items.filter((i) => i.bar !== a.bar).map((i) => (i.bar > a.bar ? { ...i, bar: i.bar - 1 } : i)),
      );
    }
  }
}

/** Rules a bar still breaks after the person's change: said, never forced. */
export const stillOdd = (s: Pick<CheckState, 'score'>, part: number, bar: number): DoubtReason[] =>
  checkBar(s.score.parts[part], bar).filter((r) => r !== 'unsure');
