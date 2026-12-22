/**
 * Chord-level sync (live v2, plan docs/plans/live-v2-and-feedback.md §L3).
 *
 * Follow the tempo lit the whole bar, line or section (O3). Here every chord
 * gets a beat position, so the screen can light the chord to play now, on
 * its beat, and the next one a little early:
 * - chart chords (`TimelineBar.chords`): the bar split by its tokens; "/"
 *   is the same chord one slot on (iReal), several chords with no slashes
 *   share the bar's counted beats (2 in 4/4 = beats 1 and 3; 3 in 4/4 =
 *   1, 3, 4), more chords than beats split the ticks evenly;
 * - inline lyric chords (`[Am]words`): placed by where they sit in the
 *   line's words, inside the line's time span (exact span after "Sync
 *   lines"), snapped to the nearest counted beat.
 *
 * Positions are ticks (the meter's `den` notes) from the first beat of bar 1,
 * so a change of meter adds up bar by bar. Keys match the drawn song:
 * chart "section:bar:token" (ChordChart's data-cell + data-chord), or the
 * cell "section:bar" when it is drawn as a repeat sign; lyrics
 * "section:line:chord" (LyricsViewer's data-line + data-chord).
 *
 * Pure: no React, no clock.
 */
import type { FollowContext } from './followTempo';
import { chordLabel, type SongChart } from './ireal';
import { chordRow, parseLyrics, splitChords, type ChordRowPart } from './lyrics';
import { borrowedRows, rowLoop, type RowLoop } from './chordRows';
import type { Meter } from './meter';
import type { PlayheadPosition } from './playhead';
import { parseSectionName } from './songFormat';
import { transposeChord } from './transpose';
import { stripVoiceMarkers } from './voiceParts';

/** How early the next chord lights, per device: off, half a beat, one beat. */
export const ANTICIPATION_BEATS = { off: 0, half: 0.5, one: 1 } as const;
export type Anticipation = keyof typeof ANTICIPATION_BEATS;

export interface BarSlot {
  chord: string;
  /** Token index in the bar's chords (ChordChart's data-chord). */
  i: number;
  /** Start and length in ticks inside the bar. */
  tick: number;
  len: number;
}

export interface ChordEvent {
  chord: string;
  /** Ticks from bar 1 beat 1. */
  tick: number;
  /** Until when it is the chord to play (the next chord, the end of its bar or line). */
  end: number;
  /** Where it is drawn (see the header); null: nowhere to light. */
  key: string | null;
  /**
   * Lyric chords: its box in the Structure view of a song with no chart
   * ("section:box", SongViews' data-structure-section + data-chord): the
   * section's chords in order, a chord repeated right after itself one box.
   */
  box?: string;
}

export interface ChordSync {
  /** Chart chords in playing order (empty with no chart). */
  chart: ChordEvent[];
  /** Inline lyric chords in playing order (empty with no inline chords). */
  lyric: ChordEvent[];
  /** Start of every timeline bar in ticks (one more: the end). */
  ticksAt: number[];
  /** Counted beat length in ticks, per bar. */
  beatTicks: number[];
}

const SAME = '/';
const REPEATS = new Set(['%', '%%']);

/** How many of `units` each of `n` slots gets: evenly, the first slots one more when it doesn't divide. */
const share = (units: number, n: number) => {
  const base = Math.floor(units / n);
  const extra = units % n;
  return Array.from({ length: n }, (_, k) => base + (k < extra ? 1 : 0));
};

