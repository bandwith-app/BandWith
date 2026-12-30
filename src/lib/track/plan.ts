/**
 * Track (songs.track_plan, 360): a song on bars. Its tempo, where bar 1 is, its sections and the lines of its lyrics,
 * all said the way a band says them: a bar and a beat. The file's own milliseconds stay in here.
 *
 * Made on the file the song is played with (its backing track, or its recording), or on no file at all: then only the
 * bars, the sections and the lines, at the song's own tempo.
 *
 * Bars, sections and lines are a reference: they never start, stop or change a sound.
 */
import { asSongChart } from '@/lib/ireal';
import { audioKey, msForBeats, type TempoSegment } from '@/lib/tempoMap';
import { asOver, liveLines, lyricsHash, type LineTiming } from '@/lib/lineTiming';
import { beatOfTick, songMeter, tickMs, type Meter } from '@/lib/meter';
import { msOfTicks, tapLines, ticksOfMs, timingFromTaps, type TapClock } from '@/lib/syncLines';
import { scaledTime, tempoLines } from '@/lib/songClock';
import { foldSemitones, parseKey } from '@/lib/transpose';
import type { TranslateVars } from '@/lib/i18n';

type T = (key: string, vars?: TranslateVars) => string;

/** A line of the lyrics (tapLines order). `t`: ticks from its section's first beat (4/4: quarters); before it, a pickup. */
export interface PlanLine {
  i: number;
  t: number;
}
export interface PlanSection {
  name: string;
  bars: number;
  lines: PlanLine[];
}
/** none: no clear beat in the file. click: its own click. audio: found in it. file: a click track or MIDI file made with it. song: the song's BPM. hand: set by ear. */
export type TempoFrom = 'none' | 'click' | 'audio' | 'file' | 'song' | 'hand';

export interface TrackPlan {
  v: 1;
  /** The file it is made on, as it is stored; '' with none. */
  file: string;
  bpm: number;
  segments: TempoSegment[];
  /** Where each tempo starts, ms: there once the changes are on bars. */
  marks?: number[];
  /** Where bar 1 is in the file, ms. */
  bar1: number;
  from: TempoFrom;
  /** What somebody has listened to and confirmed. */
  ok: { grid: boolean; sections: boolean; lyrics: boolean };
  sections: PlanSection[];
  /** Lines (tapLines order) of the parts this file doesn't play: a cut version. */
  skip?: number[];
  /** Two voices at once: a line that stays lit under the next one, and for how many ticks (lineTiming.over: liveLines order). */
  over?: [number, number][];
  /** The key the file is in, once somebody has chosen it ('' until then: nothing is transposed). */
  key: string;
  /** What the song's columns held when this was saved: newer ones are never written over (madeOf). */
  made?: Made;
  /** Lines a tap has placed (tapLines order), and the parts named by ear: no longer a guess. */
  tapped?: number[];
  partsTapped?: boolean;
  /** How loud, 0 to 1. */
  track: number;
  click: number;
  /** Said by whoever made it: the file's own drums play before bar 1. The count-in over it makes no click. */
  drums?: boolean;
}

type Timed = Pick<TrackPlan, 'segments' | 'bar1' | 'bpm' | 'marks'>;

/** A stored value, if it is a plan (anything else: null). */
export function asPlan(raw: unknown): TrackPlan | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Partial<TrackPlan>;
  if (p.v !== 1 || typeof p.file !== 'string' || !(typeof p.bpm === 'number' && p.bpm > 0)) return null;
  if (!Array.isArray(p.segments) || !Array.isArray(p.sections) || !p.ok || typeof p.ok !== 'object') return null;
  if (!p.sections.length || !p.sections.every((s) => s && typeof s.name === 'string' && Number.isInteger(s.bars) && s.bars > 0 && Array.isArray(s.lines))) return null;
  return p as TrackPlan;
}
export const planOf = (song: unknown): TrackPlan | null => asPlan((song as { track_plan?: unknown } | null)?.track_plan);

