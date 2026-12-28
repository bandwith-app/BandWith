/**
 * Follow the tempo: where the band is in the song, on every phone (plan §4).
 *
 * The leader sends a small state on the stage channel — "bar B starts at
 * <my time> T, at N BPM" — and every phone works out the current bar, beat,
 * section and lyric line from it with the clock offset the click already
 * measures (stageClick.ts), the same way the click works out its beats. No
 * beat is ever sent. The leader's taps (start, re-align, Hold, Stop) each
 * send a new state.
 *
 * The timeline is the song played out bar by bar: the chord chart's road map
 * (unrollChart), or, with no chart, the lyrics' sections (two bars a line,
 * stretched to the song's length when it is known; "Chorus x2" twice).
 *
 * Pure: no React, no channel.
 */
import { hasHoles, type SongChart } from './ireal';
import { parseLyrics } from './lyrics';
import { barMs, meterOf, songMeter, type Meter } from './meter';
import { parseSectionName } from './songFormat';
import { nextSeq } from './stageLive';
import { unrollChart, unrolledSections, type UnrolledSection } from './unrollChart';
import { liveLines, validLineTiming } from './lineTiming';
import { applyArrangement, arrangementOrder } from './arrangement';
import { barTempos, sectionTempo, type TimelineTempo } from './tempoMap';
import { borrowedRows, rowLoop, type RowLoop } from './chordRows';
import { overlapPlayed, timelineOverlaps, type LineOverlap } from './lineOverlap';
import type { TrackPlan } from './track/plan';
import { planTimeline } from './track/timeline';

/** Realtime broadcast event on the stage channel. */
export const PLAYHEAD_EVENT = 'playhead';

export interface TimelineBar {
  /** Chart cell (ChordChart data-bar) or lyric section / bar in it. */
  section: number;
  bar: number;
  part?: 1;
  label: string | null;
  meter: Meter;
  /** Wait here for the leader (fermata, ad lib). */
  hold?: boolean;
  /** Chart bars: the chords played (unrollChart: `%` resolved), for chord-level sync (chordSync.ts). */
  chords?: string[];
  /**
   * Live v2 (part T): this bar's BPM over the song's (tempoMap.ts): the
   * track's tempo map, or the section's "= 92". None: the song's BPM.
   */
  tempo?: number;
}

export interface Timeline {
  source: 'chart' | 'lyrics';
  bars: TimelineBar[];
  /** Played-out sections; lyrics only: `lyric`, the lyric section sung there (null: none, known from the Track page). */
  sections: (UnrolledSection & { lyric?: number | null })[];
  /** Start of each lyric line (liveLines order) as a bar position (bar index + fraction); empty with no lyrics. */
  lines: number[];
  /**
   * Every time a line is sung, in order: a repeated section ("Chorus x2")
   * sings its lines again. `at` is a bar position, `line` a liveLines index.
   */
  cues: { at: number; line: number }[];
  /** The lines come from the song's own timing (Sync lines), not a spread. */
  timedLines: boolean;
  /**
   * Live v2 (S3): not in the order the song's file plays (an arrangement of
   * the band's, or the song as written on a cut track): no file plays then.
   */
  arranged?: true;
  /** Live-ready songs (D4): in the sections the song's cut track plays, its own order (the file plays). */
  trackOrder?: true;
  /** Lines that stay lit after the next one, another voice's, has started (lineOverlap.ts); absent: none. */
  overlaps?: LineOverlap[];
}

export interface TimelineSong {
  chart?: SongChart | null;
  /** The bars of its digital score: followed when it has no chart and no lyrics (an orchestra's score has no chords). */
  form?: SongChart | null;
  lyrics?: string | null;
  timeSignature?: string | null;
  /** songs.duration_seconds: stretches a lyrics-only timeline to the song's length. */
  durationSeconds?: number | null;
  bpm?: number | null;
  lineTiming?: unknown;
  /**
   * Live v2 (plan S3): the arrangement played (arrangement.resolveArrangement:
   * the gig's over the song's, else the track's sections; with a backing
   * track only the track's). Raw: checked here. `track: true` on it: the
   * sections the song's cut track plays (D4).
   */
  arrangement?: unknown;
  /**
   * Live-ready songs (D4): the song's file is a cut with sections of its own
   * (arrangement.liveArrangement). Any other order is not the file's
   * (`arranged`), and lines tapped along the whole track don't apply.
   */
  trackCut?: boolean;
  /**
   * Live v2 (part T): the tempo map of the file played with the song
   * (tempoMapFor: only for that file), with where bar 1 is in it. Not used
   * when the song is arranged (no file plays then).
   */
  tempoMap?: TimelineTempo | null;
  /** The song on its bars as the Track page has it (track/timeline.planPlayed: only of the file played). It leads, where it is of these words. */
  trackPlan?: TrackPlan | null;
  /** Live v2 (part T): read a section's "= 92" as its tempo (off: only words in its name). */
  tempoMarks?: boolean;
}

const DEFAULT_BARS_PER_LINE = 2;
const timesOfName = (name: string | null) => {
  const m = (name || '').match(/(?:\bx\s?(\d)|\b(\d)\s?x)\b/i);
  const n = m ? Number(m[1] || m[2]) : 1;
  return n >= 2 && n <= 8 ? n : 1;
};

/** Bar position (index + fraction) of a tick count from the start, walking the bars' meters. */
export function tickToBar(bars: TimelineBar[], tick: number): number {
  let left = tick;
  for (let i = 0; i < bars.length; i++) {
    const n = bars[i].meter.num;
    if (left < n) return i + left / n;
    left -= n;
  }
  return bars.length;
}