/** A bar's chord tokens → the chord changes in it, in ticks. */
export function barSlots(tokens: string[], meter: Meter): BarSlot[] {
  const n = tokens.length;
  if (!n) return [];
  // Slot starts in ticks: on counted beats when they go round, else even ticks.
  let starts: number[];
  if (n <= meter.beats.length) {
    const beats = share(meter.beats.length, n);
    let b = 0;
    starts = beats.map((k) => {
      const at = meter.starts[b];
      b += k;
      return at;
    });
  } else {
    starts = tokens.map((_, k) => (meter.num * k) / n);
  }
  const ends = starts.slice(1).concat(meter.num);
  const out: BarSlot[] = [];
  tokens.forEach((tok, i) => {
    if (tok === SAME || REPEATS.has(tok)) {
      // The chord before goes on (a leading "/" carries the last bar's chord).
      if (tok === SAME && out.length) out[out.length - 1].len = ends[i] - out[out.length - 1].tick;
      return;
    }
    out.push({ chord: tok, i, tick: starts[i], len: ends[i] - starts[i] });
  });
  return out;
}

export interface LineChord {
  chord: string;
  /** Index among the line's chords (data-chord). */
  k: number;
  /** Where it sits in the line's words, 0…1. */
  frac: number;
}

/** A lyric line's inline chords and where they sit in its words (voice markers aren't words). */
export function lineChords(raw: string): LineChord[] {
  const row = chordRow(stripVoiceMarkers(raw));
  if (row) return rowChords(row);
  const segs = splitChords(stripVoiceMarkers(raw));
  if (!segs) return [];
  const total = segs.reduce((n, s) => n + s.text.length, 0);
  const count = segs.filter((s) => s.chord).length;
  const out: LineChord[] = [];
  let off = 0;
  for (const s of segs) {
    // `frac` holds the offset in characters until the division below.
    if (s.chord) out.push({ chord: s.chord, k: out.length, frac: off });
    off += s.text.length;
  }
  // Only chords (or nothing but spaces): evenly over the line.
  if (!lyricText(segs)) return out.map((c) => ({ ...c, frac: c.k / count }));
  return out.map((c) => ({ ...c, frac: c.frac / total }));
}
const lyricText = (segs: { text: string }[]) => segs.some((s) => s.text.trim());

/**
 * A line of chords only (lyrics.chordRow): bar by bar when its bars are
 * marked ("|" or the wider gap), each bar the same share of the line and its
 * chords splitting it; no bars marked: evenly over the line.
 */
function rowChords(row: ChordRowPart[]): LineChord[] {
  const bars: string[][] = [[]];
  for (const p of row) {
    if (p.kind === 'chord') bars[bars.length - 1].push(p.chord);
    else if ((p.kind === 'bar' || p.kind === 'gap') && bars[bars.length - 1].length) bars.push([]);
  }
  const full = bars.filter((b) => b.length);
  const out: LineChord[] = [];
  full.forEach((bar, b) => bar.forEach((chord, j) => out.push({ chord, k: out.length, frac: (b + j / bar.length) / full.length })));
  return out;
}

/** Bar position (index + fraction) → ticks. */
const toTick = (ticksAt: number[], pos: number) => {
  const n = ticksAt.length - 1;
  if (pos >= n) return ticksAt[n];
  const b = Math.max(0, Math.floor(pos + 1e-9));
  return ticksAt[b] + (pos - b) * (ticksAt[b + 1] - ticksAt[b]);
};

/** The nearest counted beat (or the next bar's downbeat). */
function snapToBeat(sync: Pick<ChordSync, 'ticksAt'>, meters: Meter[], tick: number): number {
  const { ticksAt } = sync;
  let b = 0;
  while (b + 1 < ticksAt.length - 1 && ticksAt[b + 1] <= tick + 1e-9) b++;
  const local = tick - ticksAt[b];
  const m = meters[b];
  let best = 0;
  for (const s of [...m.starts, m.num]) if (Math.abs(s - local) < Math.abs(best - local) - 1e-9) best = s;
  return ticksAt[b] + best;
}

/** A lyric section's name on a chart section: written the same, or both a verse, a chorus… */
const namesSection = (name: string | null | undefined, label: string | null | undefined) => {
  if (!name || !label) return { same: false, kind: false };
  const kind = parseSectionName(name).kind;
  return { same: name.trim().toLowerCase() === label.trim().toLowerCase(), kind: !!kind && kind === parseSectionName(label, { letters: true }).kind };
};