// ── Whose times are the newest ──

/** A song's times, by the database's names or the live pack's; undefined: not read here. */
export interface TimesHeld {
  tempo_map?: unknown;
  first_downbeat_ms?: number | null;
  line_timing?: unknown;
  tempoMap?: unknown;
  firstDownbeatMs?: number | null;
  lineTiming?: unknown;
}
/** What planColumns reads of a song. Its own shape: services/songs would bring the whole app into the tools' types. */
export interface PlanSong extends TimesHeld {
  audio_url?: string | null;
  time_signature?: string | null;
  chord_chart?: unknown;
  lyrics?: string | null;
}
export interface Made {
  bar1: number | null;
  /** '' none. */
  lines: string;
  tempo?: string;
}
const tempoPrint = (map: unknown) => JSON.stringify(((map as { segments?: TempoSegment[] } | null)?.segments ?? []).map((s) => [Math.round(s.at), Math.round(s.bpm * 100)]));
const linesPrint = (timing: unknown) => {
  const t = timing as Partial<LineTiming> | null | undefined;
  return t?.at ? lyricsHash(JSON.stringify([t.hash, t.mode, t.at.map((x) => Math.round(x * 100))])) : '';
};
/**
 * The song has times the plan was not saved with: someone set them elsewhere (an older app, a .lrc, a suggestion).
 * Bar 1 and lines not there at all say nothing: a copy of the song may not carry them.
 */
export function planStale(plan: Pick<TrackPlan, 'file' | 'made'>, song: TimesHeld): boolean {
  const made = plan.made;
  if (!made) return false;
  const lines = linesPrint(song.line_timing ?? song.lineTiming);
  if (lines && lines !== made.lines) return true;
  // On no file, bar 1 and the tempo are the recording's own.
  if (!plan.file) return false;
  const bar1 = song.first_downbeat_ms ?? song.firstDownbeatMs;
  if (typeof bar1 === 'number' && made.bar1 != null && Math.abs(bar1 - made.bar1) > 1) return true;
  const map = song.tempo_map ?? song.tempoMap;
  return !!map && !!made.tempo && tempoPrint(map) !== made.tempo;
}
/** The stored plan as far as it can be trusted beside the song's times: a stale one is all to be checked again. */
export function planAgainst(raw: unknown, song: TimesHeld): TrackPlan | null {
  const p = asPlan(raw);
  return p && planStale(p, song) ? { ...p, ok: { grid: false, sections: false, lyrics: false } } : p;
}

/**
 * The file played is this one, something comes before its bar 1 (confirmed by ear) and it was said to be drums. No
 * app can tell drums from other sounds: it is only ever said by a person.
 */
export function drumsBeforeBar1(raw: unknown, audio: string | null | undefined, times: TimesHeld = {}): boolean {
  const p = planAgainst(raw, times);
  return !!p && p.drums === true && !!audio && p.file === audio && p.ok.grid && p.bar1 > 0;
}

/**
 * The file and the place in it, when its own drums play before bar 1; else null. The phone that plays it says this
 * once it holds it ready, and the others go silent only on the same words.
 */
export function drumsToken(raw: unknown, audio: string | null | undefined, times: TimesHeld = {}): string | null {
  return drumsBeforeBar1(raw, audio, times) ? `${audio}|${planAgainst(raw, times)!.bar1}` : null;
}

export const meterFor = (song: { timeSignature?: string | null; chart?: unknown }): Meter => songMeter({ timeSignature: song.timeSignature || null, chart: asSongChart(song.chart) });

export const clockOf = (p: Pick<TrackPlan, 'bpm' | 'bar1' | 'segments'>, meter: Meter): TapClock => ({
  bpm: p.bpm,
  meter,
  firstDownbeatMs: p.bar1 || 0.001,
  tempo: p.segments.length ? { segments: p.segments } : null,
});

