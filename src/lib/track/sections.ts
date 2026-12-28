/** A song's sections and lines on bars, from its chart and its words: where a plan starts from. */
import { arrangementOrder } from '@/lib/arrangement';
import { asSongChart } from '@/lib/ireal';
import { liveLines, validLineTiming, type LineTiming } from '@/lib/lineTiming';
import { parseLyrics } from '@/lib/lyrics';
import type { Meter } from '@/lib/meter';
import { buildTimeline } from '@/lib/playhead';
import { frontFile, playedFile, type SongDraft } from '@/lib/songDraft';
import { tapLines } from '@/lib/syncLines';
import { barLength } from './grid';
import { holdsLines, startsOf, ticksPerBeat, type PlanLine, type PlanSection } from './plan';

/** A line that is sung, or a row of chords with nothing sung after it (tapLines). */
export interface TrackLine {
  text: string;
  row: boolean;
  /** The name of its part, on its first line. */
  part?: string;
}
export function trackLines(lyrics: string): TrackLine[] {
  const names = parseLyrics(lyrics).map((s) => s.name);
  const live = liveLines(lyrics);
  let was = -1;
  return tapLines(lyrics).map((l) => {
    const section = live[l.line].section;
    const part = section !== was ? (names[section] ?? undefined) : undefined;
    was = section;
    return { text: l.text, row: l.row, ...(part ? { part } : {}) };
  });
}

const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}]/gu, '')
    .replace(/^(coda|ending)$/, 'outro');
const UNSUNG = /^(intro|instrumental|strumentale|solo|interlude|interludio|outro|finale|coda|break|tag|vamp|ending)/;

/** Bars guessed from the words: each section starts on a phrase of four, where there is room. The last takes what is left. */
export function inPhrases(bars: number[]): number[] {
  const total = bars.reduce((a, b) => a + b, 0);
  if (total < bars.length * 4) return bars;
  let end = 0;
  let from = 0;
  return bars.map((n, i) => {
    end += n;
    const most = total - (bars.length - 1 - i) * 4;
    const to = i === bars.length - 1 ? total : Math.min(Math.max(Math.round(end / 4) * 4, from + 4), most);
    const its = to - from;
    from = to;
    return its;
  });
}

/**
 * Bars from the chart (as it is played, repeats and all) or from the words; each part of the lyrics on its section, its
 * lines spread by their chords. `inFile`: the bars the file has, whatever its tempos; null with none.
 */
export function sectionsFrom(d: Pick<SongDraft, 'lyrics' | 'chart' | 'timeSignature' | 'durationSeconds'>, m: Meter, bpm: number, inFile: number | null): PlanSection[] {
  const lines = trackLines(d.lyrics);
  const written = d.lyrics.split('\n').filter((r) => r.trim() && !r.trim().startsWith('#'));
  const parts: { name: string; at: number[] }[] = [];
  lines.forEach((l, i) => {
    if (l.part || !parts.length) parts.push({ name: l.part ?? '', at: [] });
    parts[parts.length - 1].at.push(i);
  });
  // The file itself, before the length written on the song: that one can be another recording's.
  const seconds = inFile ? (inFile * barLength(bpm, m)) / 1000 : d.durationSeconds || null;
  const chart = asSongChart(d.chart);
  const played = buildTimeline({ chart, lyrics: d.lyrics, bpm: Math.round(bpm), timeSignature: d.timeSignature || null, durationSeconds: seconds });
  const out: PlanSection[] = played?.sections.length
    ? played.sections.map((s) => ({ name: s.label || 'Section', bars: s.length, lines: [] }))
    : [{ name: 'Song', bars: inFile ?? 32, lines: [] }];
  if (!chart?.sections.length) {
    // Each one rounded, they can miss the end by a bar.
    const last = out[out.length - 1];
    if (inFile) last.bars = Math.max(1, last.bars + inFile - out.reduce((n, s) => n + s.bars, 0));
    const whole = inPhrases(out.map((s) => s.bars));
    out.forEach((s, i) => (s.bars = whole[i]));
  }
  let from = 0;
  for (const part of parts) {
    let to = out.findIndex((s, i) => i >= from && !!plain(part.name) && plain(s.name) === plain(part.name));
    if (to < 0) to = out.findIndex((s, i) => i >= from && !UNSUNG.test(plain(s.name)));
    // More words than the chart has parts: a section of their own, two bars a line.
    if (to < 0) {
      out.push({ name: part.name || 'Section', bars: part.at.length * 2, lines: [] });
      to = out.length - 1;
    }
    const s = out[to];
    const chords = part.at.map((i) => (written.length === lines.length ? (written[i].match(/\[[^\]]+\]/g) ?? []).length : 0));
    const even = chords.some((n) => !n);
    const sum = even ? part.at.length : chords.reduce((a, b) => a + b, 0);
    let before = 0;
    part.at.forEach((i, q) => {
      s.lines.push({ i, t: Math.round((before / sum) * s.bars) * m.num });
      before += even ? 1 : chords[q];
    });
    if (part.name) s.name = part.name;
    from = to + 1;
  }
  return out;
}