/**
 * Where the last synced line of section `k` ends: with its section, unless it is a pickup, words
 * of the next section sung from the bar before (Mirage medley, 12-22). A pickup runs until the
 * next synced line, never past the section it leads to. It starts in the last bar, and its lyric
 * section is named as the next section, not as this one. With names that don't tell, it is the
 * first line of its lyric section, and the line after it is sung in the next section.
 */
function syncedLineEnd(ctx: FollowContext, k: number, last: { line: number; start: number }, sections: { name: string | null; lines: string[] }[]): number {
  const { timeline } = ctx;
  const sec = timeline.sections[k];
  const secEnd = sec.start + sec.length;
  const after = timeline.sections[k + 1];
  if (!after || last.start < secEnd - 1 - 1e-9) return secEnd;
  // In an arrangement, only into the section that follows it in the song.
  if (timeline.arranged && after.section !== sec.section + 1) return secEnd;
  const line = ctx.lines[last.line];
  if (!line) return secEnd;
  const { name, lines } = sections[line.section] ?? { name: null, lines: [] };
  // A row of chords is played as written.
  if (chordRow(stripVoiceMarkers(lines[line.line] ?? ''))) return secEnd;
  const here = namesSection(name, sec.label);
  const there = namesSection(name, after.label);
  const afterEnd = after.start + after.length;
  const next = timeline.cues.reduce((at, q) => (q.at >= secEnd - 1e-9 ? Math.min(at, q.at) : at), afterEnd);
  const named = there.same !== here.same ? there.same : there.kind !== here.kind ? there.kind : null;
  if (named != null) return named ? next : secEnd;
  const first = ctx.lines[last.line - 1]?.section !== line.section;
  const goesOn = ctx.lines[last.line + 1]?.section === line.section && next < afterEnd - 1e-9;
  return first && goesOn ? next : secEnd;
}

/** The lines played in each timeline section, with their start (bar position): as followFrame lights them. */
function lineOccurrences(ctx: FollowContext, sections: { name: string | null; lines: string[] }[], plays: (k: number) => boolean): (Occurrence[] & { secEnd: number })[] {
  const { timeline } = ctx;
  return timeline.sections.map((sec, k) => {
    const secEnd = sec.start + sec.length;
    let here: { line: number; start: number }[] = [];
    if (timeline.timedLines) {
      here = timeline.cues.filter((q) => q.at >= sec.start - 1e-9 && q.at < secEnd - 1e-9).map((q) => ({ line: q.line, start: q.at }));
    } else if (ctx.ownLines[k]?.length) {
      here = ctx.ownLines[k].map((i) => ({ line: i, start: timeline.lines[i] }));
    } else if (ctx.mirror[k] != null) {
      const j = ctx.mirror[k]!;
      const there = timeline.sections[j];
      here = ctx.ownLines[j].map((i) => ({ line: i, start: sec.start + ((timeline.lines[i] - there.start) * sec.length) / Math.max(1, there.length) }));
    }
    // Stable: a row stays before the sung line that starts with it.
    here.sort((a, b) => a.start - b.start);
    const last = here[here.length - 1];
    const lastEnd = timeline.timedLines && last && !plays(k + 1) ? syncedLineEnd(ctx, k, last, sections) : secEnd;
    const out = here.map((h, n) => ({ ...h, end: n + 1 < here.length ? here[n + 1].start : lastEnd, secEnd }));
    return Object.assign(out, { secEnd });
  });
}

interface Occurrence {
  line: number;
  start: number;
  end: number;
  /** The end of the section it starts in (a pickup ends after it). */
  secEnd: number;
}

const isRow = (raw: string | undefined) => !!raw && !!rowLoop(raw);

