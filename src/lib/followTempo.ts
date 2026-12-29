/**
 * Follow the tempo, on screen (plan §4.1–4.2): from where the playhead is
 * (playhead.ts) to what lights up — the chart cell, the section, the lyric
 * line — and the one line of status above the song ("Next: Bridge in 4
 * bars"). Also the other way round: the leader taps a bar, a line or a
 * section and gets the timeline bar to re-align to.
 *
 * The keys match the drawn song: a chart cell is "section:bar" of
 * chart.sections (ChordChart's data-cell), a lyric line is "section:line"
 * of parseLyrics (LyricsText's data-line), a lyric section its index.
 *
 * Pure: no React, no clock.
 */
import { liveLines, type LiveLine } from './lineTiming';
import { parseLyrics } from './lyrics';
import { sectionOf, type PlayheadPosition, type PlayheadState, type Timeline } from './playhead';
import { START_LEAD_MS } from './stageClick';

export interface FollowContext {
  timeline: Timeline;
  /** liveLines() of the lyrics on screen (timeline.lines' order). */
  lines: LiveLine[];
  /** Per timeline section: the lyric section played there (null: none, e.g. a solo). */
  lyricOf: (number | null)[];
  /** Per timeline section: the lyric lines that start in it. */
  ownLines: number[][];
  /** Per timeline section with no lines of its own: an earlier time through the same section that has them. */
  mirror: (number | null)[];
}

/** "Chorus x2" → 2 (as the timeline plays it). */
const timesOf = (name: string | null) => {
  const m = (name || '').match(/(?:\bx\s?(\d)|\b(\d)\s?x)\b/i);
  const n = m ? Number(m[1] || m[2]) : 1;
  return n >= 2 && n <= 8 ? n : 1;
};

/** A section's name as read on stage: "Chorus x2" → "Chorus". */
export const cleanLabel = (label: string | null) => (label ? label.replace(/\s*(?:\bx\s?\d|\b\d\s?x)\s*$/i, '').trim() || label : null);

export function followContext(timeline: Timeline, lyrics: string | null | undefined): FollowContext {
  const lines = liveLines(lyrics);
  const { sections } = timeline;
  const ownLines = sections.map((s) =>
    timeline.lines.flatMap((start, i) => (start >= s.start - 1e-9 && start < s.start + s.length - 1e-9 ? [i] : [])),
  );
  const mirror = sections.map((s, k) => {
    if (ownLines[k].length || !s.label) return null;
    for (let j = k - 1; j >= 0; j--) if (sections[j].label === s.label && ownLines[j].length) return j;
    return null;
  });
  let lyricOf: (number | null)[];
  if (timeline.source === 'lyrics' && sections.length && sections.every((s) => s.lyric !== undefined)) {
    // The timeline says which lyric section each one sings (also in an arrangement's order).
    lyricOf = sections.map((s) => s.lyric ?? null);
  } else if (timeline.source === 'lyrics') {
    // In order, each lyric section as many times as its "x2" says (buildTimeline's plan).
    const names = parseLyrics(lyrics).map((s) => s.name);
    let li = 0;
    let rep = 0;
    lyricOf = sections.map(() => {
      const here = li < names.length ? li : null;
      if (++rep >= timesOf(names[li] ?? null)) {
        li += 1;
        rep = 0;
      }
      return here;
    });
  } else {
    lyricOf = sections.map((_, k) => {
      const own = ownLines[k][0] ?? (mirror[k] != null ? ownLines[mirror[k]!][0] : undefined);
      return own != null ? lines[own]?.section ?? null : null;
    });
  }
  return { timeline, lines, lyricOf, ownLines, mirror };
}

export type FollowStatus =
  | { kind: 'starting' }
  | { kind: 'waiting' }
  /** `held`: the section goes on repeating after Resume. */
  | { kind: 'paused'; held?: boolean; label: string | null }
  | { kind: 'end' }
  | { kind: 'holding'; label: string | null }
  | { kind: 'last'; label: string | null }
  | { kind: 'next'; label: string | null; bars: number };

