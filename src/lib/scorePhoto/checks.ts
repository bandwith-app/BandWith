/**
 * Which bars of a photographed score may be wrong. Two kinds of evidence:
 * what music can't be (a bar that doesn't add up, a note no trumpet has, an
 * accidental that contradicts the one before it) and two independent readings
 * that don't agree. A bar with any reason is shown to the person next to its
 * photo before the band sees anything.
 */
import type { PageReading } from './format';
import { chordKey, chordTones, parseChord, pitchClass, splitChord } from './chordSymbol';
import {
  barTicks,
  beatTicks,
  GROUP_OF,
  keyAlter,
  midi,
  noteTicks,
  parseVoice,
  QUARTER,
  staffPlace,
  voiceTicks,
  type NoteItem,
} from './notes';
import { outOfRange } from './ranges';
import { hasMark, joinPages, type Bar, type PageSize, type Part, type Score } from './score';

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
  /** The two readings saw another chord symbol. */
  | 'chords'
  /** The two readings saw other signs: a repeat, a key, a meter. */
  | 'signs'
  /** The two readings saw other words. */
  | 'words'
  /** Only one of the readings has this bar. */
  | 'missing'
  /** Neither reading was sure of this bar. One alone says so far too often (measured, Dec 2026). */
  | 'unsure';

