/**
 * Which bars of a photographed score may be wrong. Two kinds of evidence:
 * what music can't be (a bar that doesn't add up, a note no trumpet has, an
 * accidental that contradicts the one before it) and two independent readings
 * that don't agree. A bar with any reason is shown to the person next to its
 * photo before the band sees anything.
 */
import type { PageReading } from './format';
import { chordKey, chordTones, isNoChord, parseChord, pitchClass, splitChord } from './chordSymbol';
import {
  barTicks,
  beatTicks,
  countTicks,
  GROUP_OF,
  joinedOver,
  keyAlter,
  midi,
  noteTicks,
  parseVoice,
  QUARTER,
  staffPlace,
  syllables,
  tiedInto,
  tiedOut,
  voiceTicks,
  type NoteItem,
} from './notes';
import { outOfRange } from './ranges';
import { sameName } from './partNames';
import { hasMark, isEveryones, isSilent, join, joinPages, type Bar, type Context, type PageSize, type Part, type Score } from './score';

export type DoubtReason =
  /** The bar doesn't add up to its meter. */
  | 'length'
  /** A note this instrument doesn't have. */
  | 'range'
  /** A sharp or flat that doesn't follow from the key and the signs before it. */
  | 'accidental'
  /** A tie to another pitch, or to nothing. */
  | 'tie'
  /** A triplet (or other group) that isn't complete. */
  | 'group'
  /** The two readings heard different notes. */
  | 'notes'
  /** The two readings saw another chord symbol, or saw it on another beat. */
  | 'chords'
  /** A chord symbol that isn't chord writing we know. */
  | 'symbol'
  /** The two readings saw other signs: a repeat, a key, a meter, a clef, a tempo. */
  | 'signs'
  /** The two readings saw other words, or put them under other notes. */
  | 'words'
  /** Only one of the readings has this bar. */
  | 'missing'
  /** The person put this bar in: it is empty until they fill it. */
  | 'added'
  /** It changed with the note before the bar line it is tied to. */
  | 'tied'
  /** On a new page: which instrument this staff is for is a guess. */
  | 'line'
  /** One of the readings was not sure of this bar. Both can make the same mistake, and then this is all there is to go by (measured, Dec 2026). */
  | 'unsure'
  /** Nothing wrong with this bar itself, but much of its page was hard to read. */
  | 'page';

export type ContextField = keyof Context;
export const CONTEXT_FIELDS: readonly ContextField[] = ['time', 'key', 'clef'];

export interface Doubt {
  part: number;
  bar: number;
  reasons: DoubtReason[];
  /** What the other reading has here, when it differs and could be the right one. */
  other: Bar | null;
  /** The meter, key or clef starts another way in the other reading: choosing it counts from this bar on. */
  turns?: ContextField[];
  /** With the reason 'line': the name printed on this staff, if any. */
  line?: string;
  /** The second reading is the one in the score; `other` holds the first. */
  swapped?: boolean;
}

export interface CheckedScore {
  score: Score;
  doubts: Doubt[];
}

// ---------------------------------------------------- one reading by itself --

const DIATONIC_JUMP = 14;

/** Full, or short in a way music allows (a pick-up, the bar before a repeat, the end that completes the pick-up). */
function lengthOk(part: Part, i: number): boolean {
  const bar = part.bars[i];
  const full = barTicks(bar.time);
  const lengthOf = (k: number) => {
    const b = part.bars[k];
    return b ? voiceTicks(parseVoice(b.notes), barTicks(b.time)) : 0;
  };
  const own = lengthOf(i);
  if (bar.voice2.length) {
    const second = voiceTicks(parseVoice(bar.voice2), full);
    if (second !== own) return false;
  }
  if (own === full) return true;
  if (own > full || own === 0) return false;
  // A pick-up: half a bar at most, unless the last bar gives the rest back.
  if (i === 0) return own <= full / 2 || own + lengthOf(part.bars.length - 1) === full;
  if (i === part.bars.length - 1) return own + lengthOf(0) === full;
  // A bar cut in two by a repeat sign.
  const cutAfter = hasMark(bar, 'repeat-end') || hasMark(part.bars[i + 1], 'repeat-start') || hasMark(bar, 'double');
  const cutBefore = hasMark(bar, 'repeat-start') || hasMark(part.bars[i - 1], 'repeat-end') || hasMark(part.bars[i - 1], 'double');
  if (cutAfter && own + lengthOf(i + 1) === full) return true;
  if (cutBefore && own + lengthOf(i - 1) === full) return true;
  // The first ending gives back the pick-up.
  return hasMark(bar, 'repeat-end') && own + lengthOf(0) === full;
}