/** Ticks in one beat of the BPM (4/4: 1; 6/8, the dotted quarter: 3). */
export const ticksPerBeat = (m: Meter) => Math.round(60000 / 120 / tickMs(m, 120)) || 1;

// ── Tempos, as a musician reads them: from which bar, how fast ──

export interface Tempo {
  /** Bars before it (0: from bar 1). */
  bar: number;
  bpm: number;
  /** Only shown beside the bar. */
  ms: number;
  tick: number;
  /** What the bars follow inside it: people playing move a little. */
  segs: TempoSegment[];
}

export function temposOf(p: Timed, m: Meter): Tempo[] {
  const segments = p.segments.length ? p.segments : [{ at: p.bar1, bpm: p.bpm }];
  const clock = clockOf({ ...p, segments }, m);
  const marks = p.marks?.length ? [p.bar1, ...marksAfter(p)] : tempoLines(segments, p.bar1).map((l) => l.at);
  const from = marks.length ? marks : [p.bar1];
  return from.map((start, i) => {
    const next = from[i + 1];
    const segs = segments.filter((s) => (i === 0 || s.at >= start - 0.5) && s.at < (next ?? Infinity) - 0.5);
    const ms = i ? start : p.bar1;
    const tick = i ? ticksOfMs(ms, clock) : 0;
    // Inside a bar: that bar (half a tick early is the next one's start).
    return { bar: i ? Math.floor((tick + 0.5) / m.num) : 0, bpm: averageBpm(segs, ms, next) ?? p.bpm, ms, tick, segs };
  });
}

/** One tempo: as it is. Many small ones (people playing): their average. */
function averageBpm(all: TempoSegment[], from: number, next: number | undefined): number | null {
  // What is over before it starts (the 1 moved past a change) is no part of it.
  const segs = all.filter((_, k) => (all[k + 1]?.at ?? Infinity) > from + 0.5);
  if (segs.length < 2) return segs[0]?.bpm ?? null;
  const long = segs.map((s, k) => Math.max(1, (segs[k + 1]?.at ?? next ?? s.at + 30_000) - Math.max(s.at, from)));
  return segs.reduce((n, s, k) => n + s.bpm * long[k], 0) / long.reduce((a, b) => a + b, 0);
}

/** The changes after bar 1. One the 1 was moved past is kept in `marks`, not read: it is one again when the 1 goes back. */
const marksAfter = (p: Timed) => p.marks!.slice(1).filter((x) => x > p.bar1 + 0.5);

/** The changes the 1 was moved past. */
export const marksBefore = (p: Timed) => p.marks?.slice(1).filter((x) => x <= p.bar1 + 0.5) ?? [];

/**
 * Bar 1 one beat on (1) or back (-1), along the tempo as the file has it there, so one step undoes the other. Uneven bars
 * (5/8, 7/8) have beats of two lengths: a step is one tick, and every place is reached.
 */
export function bar1Step(p: Timed, m: Meter, way: -1 | 1): number {
  const segments = p.segments.length ? p.segments : [{ at: p.bar1, bpm: p.bpm }];
  const ticks = new Set(m.beats).size > 1 ? 1 : ticksPerBeat(m);
  let left = (ticks * tickMs(m, p.bpm)) / (60000 / p.bpm);
  let to: number;
  if (way > 0) to = msForBeats(segments, p.bar1, left);
  else {
    let s = segments.length - 1;
    while (s > 0 && segments[s].at >= p.bar1) s--;
    let t = p.bar1;
    for (; s > 0 && left > (t - segments[s].at) / (60000 / segments[s].bpm) + 1e-9; s--) {
      left -= (t - segments[s].at) / (60000 / segments[s].bpm);
      t = segments[s].at;
    }
    to = t - left * (60000 / segments[s].bpm);
  }
  // Without the dust of the sums, so that back is where it was.
  return Math.round(to * 1e6) / 1e6;
}