/** The song's length in bars when its duration and BPM are known (0: unknown). */
const fitBars = (song: TimelineSong, meter: Meter) =>
  song.durationSeconds && song.bpm ? Math.round((song.durationSeconds * 1000) / barMs(meter, song.bpm)) : 0;

/**
 * Live-ready songs (docs/plans/live-ready-songs.md §3): a section's lines in
 * groups. A chord row (chordRows.rowLoop) and the sung lines after it, up to
 * the next row, are one group; lines before the first row are a group of
 * their own. `lines` are indexes in the section's raw lines.
 */
export interface LineGroup {
  /** The row's line, or null (sung lines with no row above them). */
  row: number | null;
  sung: number[];
  /** Loop length in bars (1 with no row). */
  loop: number;
  /** Bars as written: two a sung line rounded up to whole loops; a row with nothing sung after it, its bars times its repeat. */
  bars: number;
  /** Played as written (an instrumental row): not stretched by the duration fit. */
  fixed: boolean;
}

export function sectionGroups(lines: string[], borrowed?: RowLoop): LineGroup[] {
  const groups: { row: number | null; sung: number[]; loop: number; times: number }[] = [];
  // A section with no row of its own plays an earlier one's progression (chordRows.borrowedRows).
  if (borrowed) groups.push({ row: null, sung: [], loop: Math.max(1, borrowed.bars.length), times: 1 });
  lines.forEach((raw, li) => {
    if (!raw.trim()) return;
    const loop = rowLoop(raw);
    if (loop) groups.push({ row: li, sung: [], loop: Math.max(1, loop.bars.length), times: loop.times });
    else if (groups.length) groups[groups.length - 1].sung.push(li);
    else groups.push({ row: null, sung: [li], loop: 1, times: 1 });
  });
  if (!groups.length) return [{ row: null, sung: [], loop: 1, bars: DEFAULT_BARS_PER_LINE, fixed: false }];
  return groups.map((g) => {
    if (g.row != null && !g.sung.length) return { row: g.row, sung: [], loop: g.loop, bars: g.loop * g.times, fixed: true };
    if (!g.sung.length) return { row: null, sung: [], loop: 1, bars: DEFAULT_BARS_PER_LINE, fixed: false };
    const written = Math.max(g.sung.length * DEFAULT_BARS_PER_LINE, g.row != null ? g.loop * g.times : 0);
    return { row: g.row, sung: g.sung, loop: g.loop, bars: Math.ceil(written / g.loop) * g.loop, fixed: false };
  });
}

/** A lyric span's groups on the timeline (bar positions). */
export interface GroupSpan {
  lyric: number;
  groups: (LineGroup & { start: number; length: number })[];
}

/**
 * The timeline of a lyrics-only song with chord rows. Each group gets its
 * written bars; with a known duration the sung groups stretch to fill it in
 * whole loops (rounded so the song's end stays near the track's), and
 * instrumental rows keep their bars. "Chorus x2" plays the section twice.
 */
function rowTimeline(lyricSections: { name: string | null; lines: string[] }[], layouts: LineGroup[][], meter: Meter, song: TimelineSong) {
  const plan = lyricSections.flatMap((s, si) => Array.from({ length: timesOfName(s.name) }, () => ({ si, name: s.name, groups: layouts[si] })));
  const all = plan.flatMap((p) => p.groups);
  const total = all.reduce((n, g) => n + g.bars, 0);
  const fixed = all.reduce((n, g) => n + (g.fixed ? g.bars : 0), 0);
  const flexGroups = all.filter((g) => !g.fixed).length;
  const fit = fitBars(song, meter);
  let flexScale = 1;
  let fixedScale = 1;
  if (fit >= plan.length && total) {
    if (flexGroups && fit - fixed >= flexGroups) flexScale = (fit - fixed) / (total - fixed);
    else flexScale = fixedScale = fit / total;
  }
  const bars: TimelineBar[] = [];
  const lyricSpans: { lyric: number; start: number; length: number }[] = [];
  const groupSpans: GroupSpan[] = [];
  let at = 0;
  let ideal = 0;
  plan.forEach((p, k) => {
    const start = at;
    const groups = p.groups.map((g) => {
      const from = at;
      if (g.fixed && fixedScale === 1) {
        ideal += g.bars;
        at += g.bars;
      } else {
        ideal += g.bars * (g.fixed ? fixedScale : flexScale);
        at += g.loop * Math.max(1, Math.round((ideal - at) / g.loop));
      }
      return { ...g, start: from, length: at - from };
    });
    for (let j = 0; j < at - start; j++) bars.push({ section: k, bar: j, label: p.name, meter });
    lyricSpans.push({ lyric: p.si, start, length: at - start });
    groupSpans.push({ lyric: p.si, groups });
  });
  return { bars, lyricSpans, groupSpans };
}

/**
 * Lines on a timeline with chord rows: a row starts with its group (it takes
 * no time of its own), the group's sung lines share its bars evenly. `cues`
 * at every time through; `starts` (one a line, liveLines order) at the first.
 */