/**
 * The pitch of every note, worked out again from the key and the signs
 * printed in the bar, against the pitch the reading gave it.
 */
export function accidentalsOk(bar: Pick<Bar, 'key'>, voices: readonly (readonly NoteItem[])[], into: ReadonlySet<number>): boolean {
  // Signs hold for the whole bar, in every voice: in time order.
  const events: { at: number; order: number; n: NoteItem; tied: ReadonlySet<number> }[] = [];
  voices.forEach((notes, v) => {
    let at = 0;
    const tied = tiedInto(notes, into);
    notes.forEach((n, k) => {
      events.push({ at, order: v * 1000 + k, n, tied: tied[k] });
      at += noteTicks(n, QUARTER * 4);
    });
  });
  events.sort((a, b) => a.at - b.at || a.order - b.order);
  const inForce = new Map<number, number>();
  for (const { n, tied } of events) {
    for (const p of n.pitches) {
      const place = staffPlace(p);
      if (p.printed) {
        inForce.set(place, p.alter);
        continue;
      }
      // Tied from the note before, over the bar line too: it keeps that note's sign, which ends with it.
      if (tied.has(midi(p))) continue;
      if (p.alter !== (inForce.get(place) ?? keyAlter(bar.key, p.step))) return false;
    }
  }
  return true;
}

function groupsOk(notes: readonly NoteItem[]): boolean {
  for (let i = 0; i < notes.length; ) {
    const g = notes[i].group;
    if (!g) {
      i++;
      continue;
    }
    // Notes of one group number in a row must fill whole groups: 3 eighths, or a quarter and an eighth.
    let ticks = 0;
    let smallest = Infinity;
    for (; i < notes.length && notes[i].group === g; i++) {
      const t = noteTicks(notes[i], 0);
      if (!t) continue;
      ticks += t;
      smallest = Math.min(smallest, t);
    }
    // The whole group lasts as long as the plain notes it replaces: a multiple of a sixteenth.
    if (!GROUP_OF[g] || smallest === Infinity || ticks % (QUARTER / 4) !== 0) return false;
  }
  return true;
}

function tiesOk(notes: readonly NoteItem[], next: readonly NoteItem[] | null): boolean {
  return notes.every((n, i) => {
    if (!n.tied) return true;
    const rest = notes.slice(i + 1).find((x) => x.kind !== 'grace');
    const to = rest ?? next?.find((x) => x.kind !== 'grace');
    // The last bar of what was photographed may be tied to a page that wasn't.
    if (!to) return next === null;
    return n.pitches.some((p) => to.pitches.some((q) => midi(q) === midi(p)));
  });
}

/** The pitches tied over the bar line into this bar. */
export function intoBar(part: Part, i: number): Set<number> {
  const before = part.bars[i - 1];
  return new Set(before ? [before.notes, before.voice2].flatMap((v) => [...tiedOut(parseVoice(v))]) : []);
}

/** The ties from this bar into the next one, by pitch; both voices on one note are two (+128). */
export function joinedAfter(part: Part, i: number): number[] {
  const [a, b] = [part.bars[i], part.bars[i + 1]];
  return a && b ? joinedOver([parseVoice(a.notes), parseVoice(a.voice2)], [parseVoice(b.notes), parseVoice(b.voice2)]).map((j, k, all) => j.pitch + (all.findIndex((x) => x.pitch === j.pitch) < k ? 128 : 0)) : [];
}

/** Everything one reading gets wrong by the rules of notation, bar by bar. */
export function checkBar(part: Part, i: number): DoubtReason[] {
  const bar = part.bars[i];
  const out: DoubtReason[] = [];
  const voices = [parseVoice(bar.notes), parseVoice(bar.voice2)];
  if (!lengthOk(part, i)) out.push('length');
  if (voices.some((v) => v.some((n) => n.pitches.some((p) => outOfRange(p, part.name, bar.clef))))) out.push('range');
  if (bar.clef !== 'percussion' && !accidentalsOk(bar, voices, intoBar(part, i))) out.push('accidental');
  if (bar.chords.map((c) => splitChord(c).symbol).some((c) => !isNoChord(c) && !parseChord(c)?.known)) out.push('symbol');
  if (!voices.every(groupsOk)) out.push('group');
  const after = part.bars[i + 1];
  if (!voices.every((v, k) => tiesOk(v, after ? parseVoice(k && after.voice2.length ? after.voice2 : after.notes) : null))) out.push('tie');
  if (!bar.sure) out.push('unsure');
  return out;
}