/** Back to the file's own time. Every tempo keeps its bar: one that is moved, or counted faster, takes the ones after it along. */
export function withTempos(tempos: Tempo[], bar1: number, m: Meter, passed: number[] = []): Pick<TrackPlan, 'bpm' | 'segments' | 'marks'> {
  const segments: TempoSegment[] = [];
  const marks: number[] = [];
  tempos.forEach((t, i) => {
    const at = i ? msOfTicks(t.tick, clockOf({ bpm: tempos[0].bpm, bar1, segments }, m)) : bar1;
    const by = at - t.ms;
    while (i && segments.length > 1 && segments[segments.length - 1].at >= at - 0.5) segments.pop();
    marks.push(at);
    if (!t.segs.length) segments.push({ at, bpm: t.bpm });
    else t.segs.forEach((s, k) => segments.push({ at: k ? s.at + by : i ? at : Math.min(at, s.at + by), bpm: s.bpm }));
  });
  // The changes before the 1 are not among the tempos: they stay, for when the 1 goes back.
  marks.splice(1, 0, ...passed);
  return { bpm: tempos[0].bpm, segments, marks };
}

/** How many times the tempo changes. */
export const changesIn = (p: Timed) => (p.marks?.length ? marksAfter(p).length : Math.max(0, tempoLines(p.segments, p.bar1).length - 1));

/** The song's BPM written by hand: the same tempo counted half or double, or the only one there is with no file. Null: another tempo than the file's. */
export function planWithBpm(p: TrackPlan, bpm: number): TrackPlan | null {
  if (!p.file) return { ...p, bpm, segments: [{ at: 0, bpm }], marks: undefined, from: 'song' };
  if (Math.abs(p.bpm - bpm) <= Math.max(1, p.bpm * 0.018)) return p;
  const by = [0.5, 2].find((f) => Math.abs(bpm / p.bpm / f - 1) < 0.02);
  const time = by ? scaledTime({ segments: p.segments, bar1: p.bar1, source: 'audio' }, by) : null;
  return time ? { ...p, bpm: p.bpm * by!, segments: time.segments } : null;
}

/** Another time signature: the bars stay as many, each line on the same bar. To be checked again. */
export function planWithMeter(p: TrackPlan, was: Meter, now: Meter): TrackPlan {
  if (was.time === now.time) return p;
  const at = (t: number) => {
    const bar = Math.floor(t / was.num);
    return bar * now.num + Math.min(now.num - 1, t - bar * was.num);
  };
  return { ...p, sections: p.sections.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, t: at(l.t) })) })), ok: { grid: !p.file && p.ok.grid, sections: false, lyrics: false } };
}

// ── Places ──

/** Bars before each section. */
export function startsOf(sections: PlanSection[]): number[] {
  let at = 0;
  return sections.map((s) => {
    const start = at;
    at += s.bars;
    return start;
  });
}
export const barsOf = (sections: PlanSection[]) => sections.reduce((n, s) => n + s.bars, 0);
/** How many bars the file holds, from bar 1 to its end. */
export const barsIn = (p: Pick<TrackPlan, 'bpm' | 'bar1' | 'segments'>, ms: number, m: Meter) => Math.max(1, Math.round(ticksOfMs(ms, clockOf(p, m)) / m.num));

/** The bar and the counted beat of a tick; null before bar 1. */
export function placeOf(tick: number, m: Meter): { bar: number; beat: number } | null {
  const at = tick < 0 && tick > -0.25 ? 0 : tick;
  if (at < 0) return null;
  const bar = Math.floor(at / m.num + 1e-6);
  return { bar: bar + 1, beat: beatOfTick(m, Math.floor(at - bar * m.num + 1e-6)).beat + 1 };
}
/** "Bar 12, beat 3"; on the first beat, "Bar 12"; "Before bar 1". */
export function placeText(tick: number, m: Meter, t: T): string {
  const p = placeOf(tick, m);
  if (!p) return t('Before bar 1');
  return p.beat === 1 ? t('Bar {n}', { n: p.bar }) : t('Bar {n}, beat {beat}', { n: p.bar, beat: p.beat });
}