function rowCues(lines: ReturnType<typeof liveLines>, spans: GroupSpan[]): { starts: number[]; cues: Timeline['cues'] } {
  const index = new Map<string, number>();
  lines.forEach((l, i) => index.set(`${l.section}:${l.line}`, i));
  const cues: Timeline['cues'] = [];
  const first = new Map<number, number>();
  const cue = (si: number, li: number, at: number) => {
    const line = index.get(`${si}:${li}`);
    if (line == null) return;
    cues.push({ at, line });
    if (!first.has(line)) first.set(line, at);
  };
  for (const span of spans) {
    for (const g of span.groups) {
      if (g.row != null) cue(span.lyric, g.row, g.start);
      g.sung.forEach((li, k) => cue(span.lyric, li, g.start + (g.length * k) / g.sung.length));
    }
  }
  // Stable: a row stays before the line that starts with it (the sung line is the one lit).
  cues.sort((a, b) => a.at - b.at);
  let last = 0;
  const starts = lines.map((_, i) => (last = first.get(i) ?? last));
  return { starts, cues };
}

/**
 * A lyrics-only song synced with "Sync lines" (docs/plans/live-ready-songs.md
 * §5): each section starts on the bar where its first line was tapped (a line
 * sung just before the bar, a pickup, leaves the section on the downbeat), so
 * the chord rows' loops (chordSync) land on the bars the band plays. The
 * first section starts at bar 1 even when its first line comes later (an
 * intro on the track); the last one keeps its written bars, as no tap marks
 * its end. "Chorus x2": the lines tapped are the first time through, the
 * second time repeats them half the span later. A section with no lines has
 * nothing tapped: it takes no bars. A chord row's cue is never before its
 * section's first bar (its chords start on the downbeat). Null: nothing timed.
 */
function timedLayout(
  song: TimelineSong,
  lyricSections: { name: string | null; lines: string[] }[],
  lines: ReturnType<typeof liveLines>,
  at: number[],
  meter: Meter,
  /** Bars per line (mode 'bars'): the last line's tells where the song ends. */
  barsPerLine?: number[],
): { bars: TimelineBar[]; lyricSpans: { lyric: number; start: number; length: number }[]; starts: number[]; cues: Timeline['cues'] } | null {
  const perBar = meter.num;
  const own = lyricSections.map((_, si) => lines.flatMap((l, i) => (l.section === si ? [i] : [])));
  const timed = lyricSections.map((s, si) => ({ si, name: s.name, idx: own[si] })).filter((s) => s.idx.length);
  if (!timed.length) return null;
  // The written bars of the last section (no tap marks its end): the estimate, unstretched.
  const written = buildTimeline({ lyrics: song.lyrics, timeSignature: song.timeSignature, bpm: song.bpm });
  const writtenBars = (si: number) => (written?.sections ?? []).filter((s) => s.lyric === si).reduce((n, s) => n + s.length, 0);

  const starts = new Array<number>(lines.length).fill(0);
  const cues: Timeline['cues'] = [];
  const bars: TimelineBar[] = [];
  const lyricSpans: { lyric: number; start: number; length: number }[] = [];
  let k = 0;
  let prevEnd = 0;
  timed.forEach((sec, n) => {
    const times = timesOfName(sec.name);
    const start = n === 0 ? 0 : prevEnd;
    const pos = sec.idx.map((i) => {
      const p = at[i] / perBar;
      const raw = lyricSections[sec.si].lines[lines[i].line];
      return rowLoop(raw) ? Math.max(p, start) : p;
    });
    const lastLine = Math.floor(pos[pos.length - 1] + 1e-9) + 1;
    const next = timed[n + 1];
    const lastIdx = sec.idx[sec.idx.length - 1];
    const given = next == null && barsPerLine?.length === lines.length ? Math.round(at[lastIdx] / perBar + barsPerLine[lastIdx]) : null;
    const end =
      next != null
        ? Math.max(start + times, Math.round(at[next.idx[0]] / perBar))
        : given != null
          ? Math.max(start + times, given, lastLine)
          : Math.max(start + Math.max(times, writtenBars(sec.si)), lastLine);
    prevEnd = end;
    const span = end - start;
    // Whole bars a time through; the last one takes what is left (never past the next section).
    const occ = Math.max(1, Math.floor(span / times));
    sec.idx.forEach((i, j) => (starts[i] = pos[j]));
    let from = start;
    for (let r = 0; r < times; r++) {
      const length = r < times - 1 ? occ : Math.max(1, end - from);
      for (let j = 0; j < length; j++) bars.push({ section: k, bar: j, label: sec.name, meter });
      lyricSpans.push({ lyric: sec.si, start: from, length });
      sec.idx.forEach((i, j) => cues.push({ at: pos[j] + (from - start), line: i }));
      from += length;
      k++;
    }
  });
  // Stable: a row stays before the sung line that starts with it.
  cues.sort((a, b) => a.at - b.at);
  return { bars, lyricSpans, starts, cues };
}

/** With nothing of its own to follow, the song follows the bars of its score. */
const barsToFollow = (song: TimelineSong): SongChart | null =>
  song.chart?.sections?.length ? song.chart : parseLyrics(song.lyrics).length ? null : (song.form ?? null);