/**
 * Weak signals, never a reason by themselves: a long note on a strong beat
 * that is a half step away from the chord printed over it, a leap of two
 * octaves. Good players write both; they only help to choose between readings.
 */
export function oddness(bar: Bar): number {
  let odd = 0;
  const notes = parseVoice(bar.notes).filter((n) => n.kind !== 'grace');
  const chords = bar.chords.map(splitChord).map((c) => ({ ...c, chord: parseChord(c.symbol) }));
  const beat = beatTicks(bar.time);
  let at = 0;
  let last: number | null = null;
  for (const n of notes) {
    const ticks = noteTicks(n, barTicks(bar.time));
    if (n.pitches.length) {
      const place = staffPlace(n.pitches[0]);
      if (last !== null && Math.abs(place - last) >= DIATONIC_JUMP) odd++;
      last = place;
      const now = [...chords].reverse().find((c) => (c.beat - 1) * countTicks(bar.time) <= at)?.chord;
      if (now && at % beat === 0 && ticks >= beat) {
        const tones = chordTones(now);
        const pc = (p: NoteItem['pitches'][number]) => pitchClass(p);
        if (n.pitches.some((p) => !tones.has(pc(p)) && tones.has((pc(p) + 11) % 12))) odd++;
      }
    }
    at += ticks;
  }
  return odd;
}

// ------------------------------------------------------- the two readings --

const soundOf = (tokens: readonly string[], bar: number) => {
  // How it sounds and how long it lasts: "R" and a whole bar of rests are one,
  // and so are two rests and the longer rest they make.
  const out: string[] = [];
  let rest = 0;
  const flush = () => {
    if (rest) out.push(`r${rest}`);
    rest = 0;
  };
  for (const n of parseVoice(tokens)) {
    const ticks = noteTicks(n, bar);
    if (n.kind === 'rest' || n.kind === 'bar-rest') {
      rest += ticks;
      continue;
    }
    flush();
    const pitches = n.pitches.map((p) => `${p.step}${p.alter}/${p.octave}`).join('+');
    out.push(`${n.kind === 'grace' ? 'g' : ''}${pitches}:${ticks}${n.tied ? '~' : ''}`);
  }
  flush();
  return out;
};

/** The notes of a bar whatever voice they were put in, for comparing. */
export const notesKey = (b: Bar) => {
  const bar = barTicks(b.time);
  const voices = [soundOf(b.notes, bar), soundOf(b.voice2, bar)].filter((v) => v.length && !(v.length === 1 && v[0].startsWith('r')));
  return voices.map((v) => v.join(' ')).join(' | ');
};
const chordsKey = (b: Bar) => b.chords.map(splitChord).map((c) => `${chordKey(c.symbol)}@${c.beat}`).join(' ');
/** The words with their places: "love" one note later is another reading. */
const wordsKey = (part: Part, i: number) => {
  const b = part.bars[i];
  if (!b.lyrics.length) return '';
  const notes = parseVoice(b.notes);
  const on = syllables(notes, b.lyrics, intoBar(part, i)).filter((_, k) => notes[k].kind === 'note');
  return on.map((w) => `${(w ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')}${/\p{L}-\s*$/u.test(w ?? '') ? '-' : ''}`).join('|').replace(/\|+$/, '');
};

/** Meter, key and clef that start at this bar; all of them at the first one. */
const turnsAt = (part: Part, i: number, f: ContextField) => (i === 0 || part.bars[i][f] !== part.bars[i - 1][f] ? String(part.bars[i][f]) : '');
/** A closing bar line says nothing about how it is played. */
const QUIET = /^(?:double|final)$/;
/** The signs of a bar. What holds for everybody is only asked about on the first staff. */
const signsKey = (part: Part, i: number, first: boolean) =>
  part.bars[i].marks.filter((m) => !QUIET.test(m) && (first || !isEveryones(m))).sort().join(' ');

/** This staff's own signs from one bar, everybody's from another. */
export const marksOf = (everyones: Pick<Bar, 'marks'>, own: Pick<Bar, 'marks'>): string[] => [...everyones.marks.filter(isEveryones), ...own.marks.filter((m) => !isEveryones(m))];

