/**
 * Two voices at once: a line stays lit after the line under it, sung by
 * another voice, has started (`line_timing.over`, lineTiming.ts).
 *
 * The rules, the same wherever they are read:
 *   · only two lines next to each other sung by different voices; a line
 *     everyone sings never overlaps, nor two lines that share a voice;
 *   · never more than two lines: the line after the second one turns the
 *     first off (so a voice that comes back never sings two lines at once),
 *     and so does a part with no words (a solo, an outro);
 *   · the time counts from the start of the second line, so it follows a new
 *     sync, and it is in ticks, so it follows a tempo change;
 *   · in the band's own order, only where the two lines are still neighbors.
 *
 * Pure: no React, no clock.
 */
import { rowLoop } from './chordRows';
import { liveLines } from './lineTiming';
import { parseLyrics } from './lyrics';
import type { Meter } from './meter';
import { lineVoices } from './voiceParts';

export interface LineOverlap {
  /** The line that stays lit, and the one that has started (liveLines indexes). */
  line: number;
  with: number;
  /** Bar positions: where the first line starts, where the second one does, where the first goes off. */
  at: number;
  from: number;
  until: number;
}

export interface OverlapPair {
  line: number;
  with: number;
}

/** Beyond this many bars nobody holds a line (the last pair of a song has no third line to stop it). */
export const MAX_OVERLAP_BARS = 8;

/** The lines that can stay lit together, by the first one. */
export function overlapPairs(lyrics: string | null | undefined): OverlapPair[] {
  const sections = parseLyrics(lyrics);
  const lines = liveLines(lyrics).map((l) => {
    const raw = sections[l.section].lines[l.line];
    return { section: l.section, row: !!rowLoop(raw), voices: lineVoices(raw) };
  });
  const out: OverlapPair[] = [];
  lines.forEach((a, i) => {
    if (a.row || !a.voices.size || a.voices.has('all')) return;
    let j = i + 1;
    // A chord row starts with the line sung under it; one with nothing under it (a solo) comes between.
    if (lines[j]?.row && lines[j + 1]?.section === lines[j].section) j++;
    const b = lines[j];
    if (!b || b.row || !b.voices.size || b.voices.has('all')) return;
    if (![...a.voices].some((v) => b.voices.has(v))) out.push({ line: i, with: j });
  });
  return out;
}

/** Every time an overlap is played on the timeline. */
export function timelineOverlaps(
  tl: { bars: { meter: Meter }[]; cues: { at: number; line: number }[]; sections: { start: number }[] },
  over: readonly (readonly [number, number])[] | undefined,
  lyrics: string | null | undefined,
  /** The parts are played in the band's own order. */
  reordered = false,
): LineOverlap[] {
  if (!over?.length) return [];
  const ticks = new Map(over);
  const partner = new Map(overlapPairs(lyrics).map((p) => [p.line, p.with]));
  const barAt = [0];
  for (const b of tl.bars) barAt.push(barAt[barAt.length - 1] + b.meter.num);
  const after = (pos: number, add: number) => {
    let b = Math.min(tl.bars.length - 1, Math.max(0, Math.floor(pos + 1e-9)));
    const tick = barAt[b] + (pos - b) * tl.bars[b].meter.num + add;
    while (b + 1 < tl.bars.length && barAt[b + 1] <= tick + 1e-9) b++;
    return Math.min(tl.bars.length, b + (tick - barAt[b]) / tl.bars[b].meter.num);
  };
  const partAt = (pos: number) => tl.sections.filter((s) => s.start <= pos + 1e-9).length;
  const { cues } = tl;
  /** The parts where no line starts (a line tapped up to half a beat before its part is that part's). */
  const wordless = tl.sections
    .map((s, i) => ({ start: s.start, end: tl.sections[i + 1]?.start ?? tl.bars.length }))
    .filter((s) => {
      const early = 0.5 / Math.max(1, tl.bars[Math.max(0, Math.round(s.start) - 1)]?.meter.beats.length ?? 1);
      return !cues.some((c) => c.at >= s.start - early - 1e-9 && c.at < s.end - 1e-9);
    });
  const sectionOf = liveLines(lyrics).map((l) => l.section);
  return cues.flatMap((cue, p) => {
    const long = ticks.get(cue.line);
    const second = partner.get(cue.line);
    if (long == null || second == null) return [];
    // Straight after it, or after the chord row that starts with the second line.
    let q = p + 1;
    if (cues[q] && cues[q].line !== second && cues[q + 1]?.line === second && cues[q + 1].at === cues[q].at) q++;
    if (cues[q]?.line !== second) return [];
    const from = cues[q].at;
    // The band's own order put a part with no words (a solo) between them.
    if (reordered && partAt(from) - partAt(cue.at) > 1) return [];
    // A line that opens its own part a little early is not followed by a solo: that part is its own.
    const opens = sectionOf[second] !== sectionOf[cue.line] && partAt(from) === partAt(cue.at);
    const solo = wordless.find((s) => s.start > from + 1e-9 && (!opens || s.start >= from + 1 - 1e-9));
    const until = Math.min(after(from, long), cues[q + 1]?.at ?? Infinity, solo?.start ?? Infinity);
    return until > from + 1e-9 ? [{ line: cue.line, with: second, at: cue.at, from, until }] : [];
  });
}

/**
 * Was the first line of `o` really sung? Not when the band jumped to the second line's part
 * (`start`, PlayheadState), nor on the later passes of a held part it isn't in (`loopFrom`, the
 * held part's first bar). A tap on the tempo, Continue or Hold while both are lit change nothing.
 */
export function overlapPlayed(o: Pick<LineOverlap, 'at' | 'from'>, { start, loopFrom }: { start?: number; loopFrom?: number | null }): boolean {
  if (loopFrom != null) return o.at >= loopFrom - 1e-9;
  return !(start && o.at < start - 1e-9 && start > o.from - 1 + 1e-9);
}