/** One chord's name however it is spelled: iReal "D-7" = "Dm7", "C^7" = "Cmaj7", "Bh7" = "Bm7b5", "E-^7" = "Emmaj7", "Bb" = "B♭". */
const chordName = (c: string) => chordLabel(c.trim()).replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[()]/g, '');

/** The same, by its sound: A# = Bb (a transposed song can write its words and its chart differently). */
const chordSound = (c: string) => transposeChord(chordName(c), 12, true);

/**
 * A row's loop, bar by bar from `from` to `to` (bar positions): each bar's
 * chords on its counted beats (barSlots), the loop again from its first bar,
 * nothing inside `skip` (tick ranges of lines with chords of their own).
 */
function loopEvents(
  sync: ChordSync,
  meters: Meter[],
  loop: RowLoop,
  from: number,
  to: number,
  skip: (readonly [number, number])[],
  where: (k: number) => { key: string | null; box?: string },
) {
  const { ticksAt } = sync;
  const end = toTick(ticksAt, to);
  const firstK: number[] = [];
  loop.bars.reduce((k, bar) => (firstK.push(k), k + bar.length), 0);
  const events: ChordEvent[] = [];
  for (let j = 0; from + j < to - 1e-9; j++) {
    const b = Math.min(meters.length - 1, Math.floor(from + j + 1e-9));
    const meter = meters[b];
    const lb = j % loop.bars.length;
    const barStart = toTick(ticksAt, from + j);
    for (const slot of barSlots(loop.bars[lb], meter)) {
      const tick = snapToBeat(sync, meters, barStart + slot.tick);
      if (tick >= end - 1e-9) break;
      if (skip.some(([a, z]) => tick >= a - 1e-9 && tick < z - 1e-9)) continue;
      events.push({ chord: slot.chord, tick, end, ...where(firstK[lb] + slot.i) });
    }
  }
  for (let k = 0; k + 1 < events.length; k++) events[k].end = events[k + 1].tick;
  // Each until the next one, a line with chords of its own, or the group's end.
  for (const e of events) for (const [a] of skip) if (a > e.tick + 1e-9 && a < e.end) e.end = a;
  sync.lyric.push(...events.filter((e) => e.end > e.tick + 1e-9));
}