export interface Difference {
  reasons: DoubtReason[];
  turns: ContextField[];
}
/** What two readings of the same bar don't agree on. */
export function differences(a: Part, i: number, b: Part, j: number, first = true): Difference {
  const x = a.bars[i];
  const y = b.bars[j];
  const reasons: DoubtReason[] = [];
  if (notesKey(x) !== notesKey(y)) reasons.push('notes');
  if (chordsKey(x) !== chordsKey(y)) reasons.push('chords');
  const turns = CONTEXT_FIELDS.filter((f) => (first || f !== 'time') && turnsAt(a, i, f) !== turnsAt(b, j, f));
  if (turns.length || signsKey(a, i, first) !== signsKey(b, j, first)) reasons.push('signs');
  if (wordsKey(a, i) !== wordsKey(b, j)) reasons.push('words');
  return { reasons, turns };
}

/** Pairs of bars that belong together, in order; -1 where one reading has nothing. */
export function alignBars(a: readonly Bar[], b: readonly Bar[]): [number, number][] {
  const GAP = -0.4;
  // Every sound once, as a number: a long score compares a lot of bars.
  const ids = new Map<string, number>();
  const sounds = (bars: readonly Bar[]) =>
    bars.map((bar) => soundOf(bar.notes, barTicks(bar.time)).map((t) => ids.get(t) ?? (ids.set(t, ids.size), ids.size - 1)));
  const x = sounds(a);
  const y = sounds(b);
  const row = new Uint16Array(Math.max(0, ...y.map((v) => v.length)) + 1);
  /** 0 (nothing in common) … 1 (the same). */
  const likeness = (p: readonly number[], q: readonly number[]): number => {
    if (!p.length && !q.length) return 1;
    row.fill(0);
    for (const t of p) {
      let diagonal = 0;
      for (let j = 1; j <= q.length; j++) {
        const up = row[j];
        row[j] = t === q[j - 1] ? diagonal + 1 : Math.max(up, row[j - 1]);
        diagonal = up;
      }
    }
    return row[q.length] / Math.max(p.length, q.length);
  };
  // Two readings of a page are never many bars apart.
  const width = b.length + 1;
  const reach = Math.abs(a.length - b.length) + 40;
  const best = new Float64Array((a.length + 1) * width).fill(-Infinity);
  const alike = new Float64Array((a.length + 1) * width);
  for (let i = 0; i <= a.length; i++) {
    for (let j = Math.max(0, i - reach); j <= Math.min(b.length, i + reach); j++) {
      const at = i * width + j;
      if (!i || !j) {
        best[at] = (i + j) * GAP;
        continue;
      }
      alike[at] = likeness(x[i - 1], y[j - 1]);
      best[at] = Math.max(best[at - width - 1] + alike[at], best[at - width] + GAP, best[at - 1] + GAP);
    }
  }
  const out: [number, number][] = [];
  let i = a.length;
  let j = b.length;
  while (i || j) {
    const at = i * width + j;
    if (i && j && best[at] === best[at - width - 1] + alike[at]) out.push([--i, --j]);
    else if (i && best[at] === best[at - width] + GAP) out.push([--i, -1]);
    else out.push([-1, --j]);
  }
  return out.reverse();
}

/** More than this share of the bars to look at: a poor photo, or a hard page. */
export const POOR_SHARE = 0.4;
/** On a few bars a share says nothing. */
const HARD_PAGE_BARS = 6;

/** Reasons the rules of notation give; "unsure" weighs less than a bar that can't be. */
const faults = (reasons: readonly DoubtReason[]) => reasons.reduce((n, r) => n + (r === 'unsure' ? 0.5 : 1), 0);

/**
 * Two readings of the same page → one, plus the bars to look at. The first
 * reading is kept, unless it breaks a rule and the second doesn't.
 */