export interface FollowFrame {
  /** Chart cell being played ("section:bar"), null on a lyrics-only song. */
  cell: string | null;
  /** chart.sections index of the section being played. */
  chartSection: number | null;
  /** parseLyrics index of the lyric section being played. */
  lyricSection: number | null;
  /** Lyric line being sung ("section:line"), null between lines' sections (a solo). */
  line: string | null;
  /** The line still being sung beside it, by another voice (lineOverlap.ts). Absent: none. */
  held?: string;
  /** The one line above the song. */
  status: FollowStatus;
  /** The section being played (its name), and for the floor wedge's countdown. */
  label: string | null;
  bar: number;
}

const lastStarted = (ids: number[], starts: number[], pos: number) => {
  let out = -1;
  for (const i of ids) if (starts[i] <= pos + 1e-9) out = i;
  return out;
};

/** The current line, reading a repeat's lines from its first time through. */
function lineIndex(ctx: FollowContext, pos: PlayheadPosition): number {
  const { timeline } = ctx;
  if (timeline.timedLines) return pos.line;
  // Read a touch ahead (playheadAt's lineAt), so the next line, even a next section's first, lights early.
  const at = pos.lineAt ?? pos.bar + pos.phase;
  const k = sectionOf(timeline, Math.floor(at));
  if (ctx.ownLines[k]?.length) {
    const i = lastStarted(ctx.ownLines[k], timeline.lines, at);
    return i >= 0 ? i : pos.line;
  }
  const j = ctx.mirror[k];
  if (j == null) return -1;
  const here = timeline.sections[k];
  const there = timeline.sections[j];
  const mapped = there.start + ((at - here.start) * there.length) / Math.max(1, here.length);
  const i = lastStarted(ctx.ownLines[j], timeline.lines, mapped);
  return i >= 0 ? i : ctx.ownLines[j][0];
}

export function followFrame(ctx: FollowContext, pos: PlayheadPosition, state: Pick<PlayheadState, 'hold' | 'paused'>): FollowFrame {
  const { timeline } = ctx;
  const bar = timeline.bars[pos.bar];
  const sec = timeline.sections[pos.section];
  const label = cleanLabel(sec?.label ?? null);
  const li = lineIndex(ctx, pos);
  const keyOf = (i: number) => (i >= 0 && ctx.lines[i] ? `${ctx.lines[i].section}:${ctx.lines[i].line}` : null);
  const line = keyOf(li);
  const held = pos.held != null ? keyOf(pos.held) : null;
  const chart = timeline.source === 'chart';
  let status: FollowStatus;
  if (state.paused) status = { kind: 'paused', ...(state.hold ? { held: true } : {}), label };
  else if (pos.before) status = { kind: 'starting' };
  else if (pos.waiting) status = { kind: 'waiting' };
  else if (pos.done) status = { kind: 'end' };
  else if (state.hold) status = { kind: 'holding', label };
  else if (pos.next == null) status = { kind: 'last', label };
  else status = { kind: 'next', label: cleanLabel(timeline.sections[pos.next].label), bars: pos.barsToNext ?? 0 };
  return {
    cell: chart && bar ? `${bar.section}:${bar.bar}` : null,
    chartSection: chart && bar ? bar.section : null,
    lyricSection: ctx.lyricOf[pos.section] ?? null,
    line,
    ...(held ? { held } : {}),
    status,
    label,
    bar: pos.bar,
  };
}

/** The candidate nearest to `near` (a tie: the later one). */
const nearest = (candidates: number[], near: number): number | null => {
  let best: number | null = null;
  for (const c of candidates) if (best === null || Math.abs(c - near) < Math.abs(best - near) || (Math.abs(c - near) === Math.abs(best - near) && c > best)) best = c;
  return best;
};

/**
 * A tapped chart cell → the timeline bar it is played at: the time through nearest the current bar,
 * or the one asked for (`time`, a chart written out in full draws each).
 */
export function barForCell(ctx: FollowContext, section: number, bar: number, near: number, time?: number): number | null {
  const at = ctx.timeline.bars.flatMap((b, i) => (b.section === section && b.bar === bar && !b.part ? [i] : []));
  return at[(time ?? 0) - 1] ?? nearest(at, near);
}