export function buildTimeline(asked: TimelineSong): Timeline | null {
  // A chart saved with holes in it: the lyrics are followed (Live and Practice).
  const input = asked.chart && hasHoles(asked.chart) ? { ...asked, chart: null } : asked;
  const song = cutTrackFit(input.form ? { ...input, chart: input.chart?.sections?.length ? input.chart : barsToFollow(input), form: null } : input);
  const meter = songMeter({ timeSignature: song.timeSignature, chart: song.chart });
  const lyricSections = parseLyrics(song.lyrics);
  const lines = liveLines(song.lyrics);
  let bars: TimelineBar[] = [];
  let source: Timeline['source'] = 'chart';
  /** Lyric section index → where its lines go: [first bar, bars] per occurrence. */
  let lyricSpans: { lyric: number; start: number; length: number }[] = [];
  /** Songs with chord rows: each lyric span's groups (a row and its sung lines) on the bars. */
  let groupSpans: GroupSpan[] | null = null;

  const synced0 = validLineTiming(song.lineTiming, song.lyrics);
  // D4: lines tapped along the track can't be placed on a cut of it (bars per line can).
  const timing = song.trackCut && synced0?.mode === 'tap' ? null : synced0;
  /** A synced lyrics-only song (part 3): its lines' cues, every time through. */
  let timedCues: { starts: number[]; cues: Timeline['cues'] } | null = null;

  const played = unrollChart(song.chart, { time: song.timeSignature });
  const planned = song.trackPlan ? planTimeline(song.trackPlan, song.lyrics ?? '', lines, played, played.length ? unrolledSections(played) : [], meter) : null;
  if (planned) return finish({ source: played.length ? 'chart' : 'lyrics', ...planned }, song, song.trackPlan!.over);
  if (played.length) {
    bars = played.map((b) => ({
      section: b.section,
      bar: b.bar,
      ...(b.part ? { part: b.part } : {}),
      label: b.label,
      meter: b.time === meter.time ? meter : meterOf(b.time, null, meter.perTick),
      ...(b.hold ? { hold: true } : {}),
      chords: b.chords,
    }));
  } else if (lyricSections.length) {
    source = 'lyrics';
    const borrowed = borrowedRows(lyricSections);
    const layouts = lyricSections.map((sec, si) => sectionGroups(sec.lines, borrowed[si]?.loop));
    const synced = timing ? timedLayout(song, lyricSections, lines, timing.at, meter, timing.mode === 'bars' ? timing.bars : undefined) : null;
    if (synced) {
      // Live-ready songs (§5): the lines tapped set where each section starts.
      ({ bars, lyricSpans } = synced);
      timedCues = synced;
    } else if (layouts.some((groups) => groups.some((g) => g.row != null || g.loop > 1))) {
      // Live-ready songs (§3): a chord row is the section's progression (rowTimeline).
      ({ bars, lyricSpans, groupSpans } = rowTimeline(lyricSections, layouts, meter, song));
    } else {
      // Two bars a line; stretched (or shrunk) to the song's length when it has one.
      const plan = lyricSections.flatMap((s, si) => {
        const count = Math.max(1, s.lines.filter((l) => l.trim()).length);
        return Array.from({ length: timesOfName(s.name) }, () => ({ si, name: s.name, bars: count * DEFAULT_BARS_PER_LINE }));
      });
      const total = plan.reduce((n, p) => n + p.bars, 0);
      const fit = fitBars(song, meter);
      const scale = fit >= plan.length && total ? fit / total : 1;
      let at = 0;
      plan.forEach((p, k) => {
        const n = Math.max(1, Math.round(p.bars * scale));
        for (let j = 0; j < n; j++) bars.push({ section: k, bar: j, label: p.name, meter });
        lyricSpans.push({ lyric: p.si, start: at, length: n });
        at += n;
      });
    }
  } else {
    return null;
  }

  const sections =
    source === 'chart'
      ? unrolledSections(played)
      : lyricSpans.map((s, k) => ({ label: bars[s.start].label, section: k, start: s.start, length: s.length, lyric: s.lyric }));

  // Lyric lines on the bars.
  let starts: number[] = [];
  let cues: Timeline['cues'] = [];
  if (timedCues) {
    ({ starts, cues } = timedCues);
  } else if (timing) {
    starts = timing.at.map((tick) => tickToBar(bars, tick));
    cues = starts.map((at, line) => ({ at, line }));
  } else if (lines.length) {
    if (groupSpans) ({ starts, cues } = rowCues(lines, groupSpans));
    else if (source === 'chart') lyricSpans = matchLyricsToChart(lyricSections.map((s) => s.name), sections, bars.length, lyricSections.map((s) => s.lines.filter((l) => l.trim()).length));
    if (!groupSpans) ({ starts, cues } = spreadLines(lines, lyricSpans));
  }
  return finish({ source, bars, sections, lines: starts, cues, timedLines: !!timing }, song, timing?.over);
}

/** In the order it is played, with its tempo. */
function finish(timeline: Timeline, song: TimelineSong, over: [number, number][] | undefined): Timeline {
  // Live v2 (S3): the sections in the arrangement's order.
  const order = song.arrangement != null ? arrangementOrder(song.arrangement, timeline.sections) : null;
  let out = order ? applyArrangement(timeline, order) : timeline;
  if (isTrackOrder(song.arrangement)) {
    // D4: the cut track's own sections: the file plays them, its tempo map applies.
    if (order) {
      const { arranged: _notArranged, ...rest } = out;
      out = { ...rest, trackOrder: true };
    }
  } else if (song.trackCut && !out.arranged) {
    // The song as written on a cut track: not what the file plays.
    out = { ...out, arranged: true };
  }
  const overlaps = timelineOverlaps(out, over, song.lyrics, !!order);
  if (overlaps.length) out = { ...out, overlaps };
  return withTempo(out, song);
}

const isTrackOrder = (a: unknown) => !!a && typeof a === 'object' && (a as { track?: unknown }).track === true;