/** The sections in the order a cut version plays them (songs.track_arrangement): what it leaves out goes, lines and all. */
export function sectionsCut(sections: PlanSection[], arrangement: unknown): { sections: PlanSection[]; skip?: number[] } {
  const order = arrangementOrder(arrangement, sections.map((s, i) => ({ label: s.name, section: i, start: 0, length: s.bars })));
  if (!order) return { sections };
  const seen = new Set<number>();
  // Played again: the same words, written once.
  const out = order.map((k) => (seen.has(k) ? { ...sections[k], lines: [] } : (seen.add(k), sections[k])));
  const skip = sections.flatMap((s, k) => (seen.has(k) ? [] : s.lines.map((l) => l.i)));
  return { sections: out, ...(skip.length ? { skip } : {}) };
}

/** Lines already timed on the song (Sync, bars per line): each on the section it falls in. Null: not of these words. */
export function sectionsWithTimes(sections: PlanSection[], timing: LineTiming | null, lyrics: string, m: Meter): PlanSection[] | null {
  const its = validLineTiming(timing, lyrics);
  if (!its) return null;
  const starts = startsOf(sections).map((b) => b * m.num);
  const out = sections.map((s) => ({ ...s, lines: [] as PlanLine[] }));
  tapLines(lyrics).forEach((l, i) => {
    const tick = its.at[l.line];
    // A line sung in the last beat before its section belongs to that section.
    const k = Math.max(0, starts.filter((s) => tick >= s - ticksPerBeat(m)).length - 1);
    out[k].lines.push({ i, t: Math.round((tick - starts[k]) * 100) / 100 });
  });
  return out;
}

/** The file its plan is made on is the one Play uses: tempo, bar 1 and lines come from the Track page alone. */
export function planLeads(d: SongDraft): boolean {
  if (!d.plan) return false;
  // On no file: the lines are its own, the recording's tempo stays.
  return !!d.plan.file && d.plan.file === frontFile(d)?.id;
}

/** Where the Track page of a song stands. */
export type TrackState = 'new' | 'otherFile' | 'otherLyrics' | 'toCheck' | 'ready';
export function trackState(d: SongDraft): { state: TrackState; left: ('tempo' | 'sections' | 'lyrics')[] } {
  const plan = d.plan;
  if (!plan) return { state: 'new', left: [] };
  if (plan.file !== (playedFile(d)?.id ?? '')) return { state: 'otherFile', left: [] };
  if (!holdsLines(plan, d.lyrics)) return { state: 'otherLyrics', left: [] };
  const sung = tapLines(d.lyrics).length > 0;
  const left = [!plan.ok.grid && 'tempo', !plan.ok.sections && 'sections', !plan.ok.lyrics && sung && 'lyrics'].filter(Boolean) as ('tempo' | 'sections' | 'lyrics')[];
  return { state: left.length ? 'toCheck' : 'ready', left };
}