export function buildChordSync(ctx: FollowContext, chart: SongChart | null | undefined, lyrics: string | null | undefined): ChordSync {
  const { timeline } = ctx;
  const meters = timeline.bars.map((b) => b.meter);
  const ticksAt = [0];
  for (const m of meters) ticksAt.push(ticksAt[ticksAt.length - 1] + m.num);
  const beatTicks = meters.map((m) => m.num / Math.max(1, m.beats.length));
  const sync: ChordSync = { chart: [], lyric: [], ticksAt, beatTicks };

  // Chart chords.
  if (timeline.source === 'chart') {
    timeline.bars.forEach((bar, i) => {
      const drawn = chart?.sections?.[bar.section]?.bars?.[bar.bar]?.chords ?? [];
      const played = bar.chords ?? [];
      // Drawn as written (not a repeat sign, not the second bar of one): each token is addressable.
      const asDrawn = !bar.part && drawn.length === played.length && drawn.every((c, k) => c === played[k]);
      for (const s of barSlots(played, bar.meter)) {
        const tick = ticksAt[i] + s.tick;
        sync.chart.push({ chord: s.chord, tick, end: tick + s.len, key: asDrawn ? `${bar.section}:${bar.bar}:${s.i}` : `${bar.section}:${bar.bar}` });
      }
    });
    // A chord rings on through bars with none of their own ("/" or empty): until the next change.
    for (let k = 0; k + 1 < sync.chart.length; k++) sync.chart[k].end = Math.max(sync.chart[k].end, sync.chart[k + 1].tick);
  }

  // Inline lyric chords.
  const sections = parseLyrics(lyrics);
  // Their boxes in the Structure view (songFormat's sectionProgressions).
  const boxOf = new Map<string, number>();
  sections.forEach((sec, si) => {
    let box = -1;
    let last: string | null = null;
    sec.lines.forEach((raw, li) =>
      lineChords(raw).forEach((c) => {
        if (c.chord !== last) box += 1;
        last = c.chord;
        boxOf.set(`${si}:${li}:${c.k}`, box);
      }),
    );
  });
  // Lines with no timing of their own match chords as they are written, as before.
  const nameOf = timeline.timedLines ? chordSound : chordName;
  const lineEvents = (occ: Occurrence, raw: string, l: { section: number; line: number }) => {
    const chords = lineChords(raw);
    if (!chords.length) return;
    const start = toTick(ticksAt, occ.start);
    const end = toTick(ticksAt, occ.end);
    // A chart song (owner 12-16): the words are not sung at a constant speed, so a chord written
    // on its word lands on the chart's own change. Each inline chord takes the next change with
    // the same name inside the line; with none, its place in the words, as before. A chord
    // written again right after itself ("E E") is the same change, held: it takes no change of
    // its own, or it would jump to a later one and push out the chords after it.
    const changes: { name: string; tick: number }[] = [];
    let ringing: string | null = null;
    if (timeline.source === 'chart') {
      for (const e of sync.chart) {
        if (e.tick < start - 1e-9) {
          ringing = e.end > start + 1e-9 ? nameOf(e.chord) : null;
          continue;
        }
        if (e.tick >= end - 1e-9) break;
        const name = nameOf(e.chord);
        if (changes[changes.length - 1]?.name !== name) changes.push({ name, tick: e.tick });
      }
    }
    let from = 0;
    let last: string | null = null;
    // A synced line that opens on the chord already ringing (G, then B, then G again): its first
    // chord is that one, at the line's start. It takes no change, or it would jump to the G that
    // comes back and push out the chords between. The chart writing it again is no change either.
    const opensRinging = timeline.timedLines && chords[0].frac === 0 && !chordRow(stripVoiceMarkers(raw)) && nameOf(chords[0].chord) === ringing;
    if (opensRinging) {
      last = ringing;
      if (changes[0]?.name === ringing) from = 1;
    }
    // These lines' chords go off where the chart leaves them (below).
    const exact = opensRinging || occ.end > occ.secEnd + 1e-9;
    /** There, a chord written twice while the chart leaves it and comes back (C G C): the second one is the return, unless the chord written after it comes first. */
    const comesBack = (k: number, name: string) => {
      const j = changes.findIndex((x, i) => i >= from && x.name === name);
      const then = chords.slice(k + 1).map((c) => nameOf(c.chord)).find((n) => n !== name);
      return j >= 0 && !changes.slice(from, j).some((x) => x.name === then);
    };
    const marked = chords.map((c, k) => {
      let tick = snapToBeat(sync, meters, start + c.frac * (end - start));
      const name = nameOf(c.chord);
      const held = name === last && !(exact && k > 0 && comesBack(k, name));
      last = name;
      const j = held ? -1 : changes.findIndex((x, i) => i >= from && x.name === name);
      if (j >= 0) {
        tick = changes[j].tick;
        from = j + 1;
      }
      return {
        chord: c.chord,
        tick,
        end,
        key: `${l.section}:${l.line}:${c.k}`,
        box: `${l.section}:${boxOf.get(`${l.section}:${l.line}:${c.k}`) ?? 0}`,
        held,
      };
    });
    // A held chord sits where its word is (an estimate): never after the change that follows it,
    // or the order below would push that change out to it (Codex audit 12-17, 03 #9).
    for (let k = marked.length - 2; k >= 0; k--) if (marked[k].held) marked[k].tick = Math.min(marked[k].tick, marked[k + 1].tick);
    const events = marked.map(({ held: _held, ...e }) => e);
    // In order inside the line; each until the next one.
    for (let k = 1; k < events.length; k++) events[k].tick = Math.max(events[k].tick, events[k - 1].tick);
    for (let k = 0; k + 1 < events.length; k++) events[k].end = events[k + 1].tick;
    // A pickup, and a line opening on a ringing chord: until the next chord written, a chord is lit
    // while the chart plays it, off while the chart plays another one, and lit again when the chart
    // comes back to it. No chord lit is better than a wrong one. A chord the chart doesn't play
    // where it is written keeps its place in the words, but not in a pickup.
    if (exact && timeline.source === 'chart') {
      const pickup = occ.end > occ.secEnd + 1e-9;
      for (const e of events) {
        // Two chords on one beat: the first has no time of its own, and NEXT must not count down to it.
        if (e.tick >= e.end - 1e-9) continue;
        const name = nameOf(e.chord);
        const lit = sync.chart
          .filter((c) => c.tick < e.end - 1e-9 && c.end > e.tick + 1e-9)
          .map((c) => ({ tick: Math.max(c.tick, e.tick), end: Math.min(c.end, e.end), on: nameOf(c.chord) === name }));
        if (!pickup && !lit[0]?.on) {
          sync.lyric.push(e);
          continue;
        }
        let run: ChordEvent | null = null;
        for (const c of lit) {
          if (c.on && run && run.end >= c.tick - 1e-9) run.end = c.end;
          else if (c.on) sync.lyric.push((run = { ...e, tick: c.tick, end: c.end }));
        }
      }
      return;
    }
    sync.lyric.push(...events.filter((e) => e.tick < e.end || e === events[events.length - 1]));
  };
  const rawOf = (line: number) => {
    const l = ctx.lines[line];
    return l ? { l, raw: sections[l.section]?.lines[l.line] } : null;
  };
  const borrowed = timeline.source === 'lyrics' ? borrowedRows(sections) : [];
  /** The row a section with none of its own plays, from its first bar to its last. */
  const lentTo = (k: number) => (ctx.lyricOf[k] != null ? borrowed[ctx.lyricOf[k]!] : null);
  lineOccurrences(ctx, sections, (k) => !!lentTo(k)).forEach((here, k) => {
    const sec = timeline.sections[k];
    const lent = lentTo(k);
    if (lent) {
      // No row of its own ("Verse 2"): the last row of its kind, bar by bar. Nothing to light
      // in the lyrics (that row is another section's); NOW / NEXT and Big chords show it.
      loopEvents(sync, meters, lent.loop, sec.start, here.secEnd, [], () => ({ key: null }));
      return;
    }
    if (timeline.source === 'chart') {
      // Chart songs: every line its own chords in its own time, as before.
      for (const occ of here) {
        const r = rawOf(occ.line);
        if (r?.raw) lineEvents(occ, r.raw, r.l);
      }
      return;
    }
    // Live-ready songs (§3): a chord row loops under the sung lines after it, up to the next row.
    here.forEach((occ, n) => {
      const r = rawOf(occ.line);
      if (!r?.raw) return;
      const loop = rowLoop(r.raw);
      if (!loop) {
        lineEvents(occ, r.raw, r.l);
        return;
      }
      let m = n + 1;
      while (m < here.length && !isRow(rawOf(here[m].line)?.raw)) m++;
      const groupEnd = m < here.length ? here[m].start : here.secEnd;
      // Sung lines with chords of their own keep them: the loop is silent under them.
      const own = here.slice(n + 1, m).filter((o) => lineChords(rawOf(o.line)?.raw ?? '').length).map((o) => [toTick(ticksAt, o.start), toTick(ticksAt, o.end)] as const);
      loopEvents(sync, meters, loop, occ.start, groupEnd, own, (c) => ({ key: `${r.l.section}:${r.l.line}:${c}`, box: `${r.l.section}:${boxOf.get(`${r.l.section}:${r.l.line}:${c}`) ?? 0}` }));
    });
  });
  sync.lyric.sort((a, b) => a.tick - b.tick);
  return sync;
}

