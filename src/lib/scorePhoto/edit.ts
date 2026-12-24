/**
 * The person's part of the work: going through the doubtful bars and putting
 * right what was misread. Everything is a plain value and nothing is changed
 * in place, so undo is only the value before.
 */
import type { CheckedScore, ContextField, Doubt, DoubtReason } from './checks';
import { marksOf, checkBar, CONTEXT_FIELDS, intoBar, joinedAfter } from './checks';
import { typedChord } from './chordSymbol';
import {
  barTicks,
  countTicks,
  joinedOver,
  keyAlter,
  midi,
  noteText,
  noteTicks,
  parseNote,
  parseVoice,
  staffPlace,
  STEPS,
  syllables,
  tiedInto,
  voiceTicks,
  type LengthLetter,
  type NoteItem,
  type Pitch,
} from './notes';
import { emptyBar, isEveryones, isSilent, markName, type Bar, type Context, type Part } from './score';

export type VoiceKey = 'notes' | 'voice2';

/** A note of a bar: which voice, which one in it. */
export interface NoteAt {
  voice: VoiceKey;
  index: number;
  /** One pitch of a chord, lowest first. Without it the whole chord moves and the top note takes a sharp or flat. */
  pitch?: number;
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

const VOICES: readonly VoiceKey[] = ['notes', 'voice2'];
const shares = (a: NoteItem, b: NoteItem | undefined) => !!b && a.pitches.some((p) => b.pitches.some((q) => midi(p) === midi(q)));
const NOTHING: ReadonlySet<number> = new Set();
type Voices = Record<VoiceKey, NoteItem[]>;
const read = (bar: Bar): Voices => {
  const list = (v: readonly string[]) => v.map(parseNote).filter((n): n is NoteItem => !!n);
  return { notes: list(bar.notes), voice2: list(bar.voice2) };
};

/** Back to texts. A note that no longer follows from the key and the signs before it gets its own sign. */
function write(bar: Bar, voices: Voices): Bar {
  const inForce = new Map<number, number>();
  const tied = { notes: tiedInto(voices.notes, NOTHING), voice2: tiedInto(voices.voice2, NOTHING) };
  for (const { at, n, voice, index } of inTime(voices, barTicks(bar.time))) {
    for (const p of n.pitches) {
      const place = staffPlace(p);
      const now = inForce.get(place) ?? keyAlter(bar.key, p.step);
      // A first note may be tied over from the bar before and keep its sign from there, and so does what is tied to it.
      const keeps = !p.touched && ((at === 0 && !inForce.has(place)) || tied[voice][index].has(midi(p)));
      if (p.alter !== now && !p.printed && !keeps) p.printed = true;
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
  // The note before may be tied to this one: when they are no longer the same sound, the tie goes.
  const before = voices[to.voice].slice(0, to.index).reverse().find((x) => x.kind !== 'grace');
  const joined = !!before?.tied && shares(before, n);
  const next = how(n, voices);
  if (!next) return bar;
  voices[to.voice].splice(to.index, 1, ...(Array.isArray(next) ? next : [next]));
  if (joined && !shares(before, voices[to.voice].slice(to.index).find((x) => x.kind !== 'grace'))) before.tied = false;
  return write(bar, voices);
}

const LOWEST_PLACE = 0;
const HIGHEST_PLACE = 9 * 7 + 6;

const alike = (a: readonly Pitch[], b: readonly Pitch[]) => a.length === b.length && a.every((p, k) => staffPlace(p) === staffPlace(b[k]) && p.alter === b[k].alter);
const samePitch = (a: Pitch, b: Pitch) => staffPlace(a) === staffPlace(b) && a.alter === b.alter;
/** A note or chord that `was` is tied to, once that has become `to`. → null when they have nothing in common, or it would double a note. */
function carried(n: readonly Pitch[], was: readonly Pitch[], to: readonly Pitch[]): readonly Pitch[] | null {
  if (alike(n, was) || alike(n, to)) return to;
  if (!n.some((p) => was.some((w) => samePitch(p, w)))) return null;
  // Part of the chord is tied: those notes move, or go when they were taken out.
  const next = n.flatMap((p) => {
    const k = was.findIndex((w) => samePitch(p, w));
    if (k < 0) return [p];
    return was.length === to.length ? [to[k]] : to.filter((t) => samePitch(t, p));
  });
  const places = next.map(staffPlace);
  if (!next.length || new Set(places).size !== places.length) return null;
  return [...next].sort((a, b) => midi(a) - midi(b));
}
/**
 * What a tie joins is one sound: the notes tied to a changed one change with
 * it. → true when the tie goes on over the bar line.
 */
function follow(notes: NoteItem[], from: number, was: readonly Pitch[], to: readonly Pitch[]): { any: boolean; on: boolean; was: readonly Pitch[]; to: readonly Pitch[] } {
  let any = false;
  for (let k = from; k < notes.length; k++) {
    const n = notes[k];
    if (n.kind === 'grace') continue;
    const next = n.kind === 'note' ? carried(n.pitches, was, to) : null;
    if (!next) return { any, on: false, was, to };
    // Only what this note holds goes on from here: another note of the chord starts anew later.
    const held = was.map((w, i) => n.pitches.some((p) => samePitch(p, w) || (was.length === to.length && samePitch(p, to[i]))));
    to = was.length === to.length ? to.filter((_, i) => held[i]) : to.filter((t) => n.pitches.some((p) => samePitch(p, t)));
    was = was.filter((_, i) => held[i]);
    // Already the right notes: they stay as printed.
    if (!alike(n.pitches, next)) n.pitches = next.map((p) => ({ ...p, printed: false, touched: false }));
    any = true;
    if (!n.tied) return { any, on: false, was, to };
  }
  return { any, on: any, was, to };
}

/** One line or space up (1) or down (-1); every note of a chord moves. The key and the signs before it decide sharps and flats. */
export const movePitch = (bar: Bar, to: NoteAt, by: 1 | -1): Bar =>
  change(bar, to, (n, voices) => {
    if (!n.pitches.length) return null;
    const pitches = n.pitches.map((p, k): Pitch | null => {
      if (to.pitch !== undefined && to.pitch !== k) return p;
      const place = staffPlace(p) + by;
      if (place < LOWEST_PLACE || place > HIGHEST_PLACE) return null;
      return { step: STEPS[place % 7], octave: Math.floor(place / 7), alter: signBefore(bar, voices, to, place), printed: false, touched: true };
    });
    const places = pitches.map((p) => p && staffPlace(p));
    // Off the staff, or onto the next note of the chord.
    if (places.some((p, k) => p === null || places.indexOf(p) !== k)) return null;
    const sorted = (pitches as Pitch[]).sort((a, b) => midi(a) - midi(b));
    if (n.tied) follow(voices[to.voice], to.index + 1, n.pitches, sorted);
    return { ...n, pitches: sorted };
  });

/** Natural (0), sharp (1) or flat (-1). Later notes on the same line that had no sign of their own go along. */
export const setAccidental = (bar: Bar, to: NoteAt, alter: number): Bar =>
  change(bar, to, (n, voices) => {
    if (!n.pitches.length) return null;
    // In a chord the top note is the one people mean, unless one was picked.
    const which = to.pitch !== undefined && to.pitch < n.pitches.length ? to.pitch : n.pitches.length - 1;
    const top = n.pitches[which];
    if (top.alter === alter) return null;
    const place = staffPlace(top);
    const old = top.alter;
    const was = n.pitches.map((p) => ({ ...p }));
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
    const pitches = n.pitches.map((p, k) => (k === which ? changed : p));
    if (n.tied) follow(voices[to.voice], to.index + 1, was, pitches);
    return { ...n, pitches };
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

/** The same note once more, right after. A tie goes on from the new one. */
export const addAfter = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n) => {
    if (n.kind === 'bar-rest') return [{ kind: 'rest', pitches: [], length: 'q', dots: 0, group: 0, tied: false }, { kind: 'rest', pitches: [], length: 'q', dots: 0, group: 0, tied: false }];
    const plain: NoteItem = { ...n, kind: n.kind === 'grace' ? 'note' : n.kind, pitches: n.pitches.map((p) => ({ ...p, printed: false })) };
    return [{ ...n, tied: false }, plain];
  });

/** One more note on the same stem, a third above the top one. */
export const stackNote = (bar: Bar, to: NoteAt): Bar =>
  change(bar, to, (n, voices) => {
    if (n.kind !== 'note' || n.pitches.length >= 6) return null;
    const place = staffPlace(n.pitches[n.pitches.length - 1]) + 2;
    if (place > HIGHEST_PLACE) return null;
    const added: Pitch = { step: STEPS[place % 7], octave: Math.floor(place / 7), alter: signBefore(bar, voices, to, place), printed: false, touched: true };
    return { ...n, pitches: [...n.pitches, added] };
  });

/** Takes the note out, or only the picked one of a chord. The last one leaves a whole bar of rest. */
export const removeNote = (bar: Bar, to: NoteAt): Bar => {
  const next = change(bar, to, (n) => (to.pitch !== undefined && n.pitches.length > 1 ? { ...n, pitches: n.pitches.filter((_, k) => k !== to.pitch) } : []));
  return next !== bar && !next.notes.length ? { ...next, notes: ['R'] } : next;
};

/** The beats a chord symbol can stand on in this meter: each one and the halfway points. */
export function chordBeats(bar: Pick<Bar, 'time'>): number[] {
  const counts = Math.round(barTicks(bar.time) / countTicks(bar.time));
  const half = Number(bar.time.split('/')[1]) <= 4;
  return Array.from({ length: half ? counts * 2 : counts }, (_, i) => (half ? 1 + i / 2 : 1 + i));
}

/** A chord symbol and its beat; an empty text takes it away. null when the text is no chord. */
export function setChord(bar: Bar, index: number, symbol: string, beat?: number): Bar | null {
  const chords = [...bar.chords];
  const was = chords[index];
  if (!symbol.trim()) {
    if (!was) return bar;
    chords.splice(index, 1);
    return { ...bar, chords };
  }
  const written = was && symbol === was.slice(0, was.lastIndexOf('@')) ? symbol : typedChord(symbol);
  if (!written) return null;
  // A new one goes to the next free strong beat.
  const taken = new Set(chords.filter((_, i) => i !== index).map((c) => Number(c.slice(c.lastIndexOf('@') + 1))));
  const free = [1, Math.floor(chordBeats(bar).length / (Number(bar.time.split('/')[1]) <= 4 ? 4 : 2)) + 1, ...chordBeats(bar)].find((b) => !taken.has(b)) ?? 1;
  const on = beat ?? (was ? Number(was.slice(was.lastIndexOf('@') + 1)) : free);
  chords[index] = `${written}@${on}`;
  const at = (c: string) => Number(c.slice(c.lastIndexOf('@') + 1));
  return { ...bar, chords: chords.sort((a, b) => at(a) - at(b)) };
}

/** Puts one sign on the bar, in place of the one with the same name; null takes it away. */
export function setSign(bar: Bar, name: string, mark: string | null): Bar {
  const marks = bar.marks.filter((m) => markName(m) !== name);
  if (mark) marks.push(mark);
  return marks.length === bar.marks.length && marks.every((m, i) => m === bar.marks[i]) ? bar : { ...bar, marks };
}

/** The words of a bar, one field for each note of the upper voice. */
export function wordsOf(part: Part, bar: number): { index: number; word: string }[] {
  const b = part.bars[bar];
  const notes = parseVoice(b.notes);
  const on = syllables(notes, b.lyrics, intoBar(part, bar));
  return notes.flatMap((n, index) => (n.kind === 'note' ? [{ index, word: on[index] ?? '' }] : []));
}
export function setWords(bar: Bar, words: readonly string[]): Bar {
  // eslint-disable-next-line no-control-regex
  const lyrics = words.map((w) => w.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 40));
  return { ...bar, lyrics: lyrics.some(Boolean) ? lyrics : [] };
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
  /** The ties into the next bar before a change cut some off (joinedAfter): the question ends when they all are there again, or are said to be right. */
  owed?: number[];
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
  /** Another meter, key or clef from this bar on. */
  | { type: 'context'; part: number; bar: number; to: Partial<Context> }
  /** From this bar's page on, this staff is another part; -1: one that wasn't there before. */
  | { type: 'line'; part: number; bar: number; to: number }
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

/** Where a meter, key or clef that starts at `bar` ends: at the next change, or with the score. */
function reach(bars: readonly Bar[], bar: number, f: ContextField): number {
  let end = bar + 1;
  while (end < bars.length && bars[end][f] === bars[end - 1][f]) end++;
  return end;
}

/** The staff places a clef moves the same note head by, against the treble clef. */
const clefShift = (from: string, to: string) => (MIDDLE[to] ?? MIDDLE.treble) - (MIDDLE[from] ?? MIDDLE.treble);

/** Notes that are tied on: what they were (midi) → what they are now. */
type Held = ReadonlyMap<number, Pitch>;
function heldOver(old: Bar | undefined, now: Bar | undefined): Held {
  const out = new Map<number, Pitch>();
  if (!old || !now) return out;
  const last = (v: NoteItem[]) => v.filter((n) => n.kind !== 'grace').pop();
  const [was, is] = [read(old), read(now)];
  for (const voice of ['notes', 'voice2'] as const) {
    const a = last(was[voice]);
    if (a?.tied) a.pitches.forEach((p, k) => out.set(midi(p), last(is[voice])?.pitches[k] ?? p));
  }
  return out;
}

/**
 * The same marks on paper under another key or clef: a note head keeps its
 * line and a sign printed in front of it, the rest follows the new key. What
 * is tied stays the sound it is tied from (`into`: from the bar before).
 */
function rewrite(bar: Bar, to: Pick<Context, 'key' | 'clef'>, into: Held): Bar {
  const shift = clefShift(bar.clef, to.clef);
  const under = { ...bar, ...to };
  if (!shift && bar.key === to.key) return under;
  const voices = read(bar);
  const open: Record<VoiceKey, Held> = { notes: into, voice2: into };
  const inForce = new Map<number, number>();
  for (const { n, voice } of inTime(voices, barTicks(bar.time))) {
    const going = new Map<number, Pitch>();
    for (const p of n.pitches) {
      if (n.tied) going.set(midi(p), p);
      const from = n.kind === 'grace' ? undefined : open[voice].get(midi(p));
      const old = staffPlace(p);
      const place = Math.min(HIGHEST_PLACE, Math.max(LOWEST_PLACE, old + shift));
      const follows = !p.printed && !from && !inForce.has(old) && p.alter === keyAlter(bar.key, p.step);
      if (p.printed) inForce.set(old, p.alter);
      p.step = STEPS[place % 7];
      p.octave = Math.floor(place / 7);
      if (follows) p.alter = keyAlter(to.key, p.step);
      else if (from && !p.printed && staffPlace(from) === place) p.alter = from.alter;
    }
    if (n.kind !== 'grace') open[voice] = going;
  }
  return { ...under, notes: voices.notes.map(noteText), voice2: voices.voice2.map(noteText) };
}

type Items = CheckItem[];
interface Now {
  score: CheckState['score'];
  items: Items;
}

/**
 * After a change that reaches further than one bar, the rules once more: bars
 * that now break one are asked about (again), bars asked about only for a rule
 * they keep now are not.
 */
function recheck(was: CheckState['score'], { score, items }: Now, from: number, seen: { part: number; bar: number }, own = false): Now {
  let next = items;
  const rules = (part: Part, i: number): DoubtReason[] => checkBar(part, i).filter((r) => r !== 'unsure');
  score.parts.forEach((part, p) => {
    const before = was.parts[p];
    for (let i = Math.max(0, from); i < part.bars.length; i++) {
      // A bar can also break by what its neighbours have now: a tie, the rest of a pick-up.
      if (!before || [i - 1, i, i + 1].every((k) => part.bars[k] === before.bars[k])) continue;
      const here = p === seen.part && i === seen.bar;
      if (here && !own) continue;
      next = askWithTies(next, p, i, { part: before, bar: i }, part, rules, here);
    }
  });
  return { score, items: [...next].sort((a, b) => a.bar - b.bar || a.part - b.part) };
}

/**
 * A bar's question, ties into the next bar included. A chord can lose the tie
 * of one note and still be tied: that is asked about too, until it is mended.
 */
function askWithTies(items: CheckItem[], part: number, bar: number, was: { part: Part; bar: number }, is: Part, rules: (part: Part, i: number) => DoubtReason[], here = false): CheckItem[] {
  const [before, after] = [joinedAfter(was.part, was.bar), joinedAfter(is, bar)];
  const [old, now] = [was.part.bars[was.bar], is.bars[bar]];
  // With other notes in the bar itself (they went along with a tie) only the number says something:
  // enough to ask, never to end a question.
  const same = VOICES.every((v) => old[v].join(' ') === now[v].join(' '));
  const all = (list: readonly number[]) => (same ? list.every((p) => after.includes(p)) : list.length <= after.length);
  const cut = !all(before);
  const owed = items.find((x) => x.part === part && x.bar === bar)?.owed;
  const mended = same && !!owed && all(owed);
  const but = (list: DoubtReason[]) => list.filter((r) => r !== 'tie');
  let then = rules(was.part, was.bar);
  let next = rules(is, bar);
  if (cut) [then, next] = [but(then), [...but(next), 'tie']];
  else if (mended) then = [...but(then), 'tie'];
  // Asked already, and still not mended: that question stays as it is, answered or not.
  else if (owed) [then, next] = [but(then), but(next)];
  const out = askAbout(items, part, bar, then, next, here && !cut);
  if (!cut && !mended) return out;
  const owes = cut ? [...new Set([...(owed ?? []), ...before])] : undefined;
  return out.map((x) => (x.part === part && x.bar === bar ? { ...x, owed: owes } : x));
}

/** One bar's question after a change: rules it broke `then`, rules it breaks `now`. `here`: the person is looking at it. */
function askAbout(items: CheckItem[], part: number, bar: number, then: DoubtReason[], now: DoubtReason[], here = false): CheckItem[] {
  const item = items.find((x) => x.part === part && x.bar === bar);
  const fresh = now.filter((r) => !then.includes(r));
  const kept = (item?.reasons ?? []).filter((r) => !(then.includes(r) && !now.includes(r)));
  if (item && !here && !item.done && !kept.length && !fresh.length) return items.filter((x) => x !== item);
  if (item) {
    const reasons = [...kept, ...fresh.filter((r) => !kept.includes(r))];
    const changed: CheckItem = { ...item, reasons: reasons.length ? reasons : item.reasons, done: item.done && !(fresh.length && !here) };
    return items.map((x) => (x === item ? changed : x));
  }
  return fresh.length && !here ? [...items, { part, bar, reasons: fresh, other: null, done: false }] : items;
}

/** Bars with a new neighbour, and where each was before. What a bar owes its neighbours is asked again. */
interface Seam {
  part: number;
  bar: number;
  was: { part: Part; bar: number };
}
function askSeams(score: CheckState['score'], items: CheckItem[], seams: Seam[]): CheckItem[] {
  const owes = (part: Part, i: number): DoubtReason[] => checkBar(part, i).filter((r) => r === 'tie' || r === 'accidental' || r === 'length');
  let next = items;
  for (const { part, bar, was } of seams) {
    const here = score.parts[part];
    if (!here?.bars[bar] || !was.part.bars[was.bar]) continue;
    next = askWithTies(next, part, bar, was, here, owes);
  }
  return [...next].sort((x, y) => x.bar - y.bar || x.part - y.part);
}

/**
 * Gives this bar, and the ones after it up to the next change, another meter
 * (everybody), key or clef (this part). `redo`: the notes are read again under
 * it, as the same marks on paper; otherwise they stay as the readings had them.
 */
function turn(score: CheckState['score'], part: number, bar: number, to: Partial<Context>, redo: boolean): CheckState['score'] {
  let parts = score.parts;
  for (const f of CONTEXT_FIELDS) {
    const value = to[f];
    if (value === undefined) continue;
    parts = parts.map((p, k) => {
      if (f !== 'time' && k !== part) return p;
      if (p.bars[bar][f] === value) return p;
      const end = reach(p.bars, bar, f);
      const bars: Bar[] = [];
      p.bars.forEach((b, i) => {
        if (i < bar || i >= end) bars.push(b);
        else if (f === 'time' || !redo) bars.push({ ...b, [f]: value });
        else bars.push(rewrite(b, f === 'key' ? { key: value as number, clef: b.clef } : { key: b.key, clef: value as string }, heldOver(p.bars[i - 1], bars[i - 1])));
      });
      return { ...p, bars };
    });
  }
  return parts === score.parts ? score : { ...score, parts };
}

/** The voices a changed note goes on in, with the pitches still held: before and now. */
type Going = Partial<Record<VoiceKey, { was: readonly Pitch[]; to: readonly Pitch[] }>>;

/**
 * A last note tied over the bar line that changed: what it is tied to changes
 * too, for as many bars as it lasts. → `unsure`: bars where a held note could
 * not follow, though the tie still joins something.
 */
function overTheLine(parts: Part[], part: number, bar: number, old: Bar, now: Bar): { parts: Part[]; unsure: number[] } {
  let out = parts;
  const unsure: number[] = [];
  for (const voice of VOICES) {
    const sounding = (b: Bar) => read(b)[voice].filter((n) => n.kind !== 'grace');
    const before = sounding(old);
    const after = sounding(now);
    // The last note was taken out: the one before it now ends the bar, which changes nothing in the next.
    if (after.length < before.length) continue;
    const was = before[before.length - 1];
    const is = after[after.length - 1];
    if (!was?.tied || !is?.tied || !is.pitches.length || is.pitches.length > was.pitches.length || alike(was.pitches, is.pitches)) continue;
    // A chord can go on in both voices of the next bar, and a voice in the other one.
    let going: Going = { [voice]: { was: was.pitches, to: is.pitches } };
    let last = old;
    for (let i = bar + 1; i < out[part].bars.length && Object.keys(going).length; i++) {
      const b = parts[part].bars[i];
      const voices = read(out[part].bars[i]);
      const [left, right] = [read(last), read(b)];
      const joins = joinedOver([left.notes, left.voice2], [right.notes, right.voice2]).filter((j) => going[VOICES[j.from]]);
      const into = VOICES.filter((_, v) => joins.some((j) => j.to === v));
      const firsts = into.map((v) => voices[v].find((n) => n.kind !== 'grace'));
      const stays = firsts.some((n) => shares(is, n));
      // From which voice each one is held.
      const from = into.map((v) => joins.find((j) => VOICES[j.to] === v)!.from);
      const next: Going = {};
      let moved = false;
      into.forEach((v, k) => {
        const { any, on, ...goes } = follow(voices[v], 0, going[VOICES[from[k]]]!.was, going[VOICES[from[k]]]!.to);
        if (any) moved = true;
        else if (stays && shares(was, firsts[k])) unsure.push(i);
        if (on) next[v] = goes;
      });
      const to = { ...write(b, voices), sure: b.sure };
      // Already the right note: that bar stays as it is, and nobody is asked.
      if (moved && VOICES.some((v) => to[v].join(' ') !== out[part].bars[i][v].join(' '))) out = withBar(out, part, i, to);
      last = b;
      going = next;
    }
  }
  return { parts: out, unsure };
}

/** Repeats, endings and jumps are everybody's: what one staff says holds for all. */
function shareSigns(parts: readonly Part[], part: number, bar: number): Part[] {
  const said = parts[part].bars[bar].marks.filter(isEveryones);
  return parts.map((p, k) => {
    if (k === part) return p;
    const own = p.bars[bar].marks.filter((m) => !isEveryones(m));
    const marks = [...said, ...own];
    if (marks.join(' ') === p.bars[bar].marks.join(' ')) return p;
    return { ...p, bars: p.bars.map((b, i) => (i === bar ? { ...b, marks } : b)) };
  });
}

/** This part starts on this page: nothing sounds before. */
export const isNewLine = (score: CheckState['score'], part: number, bar: number): boolean =>
  score.parts[part].bars.slice(0, score.pages.indexOf(score.pages[bar])).every(isSilent);

/** The bars of this staff from the page of `bar` on that go to another part: that page, and later ones only where the other part is silent and this one is new. */
function linesToMove(score: CheckState['score'], part: number, bar: number, to: number): boolean[] {
  const from = score.pages.indexOf(score.pages[bar]);
  const p = score.parts[part].bars;
  const q = score.parts[to].bars;
  const isNew = isNewLine(score, part, bar);
  const free = new Map<number, boolean>();
  score.pages.forEach((page, i) => free.set(page, (free.get(page) ?? true) && isSilent(q[i])));
  return score.pages.map((page, i) => i >= from && (page === score.pages[bar] || (isNew && !!free.get(page))));
}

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
      return step(s.score, s.items.map((i) => (i.part === a.part && i.bar === a.bar ? { ...i, done: true, owed: undefined } : i)));
    }
    case 'edit': {
      const old = s.score.parts[a.part]?.bars[a.bar];
      if (!old || old === a.to) return s;
      const shared = shareSigns(withBar(s.score.parts, a.part, a.bar, a.to), a.part, a.bar);
      const { parts, unsure } = overTheLine(shared, a.part, a.bar, old, a.to);
      // A note tied to this bar may not fit any more: then the next bar is asked about.
      const items = [...s.items];
      // Bars that changed along with a tie are looked at, also when they were done: the tie may have been misread.
      parts[a.part].bars.forEach((b, i) => {
        if (b === shared[a.part].bars[i] && !unsure.includes(i)) return;
        const k = items.findIndex((x) => x.part === a.part && x.bar === i);
        if (k < 0) items.push({ part: a.part, bar: i, reasons: ['tied'], other: null, done: false });
        else items[k] = { ...items[k], done: false, reasons: items[k].reasons.includes('tied') ? items[k].reasons : [...items[k].reasons, 'tied'] };
      });
      const next = recheck(s.score, { score: { ...s.score, parts }, items }, a.bar - 1, a);
      return step(next.score, next.items);
    }
    case 'context': {
      const score = turn(s.score, a.part, a.bar, a.to, true);
      if (score === s.score) return s;
      const next = recheck(s.score, { score, items: s.items }, a.bar - 1, a, true);
      return step(next.score, next.items);
    }
    case 'line': {
      const { part } = a;
      const mine = s.score.parts[part];
      if (part === a.to || !mine) return s;
      let all = s.score.parts;
      let to = a.to;
      if (to === -1) {
        // The staves of the pages before had none for it: it rested there.
        if (isNewLine(s.score, part, a.bar)) return s;
        const name = s.items.find((i) => i.part === part && i.bar === a.bar)?.line ?? '';
        to = all.length;
        all = [...all, { name, bars: mine.bars.map((b) => ({ ...emptyBar(), marks: b.marks.filter(isEveryones), time: b.time, key: b.key, clef: b.clef })) }];
      }
      if (!all[to]) return s;
      const moves = linesToMove({ ...s.score, parts: all }, part, a.bar, to);
      const swapped = (one: Part, two: Part): Part => ({ ...one, bars: one.bars.map((b, i) => (moves[i] ? two.bars[i] : b)) });
      let parts = all.map((p, k) => (k === part ? swapped(p, all[to]) : k === to ? swapped(p, mine) : p));
      // On both sides of the page turn where the staff changes part.
      const other = to;
      let seams: Seam[] = [part, other].flatMap((k) =>
        moves.flatMap((m, i) => {
          if ((moves[i - 1] ?? m) === m && (moves[i + 1] ?? m) === m) return [];
          return [{ part: k, bar: i, was: { part: all[m ? (k === part ? other : part) : k], bar: i } }];
        }),
      );
      let items = s.items.map((i) => (!moves[i.bar] ? i : i.part === part ? { ...i, part: to } : i.part === to ? { ...i, part } : i));
      // A part that was only there because of this staff is gone with it.
      if (parts[part].bars.every((b) => isSilent(b) && !b.chords.length)) {
        parts = parts.filter((_, k) => k !== part);
        items = items.filter((i) => i.part !== part).map((i) => (i.part > part ? { ...i, part: i.part - 1 } : i));
        seams = seams.filter((i) => i.part !== part).map((i) => (i.part > part ? { ...i, part: i.part - 1 } : i));
      }
      const score = { ...s.score, parts };
      return step(score, askSeams(score, items, seams));
    }
    case 'other': {
      const item = s.items.find((i) => i.part === a.part && i.bar === a.bar);
      const mine = s.score.parts[a.part]?.bars[a.bar];
      if (!item?.other || !mine) return s;
      // The two change places, so tapping again brings the first one back.
      const turns = item.turns ?? [];
      const pick = (from: Bar): Partial<Context> => Object.fromEntries(turns.map((f) => [f, from[f]]));
      const now: Bar = { ...item.other, time: mine.time, key: mine.key, clef: mine.clef };
      // Everybody's signs are asked about on the first staff only: another staff doesn't change them.
      if (a.part || !item.reasons.includes('signs')) now.marks = marksOf(mine, item.other);
      let parts = shareSigns(withBar(s.score.parts, a.part, a.bar, now), a.part, a.bar);
      let items = s.items.map((i) => (i === item ? { ...i, other: mine, swapped: !i.swapped } : i));
      if (!turns.length) {
        const next = recheck(s.score, { score: { ...s.score, parts }, items }, a.bar - 1, a);
        return step(next.score, next.items);
      }
      const context = pick(item.other);
      const score = turn({ ...s.score, parts }, a.part, a.bar, context, false);
      parts = score.parts;
      // The reading that has the right key or clef has the notes that go with it:
      // bars not checked yet, where it read other ones, follow it (and are still asked about).
      if (context.key !== undefined || context.clef !== undefined) {
        const end = Math.max(...turns.filter((f) => f !== 'time').map((f) => reach(s.score.parts[a.part].bars, a.bar, f)));
        items = items.map((i) => {
          if (i.part !== a.part || i.bar <= a.bar || i.bar >= end || i.done || !i.other || !i.reasons.includes('notes') || !!i.swapped === !item.swapped) return i;
          const b = parts[i.part].bars[i.bar];
          parts = withBar(parts, i.part, i.bar, { ...i.other, time: b.time, key: b.key, clef: b.clef });
          return { ...i, other: s.score.parts[i.part].bars[i.bar], swapped: !i.swapped };
        });
      }
      const next = recheck(s.score, { score: { ...score, parts }, items }, a.bar - 1, a, true);
      return step(next.score, next.items);
    }
    case 'add-bar': {
      const at = a.after + 1;
      const parts = s.score.parts.map((p) => {
        const like = p.bars[Math.max(0, a.after)] ?? p.bars[p.bars.length - 1];
        const fresh: Bar = { ...emptyBar(), time: like.time, key: like.key, clef: like.clef };
        return { ...p, bars: [...p.bars.slice(0, at), fresh, ...p.bars.slice(at)] };
      });
      const places = [...s.score.places.slice(0, at), s.score.places[Math.max(0, a.after)] ?? null, ...s.score.places.slice(at)];
      const pages = [...s.score.pages.slice(0, at), s.score.pages[Math.max(0, a.after)] ?? 0, ...s.score.pages.slice(at)];
      const moved = s.items.map((i) => (i.bar >= at ? { ...i, bar: i.bar + 1 } : i));
      // The new bar is empty: it has to be filled in and looked at too.
      const added: CheckItem[] = parts.map((_, part) => ({ part, bar: at, reasons: ['added'] as DoubtReason[], other: null, done: false }));
      const score = { ...s.score, parts, places, pages };
      const seams = s.score.parts.flatMap((p, part): Seam[] => [
        { part, bar: at - 1, was: { part: p, bar: at - 1 } },
        { part, bar: at + 1, was: { part: p, bar: at } },
      ]);
      return step(score, askSeams(score, [...moved, ...added], seams));
    }
    case 'remove-bar': {
      if (s.score.places.length <= 1) return s;
      const without = <T,>(list: readonly T[]) => list.filter((_, i) => i !== a.bar);
      const score = { ...s.score, parts: s.score.parts.map((p) => ({ ...p, bars: without(p.bars) })), places: without(s.score.places), pages: without(s.score.pages) };
      const moved = s.items.filter((i) => i.bar !== a.bar).map((i) => (i.bar > a.bar ? { ...i, bar: i.bar - 1 } : i));
      const seams = s.score.parts.flatMap((p, part): Seam[] => [
        { part, bar: a.bar - 1, was: { part: p, bar: a.bar - 1 } },
        { part, bar: a.bar, was: { part: p, bar: a.bar + 1 } },
      ]);
      return step(score, askSeams(score, moved, seams));
    }
  }
}

/** Rules a bar still breaks after the person's change: said, never forced. */
export const stillOdd = (s: Pick<CheckState, 'score'>, part: number, bar: number): DoubtReason[] =>
  checkBar(s.score.parts[part], bar).filter((r) => r !== 'unsure');