const names = new WeakMap<Timeline, string[]>();
/** The name of each bar played, as a chart written out in full draws it: "section:bar", "section:bar:2" the second time. */
function playedNames(timeline: Timeline): string[] {
  const was = names.get(timeline);
  if (was) return was;
  const count = new Map<string, number>();
  const out = timeline.bars.map((b) => {
    const k = `${b.section}:${b.bar}`;
    const n = (count.get(k) ?? 0) + (b.part ? 0 : 1);
    count.set(k, n);
    return n > 1 ? `${k}:${n}` : k;
  });
  names.set(timeline, out);
  return out;
}
/** The bar played at `at`, by its name; with `cell`, that written bar at the time it is played now (-1: or last) or next (1). */
export function playedCell(timeline: Timeline, at: number, cell?: string, way: 1 | -1 = 1): string | null {
  const all = playedNames(timeline);
  if (!cell) return all[at] ?? null;
  // The chord of the coming bar can already be the one to play.
  if (way < 0 && all[at] !== cell && !all[at]?.startsWith(`${cell}:`)) at++;
  if (way < 0 && all[at] !== cell && !all[at]?.startsWith(`${cell}:`)) at--;
  for (let i = at; i >= 0 && i < all.length; i += way) if (all[i] === cell || all[i].startsWith(`${cell}:`)) return all[i];
  return cell;
}

/** A tapped lyric line ("section:line") → the bar it starts in (also on a repeat that reads it). */
export function barForLine(ctx: FollowContext, key: string, near: number): number | null {
  const at = posForLine(ctx, key, near);
  return at == null ? null : Math.min(ctx.timeline.bars.length - 1, Math.floor(at + 1e-9));
}

/** The same, as a bar position (bar + fraction: a line can start mid-bar), the time through nearest `near`. */
export function posForLine(ctx: FollowContext, key: string, near: number): number | null {
  const [s, l] = key.split(':').map(Number);
  const i = ctx.lines.findIndex((x) => x.section === s && x.line === l);
  if (i < 0) return null;
  const { timeline } = ctx;
  const start = timeline.lines[i];
  // A line the arrangement leaves out (S3): sung nowhere.
  if (!(start >= 0)) return null;
  const home = timeline.sections.findIndex((_, k) => ctx.ownLines[k].includes(i));
  const at = [start];
  if (home >= 0) {
    const h = timeline.sections[home];
    timeline.sections.forEach((sec, k) => {
      if (ctx.mirror[k] === home) at.push(sec.start + ((start - h.start) * sec.length) / Math.max(1, h.length));
    });
  }
  // Nearest by the bar it starts in (as before), then that occurrence's exact start.
  const bars = at.map((x) => Math.min(timeline.bars.length - 1, Math.floor(x + 1e-9)));
  const best = nearest(bars, near);
  if (best == null) return null;
  const k = bars.lastIndexOf(best);
  return at[k];
}

/** A tapped section heading → its first bar (a chart section, or a lyric section). */
export function barForSection(ctx: FollowContext, which: { chart: number } | { lyric: number }, near: number): number | null {
  const { sections } = ctx.timeline;
  const at = sections.flatMap((s, k) => (('chart' in which ? ctx.timeline.source === 'chart' && s.section === which.chart : ctx.lyricOf[k] === which.lyric) ? [s.start] : []));
  return nearest(at, near);
}

/**
 * When the leader's Start begins bar 1: on the next downbeat of their own
 * running click (the band already plays to it), else after the network lead
 * and one bar to get ready.
 */
export function leaderStartAt(opts: { now: number; click: { on: boolean; bpm: number; beats: number; startAt: number } | null; barMs: number }): number {
  const earliest = opts.now + START_LEAD_MS;
  const c = opts.click;
  if (c?.on && c.bpm > 0 && c.beats > 0) {
    const bar = (c.beats * 60_000) / c.bpm;
    const k = Math.max(0, Math.ceil((earliest - c.startAt) / bar));
    return c.startAt + k * bar;
  }
  return earliest + opts.barMs;
}