export interface Doubt {
  part: number;
  bar: number;
  reasons: DoubtReason[];
  /** What the other reading has here, when it differs and could be the right one. */
  other: Bar | null;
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
export function accidentalsOk(bar: Pick<Bar, 'key'>, voices: readonly (readonly NoteItem[])[], tiedIn: ReadonlySet<number>): boolean {
  // Signs hold for the whole bar, in every voice: in time order.
  const events: { at: number; order: number; n: NoteItem }[] = [];
  voices.forEach((notes, v) => {
    let at = 0;
    notes.forEach((n, k) => {
      events.push({ at, order: v * 1000 + k, n });
      at += noteTicks(n, QUARTER * 4);
    });
  });
  events.sort((a, b) => a.at - b.at || a.order - b.order);
  const inForce = new Map<number, number>();
  for (const { at, n } of events) {
    for (const p of n.pitches) {
      const place = staffPlace(p);
      if (p.printed) {
        inForce.set(place, p.alter);
        continue;
      }
      // Tied over the bar line: it keeps the sign of the bar before, which ends with it.
      if (at === 0 && tiedIn.has(midi(p))) continue;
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

/** Everything one reading gets wrong by the rules of notation, bar by bar. */
export function checkBar(part: Part, i: number): DoubtReason[] {
  const bar = part.bars[i];
  const out: DoubtReason[] = [];
  const voices = [parseVoice(bar.notes), parseVoice(bar.voice2)];
  if (!lengthOk(part, i)) out.push('length');
  if (voices.some((v) => v.some((n) => n.pitches.some((p) => outOfRange(p, part.name, bar.clef))))) out.push('range');
  const before = part.bars[i - 1];
  const tiedIn = new Set(
    before
      ? [before.notes, before.voice2].flatMap((v) => {
          const all = parseVoice(v);
          const last = all[all.length - 1];
          return last?.tied ? last.pitches.map(midi) : [];
        })
      : [],
  );
  if (bar.clef !== 'percussion' && !accidentalsOk(bar, voices, tiedIn)) out.push('accidental');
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
      const now = [...chords].reverse().find((c) => (c.beat - 1) * QUARTER <= at)?.chord;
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

const SIGNS = /^(?:time|key|clef|ending):|^(?:repeat-start|repeat-end|segno|coda|to-coda|fine|dc|ds)/;

/** The notes of a bar whatever voice they were put in, for comparing. */
export const notesKey = (b: Bar) => {
  const bar = barTicks(b.time);
  const voices = [soundOf(b.notes, bar), soundOf(b.voice2, bar)].filter((v) => v.length && !(v.length === 1 && v[0].startsWith('r')));
  return voices.map((v) => v.join(' ')).join(' | ');
};
const chordsKey = (b: Bar) => b.chords.map((c) => chordKey(splitChord(c).symbol)).join(' ');
const signsKey = (b: Bar) => b.marks.filter((m) => SIGNS.test(m)).sort().join(' ');
const wordsKey = (b: Bar) => b.lyrics.join('').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function differences(a: Bar, b: Bar): DoubtReason[] {
  const out: DoubtReason[] = [];
  if (notesKey(a) !== notesKey(b)) out.push('notes');
  if (chordsKey(a) !== chordsKey(b)) out.push('chords');
  if (signsKey(a) !== signsKey(b)) out.push('signs');
  if (wordsKey(a) !== wordsKey(b)) out.push('words');
  return out;
}

/** 0 (nothing in common) … 1 (the same). */
function likeness(a: Bar, b: Bar): number {
  const x = soundOf(a.notes, barTicks(a.time));
  const y = soundOf(b.notes, barTicks(b.time));
  if (!x.length && !y.length) return 1;
  const row = Array.from({ length: y.length + 1 }, () => 0);
  for (const t of x) {
    let diagonal = 0;
    for (let j = 1; j <= y.length; j++) {
      const up = row[j];
      row[j] = t === y[j - 1] ? diagonal + 1 : Math.max(up, row[j - 1]);
      diagonal = up;
    }
  }
  return row[y.length] / Math.max(x.length, y.length);
}

/** Pairs of bars that belong together, in order; -1 where one reading has nothing. */
export function alignBars(a: readonly Bar[], b: readonly Bar[]): [number, number][] {
  const GAP = -0.4;
  const best = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1));
  for (let i = 1; i <= a.length; i++) best[i][0] = i * GAP;
  for (let j = 1; j <= b.length; j++) best[0][j] = j * GAP;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      best[i][j] = Math.max(best[i - 1][j - 1] + likeness(a[i - 1], b[j - 1]), best[i - 1][j] + GAP, best[i][j - 1] + GAP);
    }
  }
  const out: [number, number][] = [];
  let i = a.length;
  let j = b.length;
  while (i || j) {
    if (i && j && best[i][j] === best[i - 1][j - 1] + likeness(a[i - 1], b[j - 1])) out.push([--i, --j]);
    else if (i && best[i][j] === best[i - 1][j] + GAP) out.push([--i, -1]);
    else out.push([-1, --j]);
  }
  return out.reverse();
}

/** Reasons the rules of notation give; "unsure" weighs less than a bar that can't be. */
const faults = (reasons: readonly DoubtReason[]) => reasons.reduce((n, r) => n + (r === 'unsure' ? 0.5 : 1), 0);

/**
 * Two readings of the same page → one, plus the bars to look at. The first
 * reading is kept, unless it breaks a rule and the second doesn't.
 */
export function checkPages(first: readonly PageReading[], second: readonly (PageReading | null)[], sizes: readonly PageSize[] = []): CheckedScore {
  const doubts = new Map<string, Doubt>();
  const add = (part: number, bar: number, reasons: readonly DoubtReason[], other: Bar | null) => {
    if (!reasons.length) return;
    const key = `${part}:${bar}`;
    const d = doubts.get(key) ?? { part, bar, reasons: [], other: null };
    for (const r of reasons) if (!d.reasons.includes(r)) d.reasons.push(r);
    d.other ??= other;
    doubts.set(key, d);
  };

  const score = joinPages(first, sizes);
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
    const twin = other.parts.length === score.parts.length ? other.parts[p] : other.parts.find((q) => q.name && q.name === part.name);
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
        // Both can make the same mistake: when both had trouble with a bar it is looked at, equal or not.
        if (!part.bars[i].sure && !twin.bars[j].sure) add(p, i, ['unsure'], null);
        const diff = differences(part.bars[i], twin.bars[j]);
        if (!diff.length) continue;
        const mine = part.bars[i];
        const theirs = twin.bars[j];
        const swap = faults(checkBar(twin, j)) + oddness(theirs) * 0.1 < faults(checkBar(part, i)) + oddness(mine) * 0.1;
        // The context (meter, key, clef) stays the first reading's: the bars around it were read with it.
        if (swap && (diff.includes('notes') || diff.includes('chords'))) {
          part.bars[i] = { ...theirs, time: mine.time, key: mine.key, clef: mine.clef, marks: mine.marks };
          add(p, i, diff, mine);
        } else {
          add(p, i, diff, { ...theirs, time: mine.time, key: mine.key, clef: mine.clef });
        }
      }
    }
  });
  score.parts.forEach((part, p) => part.bars.forEach((_, i) => single.has(i) && add(p, i, ['missing'], null)));
  // After choosing: the rules, on what is kept.
  score.parts.forEach((part, p) => part.bars.forEach((_, i) => add(p, i, checkBar(part, i).filter((r) => r !== 'unsure'), null)));

  return {
    score,
    doubts: [...doubts.values()].sort((a, b) => a.bar - b.bar || a.part - b.part),
  };
}