export function checkPages(one: readonly PageReading[], two: readonly (PageReading | null)[], sizes: readonly PageSize[] = []): CheckedScore {
  // A staff only the second reading saw must not get lost: on that page it goes first.
  const staves = (p: PageReading | null | undefined) => (p?.isMusic ? p.parts.length : 0);
  const first = one.map((p, k) => (staves(two[k]) > staves(p) ? two[k]! : p));
  const second = one.map((p, k) => (first[k] === p ? two[k] : p));
  const doubts = new Map<string, Doubt>();
  const add = (part: number, bar: number, reasons: readonly DoubtReason[], other: Bar | null, turns: ContextField[] = []) => {
    if (!reasons.length) return;
    const key = `${part}:${bar}`;
    const d = doubts.get(key) ?? { part, bar, reasons: [], other: null };
    for (const r of reasons) if (!d.reasons.includes(r)) d.reasons.push(r);
    if (other && !d.other) Object.assign(d, { other }, turns.length ? { turns } : {});
    doubts.set(key, d);
  };

  const { score, guessed } = join(first, sizes);
  // A page read only once has nothing to be compared with: all of it needs a
  // look. The first reading stands in, so that the pages after it stay in line.
  const single = new Set<number>();
  let from = 0;
  const twins = first.map((page, k) => {
    const count = page.isMusic && page.parts.length ? Math.max(...page.parts.map((p) => p.bars.length)) : 0;
    const twin = second[k];
    const usable = !!twin && twin.isMusic === page.isMusic;
    if (!usable) for (let b = from; b < from + count; b++) single.add(b);
    from += count;
    return usable ? twin : page;
  });
  const other = joinPages(twins, sizes);

  score.parts.forEach((part, p) => {
    // With another number of staves the readings can't be laid side by side:
    // every bar of a staff the other one doesn't have needs a look.
    const twin = other.parts.length === score.parts.length ? other.parts[p] : other.parts.find((q) => sameName(q.name, part.name) >= 3);
    if (!twin) {
      part.bars.forEach((_, i) => add(p, i, ['missing'], null));
    } else {
      let lost = -1;
      for (const [i, j] of alignBars(part.bars, twin.bars)) {
        if (i < 0) {
          // A bar only the second reading has: said on the bar before the gap.
          add(p, Math.max(0, lost), ['missing'], null);
          continue;
        }
        lost = i;
        if (j < 0) {
          add(p, i, ['missing'], null);
          continue;
        }
        // Both can make the same mistake: when one had trouble with a bar it is looked at, equal or not.
        if (!part.bars[i].sure || !twin.bars[j].sure) add(p, i, ['unsure'], null);
        const { reasons: diff, turns } = differences(part, i, twin, j, p === 0);
        if (!diff.length) continue;
        const mine = part.bars[i];
        const theirs = twin.bars[j];
        // Where only the notes differ, the meter, key and clef stay those of the bars around it.
        // Signs that hold for everybody are the first staff's to choose.
        const other: Bar = { ...theirs, time: mine.time, key: mine.key, clef: mine.clef };
        if (p || !diff.includes('signs')) other.marks = marksOf(mine, theirs);
        for (const f of turns) Object.assign(other, { [f]: theirs[f] });
        const swap = faults(checkBar(twin, j)) + oddness(theirs) * 0.1 < faults(checkBar(part, i)) + oddness(mine) * 0.1;
        // Other signs change other bars too: then the first reading stays until the person chooses.
        if (swap && !diff.includes('signs')) {
          part.bars[i] = other;
          add(p, i, diff, mine);
          doubts.get(`${p}:${i}`)!.swapped = true;
        } else {
          add(p, i, diff, other, turns);
        }
      }
    }
  });
  for (const g of guessed) {
    add(g.part, g.bar, ['line'], null);
    doubts.get(`${g.part}:${g.bar}`)!.line = g.name;
  }
  score.parts.forEach((part, p) => part.bars.forEach((_, i) => single.has(i) && add(p, i, ['missing'], null)));
  // After choosing: the rules, on what is kept.
  score.parts.forEach((part, p) => part.bars.forEach((_, i) => add(p, i, checkBar(part, i).filter((r) => r !== 'unsure'), null)));
  // On a page that gave this much trouble both readings also make the same mistakes, unnoticed: all of it is asked about.
  for (const page of new Set(score.pages)) {
    const bars = score.parts.flatMap((part, p) => {
      const here = score.pages.flatMap((k, i) => (k === page ? [i] : []));
      return here.every((i) => isSilent(part.bars[i])) ? [] : here.map((i) => [p, i] as const);
    });
    const asked = bars.filter(([p, i]) => doubts.has(`${p}:${i}`)).length;
    if (asked < HARD_PAGE_BARS || asked <= bars.length * POOR_SHARE) continue;
    for (const [p, i] of bars) if (!doubts.has(`${p}:${i}`)) add(p, i, ['page'], null);
  }

  return {
    score,
    doubts: [...doubts.values()].sort((a, b) => a.bar - b.bar || a.part - b.part),
  };
}