/** Whole, or with a decimal when it isn't. */
export const bpmNumber = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1));
/** The note the BPM counts, where it isn't the quarter of a plain bar. */
export const beatNote = (m: Meter): '♩' | '♩.' | '♪' | null => (m.den <= 4 ? null : m.perTick ? '♪' : m.compound ? '♩.' : '♩');
/** "92 BPM"; in 6/8, "♩. = 60". */
export const tempoLabel = (bpm: number, m: Meter) => {
  const note = beatNote(m);
  return note ? `${note} = ${bpmNumber(bpm)}` : `${bpmNumber(bpm)} BPM`;
};

// ── How loud, in dB ──

/** Below this it is off. */
export const DB_MIN = -30;
export const dbOf = (level: number) => (level <= 0 ? DB_MIN : Math.max(DB_MIN, Math.round(20 * Math.log10(level))));
export const levelOf = (db: number) => (db <= DB_MIN ? 0 : Math.min(1, 10 ** (db / 20)));
/** The click starts a little under the track. */
export const CLICK_LEVEL = levelOf(-2);

// ── Lines ──

/** Every line on the bars, in order: `k`, its section; `tick`, from bar 1. */
export function lineTicks(p: Pick<TrackPlan, 'sections'>, m: Meter): { i: number; k: number; tick: number }[] {
  const starts = startsOf(p.sections);
  return p.sections.flatMap((s, k) => s.lines.map((l) => ({ i: l.i, k, tick: starts[k] * m.num + l.t }))).sort((a, b) => a.i - b.i);
}
export const linesIn = (p: Pick<TrackPlan, 'sections' | 'skip'>) => p.sections.reduce((n, s) => n + s.lines.length, p.skip?.length ?? 0);
/** It still has a place for every line of these lyrics. */
export const holdsLines = (p: Pick<TrackPlan, 'sections' | 'skip'>, lyrics: string | null | undefined) => linesIn(p) === tapLines(lyrics).length;

/** Its lines as Live and Practice read them (songs.line_timing). */
export function timingOf(p: TrackPlan, lyrics: string, m: Meter): LineTiming | null {
  const at = lineTicks(p, m);
  // A cut version has no times for the lines it skips: an app from before estimates them all.
  if (!at.length || p.skip?.length || !holdsLines(p, lyrics)) return null;
  const clock = clockOf(p, m);
  const timing = timingFromTaps(lyrics, at.map((l) => msOfTicks(l.tick, clock)), clock);
  const over = asOver(p.over, timing?.at.length ?? 0);
  return timing && over.length ? { ...timing, over } : timing;
}

/** Where each line of Live (liveLines order) starts, in ticks from bar 1; null: a line this file doesn't play. */
export function liveTicks(p: TrackPlan, lyrics: string, m: Meter): (number | null)[] {
  const placed = new Map(lineTicks(p, m).map((l) => [l.i, l.tick]));
  const taps = tapLines(lyrics);
  // A row of chords starts with the line sung under it, the next one tapped.
  return liveLines(lyrics).map((_, line) => placed.get(taps.findIndex((x) => x.line >= line)) ?? null);
}

/** Semitones from the file's key to the one the song is played in (0: the same, or not known). */
export function shiftFor(trackKey: string, songKey: string | null | undefined): number {
  const from = parseKey(trackKey);
  const to = parseKey(songKey);
  return from && to ? foldSemitones(to.pc - from.pc) : 0;
}

// ── Saving ──

/**
 * Bar 1 as the song keeps it, a whole ms. A change on it, or less than half a ms after it, is the tempo from bar 1 (the list says
 * so): saved at or past the change, so the count-in says the same.
 */