/**
 * D4: a lyrics-only song (lines not synced) stretched to a cut track: the
 * track's length is the sections it plays, so the song as written is given
 * the length that puts those sections at the track's (the fit then works as
 * for a whole track). Anything else: as given.
 */
function cutTrackFit(song: TimelineSong): TimelineSong {
  if (!isTrackOrder(song.arrangement) || !song.durationSeconds || !(song.bpm && song.bpm > 0)) return song;
  const written = buildTimeline({ ...song, durationSeconds: null, arrangement: null, trackCut: false });
  if (!written || written.source !== 'lyrics' || written.timedLines) return song;
  const order = arrangementOrder(song.arrangement, written.sections);
  const playedBars = order ? order.reduce((n, k) => n + written.sections[k].length, 0) : 0;
  if (!playedBars) return song;
  return { ...song, durationSeconds: (song.durationSeconds * written.bars.length) / playedBars };
}

/**
 * Live v2 (part T): each bar's tempo. The track's map when one plays (and the
 * timeline is not arranged); else a section's "= 92". Nothing to change: the
 * timeline as it was.
 */
function withTempo(tl: Timeline, song: TimelineSong): Timeline {
  const bpm = song.bpm && song.bpm > 0 ? song.bpm : 0;
  if (!bpm) return tl;
  let tempos: number[] | null = null;
  if (song.tempoMap?.segments?.length && !tl.arranged) {
    tempos = barTempos(tl.bars.map((b) => b.meter), song.tempoMap.segments, bpm, song.tempoMap.firstDownbeatMs);
  } else if (song.tempoMarks && tl.bars.some((b) => sectionTempo(b.label) != null)) {
    tempos = tl.bars.map((b) => {
      const t = sectionTempo(b.label);
      return t == null ? 1 : t / bpm;
    });
  }
  if (!tempos || tempos.every((t) => Math.abs(t - 1) < 1e-6)) return tl;
  const bars = tl.bars.map((b, i) => {
    const { tempo: _old, ...rest } = b;
    return Math.abs(tempos![i] - 1) < 1e-6 ? rest : { ...rest, tempo: tempos![i] };
  });
  return { ...tl, bars };
}

/**
 * Where the lyric sections fall on the chart: in order, each named section on
 * the next chart section of the same kind (Verse ↔ Verse or A…), "Chorus x2"
 * on the next two. When a name doesn't match, the lyrics are spread over the
 * whole chart by line count.
 */
function matchLyricsToChart(names: (string | null)[], sections: UnrolledSection[], totalBars: number, counts: number[]) {
  const spans: { lyric: number; start: number; length: number }[] = [];
  let cursor = 0;
  let all = names.length > 0;
  names.forEach((name, li) => {
    if (!all) return;
    const kind = name ? parseSectionName(name).kind : null;
    const times = timesOfName(name);
    for (let n = 0; n < times; n++) {
      const k = kind ? sections.findIndex((s, i) => i >= cursor && !!s.label && parseSectionName(s.label, { letters: true }).kind === kind) : -1;
      if (k < 0) {
        // The first one has to be there; fewer repeats on the chart than "x2" says is fine.
        if (n === 0) all = false;
        return;
      }
      spans.push({ lyric: li, start: sections[k].start, length: sections[k].length });
      cursor = k + 1;
    }
  });
  if (all) return spans;
  // By line count over the whole chart.
  const lines = counts.reduce((a, b) => a + Math.max(1, b), 0) || 1;
  let at = 0;
  return names.map((_, li) => {
    const length = (totalBars * Math.max(1, counts[li])) / lines;
    const span = { lyric: li, start: at, length };
    at += length;
    return span;
  });
}

/**
 * The lines of each lyric section evenly over its bars, at every occurrence:
 * `cues` in playing order; `starts` (one a line, liveLines order) at the first.
 */
function spreadLines(lines: ReturnType<typeof liveLines>, spans: { lyric: number; start: number; length: number }[]): { starts: number[]; cues: Timeline['cues'] } {
  const bySection = new Map<number, number[]>();
  lines.forEach((l, i) => bySection.set(l.section, [...(bySection.get(l.section) ?? []), i]));
  const cues: Timeline['cues'] = [];
  const first = new Map<number, number>();
  for (const span of spans) {
    const own = bySection.get(span.lyric) ?? [];
    own.forEach((line, k) => {
      const at = span.start + (span.length * k) / own.length;
      cues.push({ at, line });
      if (!first.has(line)) first.set(line, at);
    });
  }
  cues.sort((a, b) => a.at - b.at);
  // A line with no span (no matching section): where the line before it starts.
  let last = 0;
  const starts = lines.map((_, i) => (last = first.get(i) ?? last));
  return { starts, cues };
}

// ── The shared state ───────────────────────────────────────────────────────

export interface PlayheadState {
  seq: number;
  from: string;
  /** setlist_songs row id: another song means it no longer applies. */
  songId: string | null;
  on: boolean;
  /** BPM played (the song's, times the rehearsal speed). */
  bpm: number;
  /** Rehearsal speed, 0.5…1 ("Play at 80%"); the song's BPM is unchanged. */
  speed: number;
  /** Timeline bar that starts at `startAt`. */
  bar: number;
  /** In the sender's clock (ms since epoch). */
  startAt: number;
  /** Bars looped while Hold is on: [first, last]. */
  hold: [number, number] | null;
  /**
   * Stopped in place: Resume counts in and goes on from the start of `bar`.
   * Only with `on: false`, so an older app reads a stop.
   */
  paused?: true;
  /** Where the band jumped to (a bar position: Sync here, a tap on a part): what is before it wasn't sung. Absent: from the top. */
  start?: number;
}