// ── Simplified chords (owner 12-16, per musician, per device) ─────────────

/** The bar a tick falls in. */
const barAtTick = (ticksAt: number[], tick: number) => {
  let b = 0;
  while (b + 2 < ticksAt.length && ticksAt[b + 1] <= tick + 1e-9) b++;
  return b;
};

/**
 * Passing chords: drawn tokens whose chord lasts a beat or less, every time it is played. Each
 * chord is measured to the next chord (a lyric line's last chord rings on into the next line),
 * the last one to its own end. Keys as drawn (ChordEvent.key); a repeat sign's cell is not a
 * token, so it is never hidden.
 */
export function passingChords(sync: ChordSync): { chart: Set<string>; lyric: Set<string> } {
  const pick = (events: ChordEvent[]) => {
    const passing = new Set<string>();
    const held = new Set<string>();
    events.forEach((e, k) => {
      if (!e.key) return;
      const next = events[k + 1];
      const len = (next ? next.tick : e.end) - e.tick;
      const beat = sync.beatTicks[barAtTick(sync.ticksAt, e.tick)] ?? 1;
      (len <= beat + 1e-9 ? passing : held).add(e.key);
    });
    for (const k of held) passing.delete(k);
    return passing;
  };
  const chart = pick(sync.chart);
  for (const k of chart) if (k.split(':').length !== 3) chart.delete(k);
  return { chart, lyric: pick(sync.lyric) };
}