function savedBar1(p: Pick<TrackPlan, 'bar1' | 'segments'>): number {
  const on = p.segments.find((s) => s.at > Math.round(p.bar1) && s.at <= p.bar1 + 0.5);
  return on ? Math.ceil(on.at) : Math.round(p.bar1);
}

/**
 * What goes with the song's one Save: the plan (its `file` already the stored one) and, when that file is the one in front,
 * the tempo map, bar 1 and the lines an app from before follows. Only what somebody confirmed is written: nothing before
 * the tempo, no lines before the lyrics, and nothing over times set elsewhere since (planStale).
 */
export function planColumns(base: PlanSong, changes: object, plan: TrackPlan): Record<string, unknown> {
  const next = { ...base, ...changes } as PlanSong;
  if (planStale(plan, base as TimesHeld)) return { track_plan: plan };
  // Made on a file that isn't the one in front (or not the song's any more): kept, and said on the Track page.
  if (plan.file && plan.file !== next.audio_url) return { track_plan: plan };
  if (plan.file && !plan.ok.grid) return { track_plan: plan };
  const m = songMeter({ timeSignature: next.time_signature, chart: asSongChart(next.chord_chart) });
  const lyrics = next.lyrics ?? '';
  // New words the plan has no places for: the times the song has follow them on their own (lineTimingCarry).
  const its = plan.ok.lyrics && holdsLines(plan, lyrics);
  const timed = its ? timingOf(plan, lyrics, m) : null;
  const timing = timed && timed.hash === lyricsHash(lyrics) ? timed : null;
  const audio = plan.file ? audioKey(plan.file) : '';
  const more: Partial<LineTiming> = plan.file ? { audio } : timing ? { mode: 'bars', bars: barsPerLine(plan, timing.at, m) } : {};
  // A cut version has no times for the lines it skips: the whole song's would fall wrong on it.
  const lines = timing ? { line_timing: { ...timing, ...more } } : its && plan.skip?.length ? { line_timing: null } : {};
  const times: Record<string, unknown> = { ...lines };
  if (plan.file) {
    times.tempo_map = { v: 1, audio, source: plan.from === 'click' || plan.from === 'file' ? 'click' : plan.from === 'audio' ? 'audio' : 'tap', segments: plan.segments };
    times.first_downbeat_ms = savedBar1(plan);
    if (plan.ok.sections && (base as { track_arrangement?: unknown }).track_arrangement) times.track_arrangement = null;
  }
  const after = { ...next, ...times } as TimesHeld;
  const made: Made = {
    bar1: plan.file ? savedBar1(plan) : null,
    lines: linesPrint(after.line_timing),
    ...(plan.file ? { tempo: tempoPrint(times.tempo_map) } : {}),
  };
  return { track_plan: { ...plan, made }, ...times };
}

/**
 * The same lines at the same instants on other sections (a bar more, a part split in two). Null: one of them has no
 * place left, and somebody has to look again.
 */
export function linesStay(before: PlanSection[], after: PlanSection[], m: Meter): PlanSection[] | null {
  const starts = startsOf(after).map((b) => b * m.num);
  const end = barsOf(after) * m.num;
  const out = after.map((s) => ({ ...s, lines: [] as PlanLine[] }));
  for (const { i, tick } of lineTicks({ sections: before }, m)) {
    if (tick >= end) return null;
    // A line sung in the last beat before its section belongs to that section.
    const k = Math.max(0, starts.filter((s) => tick >= s - ticksPerBeat(m)).length - 1);
    out[k].lines.push({ i, t: Math.round((tick - starts[k]) * 100) / 100 });
  }
  return out;
}

/** Bars from each line to the next; the last one's, to the end of the song. */
function barsPerLine(plan: TrackPlan, at: number[], m: Meter): number[] {
  const end = barsOf(plan.sections) * m.num;
  return at.map((x, i) => Math.max(0, Math.round((((at[i + 1] ?? end) - x) / m.num) * 100) / 100));
}