const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function parsePlayheadState(payload: unknown): PlayheadState | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  if (!num(p.seq, 0, Number.MAX_SAFE_INTEGER) || typeof p.from !== 'string' || !p.from) return null;
  if (typeof p.on !== 'boolean' || !num(p.bpm, 10, 400) || !num(p.speed, 0.25, 2) || !num(p.bar, 0, 4000)) return null;
  if (!num(p.startAt, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (p.songId !== null && typeof p.songId !== 'string') return null;
  let hold: [number, number] | null = null;
  if (p.hold != null) {
    const h = p.hold as unknown[];
    if (!Array.isArray(h) || h.length !== 2 || !num(h[0], 0, 4000) || !num(h[1], h[0] as number, 4000)) return null;
    hold = [Math.round(h[0] as number), Math.round(h[1] as number)];
  }
  return {
    seq: p.seq as number,
    from: p.from,
    songId: (p.songId as string | null) ?? null,
    on: p.on,
    bpm: p.bpm as number,
    speed: p.speed as number,
    bar: Math.round(p.bar as number),
    startAt: p.startAt as number,
    hold,
    ...(!p.on && p.paused === true ? { paused: true as const } : {}),
    ...(num(p.start, 0, 4000) ? { start: p.start as number } : {}),
  };
}

// ── Where the playhead is ──────────────────────────────────────────────────

export interface PlayheadPosition {
  /** Timeline bar (clamped to the song) and how far through it, 0…1. */
  bar: number;
  phase: number;
  /** Counted beat in the bar, 0-based (meter.beats). */
  beat: number;
  /** The start time has not come yet (the count-in is still running). */
  before: boolean;
  /** Waiting on a fermata / ad lib bar until the leader taps. */
  waiting: boolean;
  /** Past the last bar. */
  done: boolean;
  /** Index in timeline.sections. */
  section: number;
  /** The next section, and how many bars until it starts (counting this one). */
  next: number | null;
  barsToNext: number | null;
  /** Current lyric line (liveLines index), -1 before the first. Lit LINE_LEAD_MS early (see lineAt). */
  line: number;
  /**
   * Where the lyric line is read from: the position a touch ahead (LINE_LEAD_MS, at most a beat),
   * so a line lights just before its downbeat, not with it (owner 12-16). Display only: bar, beat,
   * section and every recorded timing stay where they are.
   */
  lineAt?: number;
  /** Hold, not its first pass (only told where lines overlap). */
  looped?: boolean;
  /** The line still lit beside `line`: another voice's, not over yet (timeline.overlaps). Absent: none. */
  held?: number;
}

/** How early a lyric line lights before its downbeat, at most one beat of the bar (owner 12-16). */
export const LINE_LEAD_MS = 300;

const startsCache = new WeakMap<Timeline, Map<number, number[]>>();

/** Start of every bar in ms from bar 0 at `bpm` (one more entry: the end). */
export function barStarts(timeline: Timeline, bpm: number): number[] {
  let byBpm = startsCache.get(timeline);
  if (!byBpm) startsCache.set(timeline, (byBpm = new Map()));
  const hit = byBpm.get(bpm);
  if (hit) return hit;
  const out = [0];
  for (const b of timeline.bars) out.push(out[out.length - 1] + barMs(b.meter, bpm * (b.tempo ?? 1)));
  byBpm.set(bpm, out);
  return out;
}

const findBar = (starts: number[], t: number) => {
  let lo = 0;
  let hi = starts.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

export const sectionOf = (timeline: Timeline, bar: number) => {
  let k = 0;
  timeline.sections.forEach((s, i) => {
    if (s.start <= bar) k = i;
  });
  return k;
};

/**
 * The timeline with no bar to wait on (fermata, ad lib, vamp): Practice's,
 * where nobody taps Continue, the recording (or the song's BPM) just goes on.
 */
export function withoutHolds(timeline: Timeline): Timeline {
  if (!timeline.bars.some((b) => b.hold)) return timeline;
  return { ...timeline, bars: timeline.bars.map(({ hold: _hold, ...b }) => b) };
}

/** Where the playhead is at `now` (my clock), with the sender's offset (their clock minus mine). */
export function playheadAt(timeline: Timeline, state: Pick<PlayheadState, 'bpm' | 'bar' | 'startAt' | 'hold' | 'start'>, now: number, offset = 0): PlayheadPosition {
  const starts = barStarts(timeline, state.bpm);
  const n = timeline.bars.length;
  const from = Math.min(Math.max(0, state.bar), n - 1);
  const elapsed = now + offset - state.startAt;
  let before = false;
  let waiting = false;
  let done = false;
  /** Hold: not its first pass. */
  let looped = false;
  let t = starts[from] + Math.max(0, elapsed);
  if (elapsed < 0) before = true;
  // Continued past a fermata on the last bar: the song is over.
  const over = state.bar >= n && !before;

  // Hold: the held bars again and again.
  const hold = state.hold && state.hold[0] <= from && from <= state.hold[1] ? state.hold : null;
  if (hold && !over) {
    const a = starts[hold[0]];
    const b = starts[Math.min(n, hold[1] + 1)];
    if (t >= b && b > a) {
      t = a + ((t - a) % (b - a));
      looped = true;
    }
  }
  // A fermata / ad lib bar on the way: stop at its end until the leader taps.
  if (!hold && !over) {
    for (let i = from; i < n; i++) {
      if (starts[i] > t) break;
      if (timeline.bars[i].hold && t >= starts[i + 1]) {
        t = starts[i + 1] - 1e-6;
        waiting = true;
        break;
      }
    }
  }
  if (over || t >= starts[n]) {
    t = starts[n] - 1e-6;
    done = true;
  }
  const bar = findBar(starts, t);
  const len = starts[bar + 1] - starts[bar];
  const phase = len > 0 ? Math.min(1, (t - starts[bar]) / len) : 0;
  const m = timeline.bars[bar].meter;
  const tick = phase * m.num;
  let beat = 0;
  m.starts.forEach((s, i) => {
    if (s <= tick) beat = i;
  });
  const section = sectionOf(timeline, bar);
  const nextSec = section + 1 < timeline.sections.length ? section + 1 : null;
  // The line a touch ahead: the eye is on it when the voice comes in. Not while waiting on a
  // fermata or past the end (the next downbeat is the leader's tap, not the clock).
  const beatLen = len / Math.max(1, m.starts.length);
  const lead = waiting || done ? 0 : Math.min(LINE_LEAD_MS, beatLen);
  // Before a bar further on (Resume's count-in, Practice's paused place): the line that was lit while
  // paused (pausedPosition) and will be on its first beat, all along, also one that starts just after the bar.
  const resuming = before && from > 0;
  let lt = before && !resuming ? starts[from] + Math.max(0, elapsed + lead) : t + lead;
  if (hold && !over) {
    const a = starts[hold[0]];
    const b = starts[Math.min(n, hold[1] + 1)];
    if (lt >= b && b > a) lt = a + ((lt - a) % (b - a));
  }
  // Not across a fermata still ahead (Codex audit 12-17, 03 #10): the downbeat after it is the
  // leader's tap, so its line lit, then went back to this one while waiting.
  // (Waiting on it: the playhead sits a hair before the next downbeat, the line is this bar's.)
  let stopBar: number | null = waiting ? bar : null;
  if (!hold && !over && !waiting && (!before || resuming)) {
    for (let i = bar; i < n && starts[i] <= lt; i++) {
      if (!timeline.bars[i].hold) continue;
      if (lt >= starts[i + 1]) {
        lt = starts[i + 1] - 1e-6;
        stopBar = i;
      }
      break;
    }
  }
  lt = Math.min(lt, starts[n] - 1e-6);
  const lineBar = findBar(starts, lt);
  const lineLen = starts[lineBar + 1] - starts[lineBar];
  let lineAt = lineBar + (lineLen > 0 ? Math.min(1, (lt - starts[lineBar]) / lineLen) : 0);
  // (In bars, clear of the cue on the next downbeat, whatever the bar's length.)
  if (stopBar !== null) lineAt = Math.min(lineAt, stopBar + 1 - 1e-6);
  let line = -1;
  let cue: Timeline['cues'][number] | null = null;
  for (const q of timeline.cues) {
    if (q.at > lineAt + 1e-9) break;
    cue = q;
    line = q.line;
  }
  // The line before stays lit until it is over, on the band's own beat (not a touch ahead).
  const held = cue && timeline.overlaps?.find((o) => o.with === cue.line && o.from === cue.at && bar + phase < o.until - 1e-9 && overlapPlayed(o, { start: state.start, loopFrom: looped && hold ? hold[0] : null }));
  return {
    bar,
    phase,
    beat,
    before,
    waiting,
    done,
    section,
    next: nextSec,
    barsToNext: nextSec == null ? null : timeline.sections[nextSec].start - bar,
    line,
    lineAt,
    ...(held ? { held: held.line } : {}),
    ...(looped && timeline.overlaps ? { looped } : {}),
  };
}

// ── The leader's taps ──────────────────────────────────────────────────────

/** Start playing from `bar` at `startAt` (where the count-in ends, or now). */
export function startPlayhead(opts: { from: string; songId: string | null; bpm: number; speed?: number; startAt: number; bar?: number; prev?: PlayheadState | null }): PlayheadState {
  const speed = opts.speed ?? 1;
  return {
    seq: nextSeq(opts.prev?.seq),
    from: opts.from,
    songId: opts.songId,
    on: true,
    bpm: Math.round(opts.bpm * speed * 100) / 100,
    speed,
    bar: Math.max(0, opts.bar ?? 0),
    startAt: opts.startAt,
    hold: null,
  };
}

/** On a later pass of a held part the band comes from its first bar: a change written there keeps saying so. */
export const heldFrom = (state: PlayheadState, pos: PlayheadPosition, again = false): { start?: number } =>
  (pos.looped || again) && state.hold ? { start: state.hold[0] } : {};

/** The same position, written from the start of the current bar (so the next change keeps it). */
function rebase(timeline: Timeline, state: PlayheadState, now: number): Pick<PlayheadState, 'bar' | 'startAt' | 'start'> {
  const pos = playheadAt(timeline, state, now, 0);
  if (pos.before) return { bar: state.bar, startAt: state.startAt };
  const starts = barStarts(timeline, state.bpm);
  const len = starts[pos.bar + 1] - starts[pos.bar];
  return { bar: pos.bar, startAt: now - pos.phase * len, ...heldFrom(state, pos) };
}

/** "We are at the start of bar `bar` now" (a tap on a bar, a line or a section). Hold ends unless the bar is in it. */
export function realign(state: PlayheadState, bar: number, now: number, timeline: Timeline): PlayheadState {
  const b = Math.min(Math.max(0, bar), timeline.bars.length - 1);
  const hold = state.hold && state.hold[0] <= b && b <= state.hold[1] ? state.hold : null;
  return { ...jumpTo(state, timeline, b, now), seq: nextSeq(state.seq), on: true, bar: b, startAt: now, hold };
}

/** `state` with where the band jumped to, when `target` is another place of the song than the one playing (within a bar: the same). */
export function jumpTo(state: PlayheadState, timeline: Timeline, target: number, now: number): PlayheadState {
  const pos = state.on ? playheadAt(timeline, state, now, 0) : null;
  if (pos && !pos.before && !pos.done && Math.abs(target - pos.bar - pos.phase) <= 1 + 1e-6) return { ...state, ...heldFrom(state, pos) };
  const { start: _start, ...rest } = state;
  return target > 0 ? { ...rest, start: target } : rest;
}

/** Hold: repeat the current section until released. */
export function holdSection(state: PlayheadState, now: number, timeline: Timeline): PlayheadState {
  const at = rebase(timeline, state, now);
  const s = timeline.sections[sectionOf(timeline, at.bar)];
  return { ...state, ...at, seq: nextSeq(state.seq), hold: [s.start, s.start + s.length - 1] };
}

export function releaseHold(state: PlayheadState, now: number, timeline: Timeline): PlayheadState {
  if (state.paused) return { ...state, seq: nextSeq(state.seq), hold: null };
  return { ...state, ...rebase(timeline, state, now), seq: nextSeq(state.seq), hold: null };
}

/** Past a fermata / ad lib: the next bar starts now. */
export function continuePlayhead(state: PlayheadState, now: number, timeline: Timeline): PlayheadState {
  const pos = playheadAt(timeline, state, now, 0);
  // The fermata was the last bar: past the end, the song is over.
  if (pos.waiting && pos.bar + 1 >= timeline.bars.length) return { ...state, seq: nextSeq(state.seq), hold: null, bar: timeline.bars.length, startAt: now };
  return realign({ ...state, hold: null }, pos.waiting ? pos.bar + 1 : pos.bar, now, timeline);
}

/** Another speed (rehearsals): same place, new BPM. */
export function setPlayheadSpeed(state: PlayheadState, songBpm: number, speed: number, now: number, timeline: Timeline): PlayheadState {
  const pos = playheadAt(timeline, state, now, 0);
  const bpm = Math.round(songBpm * speed * 100) / 100;
  if (pos.before) return { ...state, seq: nextSeq(state.seq), bpm, speed };
  const starts = barStarts(timeline, bpm);
  const len = starts[pos.bar + 1] - starts[pos.bar];
  return { ...state, seq: nextSeq(state.seq), bpm, speed, bar: pos.bar, startAt: now - pos.phase * len, ...heldFrom(state, pos) };
}

export function stopPlayhead(state: PlayheadState): PlayheadState {
  const { paused: _paused, ...rest } = state;
  return { ...rest, seq: nextSeq(state.seq), on: false, hold: null };
}

// ── Pause and resume from there (rehearsals, Practice) ─────────────────────

/** Playing, or paused in place: the song keeps its lit line. */
export const inPlace = (state: PlayheadState | null | undefined): boolean => !!state && (state.on || !!state.paused);

/**
 * Pause: Resume goes on from the start of the bar being played, still repeating
 * the section if it is on Hold.
 * During Resume's own count-in: back to the same place. During the first
 * count-in, or past the end: a plain stop, there is no place to keep.
 */
export function pausePlayhead(state: PlayheadState, now: number, timeline: Timeline): PlayheadState {
  const pos = playheadAt(timeline, state, now, 0);
  const off = stopPlayhead(state);
  if (pos.done || (pos.before && state.bar === 0)) return off;
  // On a later pass of a Hold the band came from its first bar: so it does after Resume (two voices, `start`).
  return { ...off, bar: pos.bar, hold: state.hold, ...heldFrom(state, pos), paused: true };
}

/** While paused, another place to resume from: the bar `at` (a bar position) is in. Hold ends unless the bar is in it. */
export function movePause(state: PlayheadState, at: number, timeline: Timeline): PlayheadState {
  if (!state.paused) return state;
  const bar = Math.min(Math.max(0, Math.floor(at + 1e-9)), timeline.bars.length - 1);
  const hold = state.hold && state.hold[0] <= bar && bar <= state.hold[1] ? state.hold : null;
  // Another bar is a jump, as Sync here is: what comes before it isn't sung (jumpTo).
  return { ...(bar === state.bar ? state : jumpTo(state, timeline, bar, 0)), seq: nextSeq(state.seq), bar, hold };
}

/** Where a paused song is: the start of its bar, whatever the clocks say. */
export function pausedPosition(timeline: Timeline, state: Pick<PlayheadState, 'bpm' | 'bar' | 'start'>): PlayheadPosition {
  return playheadAt(timeline, { bpm: state.bpm, bar: Math.min(state.bar, timeline.bars.length - 1), startAt: 0, hold: null, start: state.start }, 0);
}

/** The song can follow the tempo: a BPM and something to follow (a chart, or lyrics). */
export const canFollow = (song: TimelineSong) => !!song.bpm && song.bpm > 0 && (!!song.chart?.sections?.length || parseLyrics(song.lyrics).length > 0 || !!barsToFollow(song)?.sections?.length);