/** The sync without its passing chords: the chord before rings on (NOW, NEXT and Big chords skip them). */
export function simplifyChordSync(sync: ChordSync): ChordSync {
  const hidden = passingChords(sync);
  const drop = (events: ChordEvent[], keys: Set<string>) => {
    const out: ChordEvent[] = [];
    for (const e of events) {
      if (e.key && keys.has(e.key)) {
        const prev = out[out.length - 1];
        if (prev && prev.end >= e.tick - 1e-9) prev.end = Math.max(prev.end, e.end);
        continue;
      }
      out.push({ ...e });
    }
    return out;
  };
  return { ...sync, chart: drop(sync.chart, hidden.chart), lyric: drop(sync.lyric, hidden.lyric) };
}

export interface ChordAt {
  chord: string;
  key: string | null;
  box?: string;
}
export interface ChordAhead extends ChordAt {
  /** Counted beats until it (rounded up). */
  beatsLeft: number;
}
export interface ChordFrame {
  /** The chord to play now (null before the first, between lines, after the end). */
  now: ChordAt | null;
  /** The next chord event (the next token to light). */
  next: ChordAhead | null;
  /** The next chord with another name (for the Now / Next readout). */
  change: ChordAhead | null;
  /** The next chord is inside the anticipation window: light it softly. */
  anticipate: boolean;
  /** The next chord with another name (`change`) is inside the window: the outline goes there, as NEXT says. */
  anticipateChange: boolean;
}

const NONE: ChordFrame = Object.freeze({ now: null, next: null, change: null, anticipate: false, anticipateChange: false }) as ChordFrame;

/** Where the playhead is, in ticks. */
export const positionTick = (sync: ChordSync, pos: PlayheadPosition) => {
  const b = Math.min(pos.bar, sync.ticksAt.length - 2);
  return sync.ticksAt[b] + pos.phase * (sync.ticksAt[b + 1] - sync.ticksAt[b]);
};

/**
 * `opts.hold`: the held bars (the playhead's state.hold). While the playhead
 * is in them, what comes after their last bar is their first bar again, so
 * NEXT and the soft light show the chord the band really plays next.
 */
export function chordFrame(
  events: ChordEvent[],
  sync: ChordSync,
  pos: PlayheadPosition,
  opts: { anticipation: number; hold?: readonly [number, number] | null },
): ChordFrame {
  if (!events.length || pos.done) return NONE;
  const cur = pos.before ? -Infinity : positionTick(sync, pos);
  // The last event started (binary search).
  let lo = 0;
  let hi = events.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].tick <= cur + 1e-6) {
      idx = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const playing = idx >= 0 && cur < events[idx].end - 1e-6 ? events[idx] : null;
  const beat = sync.beatTicks[Math.min(pos.bar, sync.beatTicks.length - 1)] || 1;
  const ahead = (e: ChordEvent | undefined): ChordAhead | null =>
    e ? { chord: e.chord, key: e.key, ...(e.box ? { box: e.box } : {}), beatsLeft: pos.before ? Math.ceil(e.tick / beat) : Math.max(0, Math.ceil((e.tick - cur) / beat - 1e-6)) } : null;
  // What comes next, in playing order: the events after this one, and in a
  // held section, after its last bar, its first bar's again (one loop ahead).
  const last = sync.ticksAt.length - 1;
  const hold =
    opts.hold && !pos.before && opts.hold[0] <= pos.bar && pos.bar <= opts.hold[1] && opts.hold[1] < last
      ? { from: sync.ticksAt[opts.hold[0]], to: sync.ticksAt[opts.hold[1] + 1] }
      : null;
  let straight = events.length - (idx + 1);
  let wrapAt = events.length;
  if (hold && hold.to > hold.from) {
    straight = 0;
    while (idx + 1 + straight < events.length && events[idx + 1 + straight].tick < hold.to - 1e-6) straight++;
    wrapAt = events.findIndex((e) => e.tick >= hold.from - 1e-6);
    if (wrapAt < 0) wrapAt = events.length;
    // A chord still sounding where the loop starts is the loop's first.
    if (wrapAt > 0 && events[wrapAt - 1].end > hold.from + 1e-6) wrapAt -= 1;
  }
  const upcoming = (j: number): ChordEvent | undefined => {
    if (j < straight) return events[idx + 1 + j];
    if (!hold) return undefined;
    const e = events[wrapAt + (j - straight)];
    // Seen from here, a chord of the loop's start is one pass of the hold later.
    return e && e.tick < hold.to - 1e-6 ? { ...e, tick: Math.max(e.tick, hold.from) + (hold.to - hold.from) } : undefined;
  };
  const nextEv = upcoming(0);
  let changeEv: ChordEvent | undefined;
  for (let j = 0, e = upcoming(0); e; e = upcoming(++j)) {
    if (!playing || e.chord !== playing.chord) {
      changeEv = e;
      break;
    }
  }
  const window = Math.max(0, opts.anticipation) * beat;
  const near = (e: ChordEvent | undefined) => !!e && window > 0 && !pos.before && e.tick - cur <= window + 1e-6;
  const anticipate = near(nextEv);
  const anticipateChange = near(changeEv);
  return {
    now: playing ? { chord: playing.chord, key: playing.key, ...(playing.box ? { box: playing.box } : {}) } : null,
    next: ahead(nextEv),
    change: ahead(changeEv),
    anticipate,
    anticipateChange,
  };
}

/** Same chord frame (no re-render needed). */
export const sameChordFrame = (a: ChordFrame | null | undefined, b: ChordFrame | null | undefined) =>
  a === b ||
  (!!a &&
    !!b &&
    a.now?.key === b.now?.key &&
    a.now?.box === b.now?.box &&
    a.now?.chord === b.now?.chord &&
    a.next?.key === b.next?.key &&
    a.next?.beatsLeft === b.next?.beatsLeft &&
    a.change?.chord === b.change?.chord &&
    a.change?.beatsLeft === b.change?.beatsLeft &&
    a.change?.key === b.change?.key &&
    a.change?.box === b.change?.box &&
    a.anticipate === b.anticipate &&
    a.anticipateChange === b.anticipateChange);
