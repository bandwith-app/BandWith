/** A song's plan as the bars Live and Practice follow (playhead.buildTimeline). */
import type { LiveLine } from '@/lib/lineTiming';
import type { Meter } from '@/lib/meter';
import { parseSectionName } from '@/lib/songFormat';
import type { Timeline, TimelineBar } from '@/lib/playhead';
import type { UnrolledBar, UnrolledSection } from '@/lib/unrollChart';
import { holdsLines, lineTicks, liveTicks, planAgainst, type TimesHeld, type TrackPlan } from './plan';

/** The plan, when it is of the file the song is played with (or of none), its sections and tempo confirmed, and no newer times beside it. */
export function planPlayed(raw: unknown, audio: string | null | undefined, times: TimesHeld = {}): TrackPlan | null {
  const p = planAgainst(raw, times);
  return p && p.ok.sections && (!p.file || (p.file === audio && p.ok.grid)) ? p : null;
}

const same = (a: string | null, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
const kindOf = (name: string | null) => (name ? parseSectionName(name, { letters: true }).kind : null);
/** The same part by another name: “Verse” and “Verse 1”, never “Verse 2” and “Verse 1”. */
export const samePart = (a: string | null, b: string) => {
  const kind = kindOf(a);
  const [x, y] = [a, b].map((n) => n?.match(/\d+/)?.[0]);
  return !!kind && kind === kindOf(b) && (!x || !y || x === y);
};

/** Which section of the chart each one plays, in order; null: one the chart hasn't. */
export function chartSectionsOf(plan: TrackPlan, chart: UnrolledSection[]): (UnrolledSection | null)[] {
  let from = 0;
  return plan.sections.map((s) => {
    const kind = kindOf(s.name);
    const is = (c: UnrolledSection) => same(c.label, s.name) || (!!kind && kindOf(c.label) === kind);
    const next = chart.findIndex((c, i) => i >= from && is(c));
    if (next >= 0) {
      from = next + 1;
      return chart[next];
    }
    // Played once more than it is written.
    return [...chart].reverse().find(is) ?? null;
  });
}

type Followed = Pick<Timeline, 'bars' | 'sections' | 'cues' | 'lines' | 'timedLines'>;

/**
 * Bars and sections as they are on the Track page; the chart's own cells where it has the section. The lines light only
 * once somebody confirmed them: before, only the section is followed. Null: the plan says nothing of this song.
 */
export function planTimeline(plan: TrackPlan, lyrics: string, lines: LiveLine[], played: UnrolledBar[], chart: UnrolledSection[], meter: Meter): Followed | null {
  if (!holdsLines(plan, lyrics)) return null;
  const cells = played.length ? chartSectionsOf(plan, chart) : null;
  // A chart that is another song's shape is followed as it is written.
  if (cells && cells.filter(Boolean).length * 2 < cells.length) return null;

  const bars: TimelineBar[] = [];
  const sections: Timeline['sections'] = [];
  plan.sections.forEach((s, k) => {
    const cell = cells?.[k];
    const start = bars.length;
    for (let j = 0; j < s.bars; j++) {
      const b = cell ? played[cell.start + (j % cell.length)] : null;
      bars.push(
        b
          ? { section: b.section, bar: b.bar, ...(b.part ? { part: b.part } : {}), label: s.name, meter, chords: b.chords }
          : { section: cells ? -1 : k, bar: j, label: s.name, meter },
      );
    }
    sections.push({ label: s.name, section: cell ? cell.section : cells ? -1 : k, start, length: s.bars });
  });

  const its = lineTicks(plan, meter);
  const ticks = its.length ? liveTicks(plan, lyrics, meter) : [];
  /** Bars; a line this file doesn't play: past the end, and never lit. */
  const at = ticks.map((tick) => (tick == null ? bars.length : Math.max(0, tick) / meter.num));
  // The section of each line: the one it is written in, also when it comes in a beat before.
  const owner = at.map((x, line) => {
    if (ticks[line] == null) return -1;
    const near = its.reduce((a, b) => (Math.abs(b.tick / meter.num - x) < Math.abs(a.tick / meter.num - x) ? b : a));
    return near.k;
  });
  const cues = at.flatMap((x, line) => (ticks[line] == null ? [] : [{ at: x, line }]));
  const own = sections.map((_, k) => owner.flatMap((o, line) => (o === k ? [line] : [])));
  sections.forEach((s, k) => {
    // A chorus written once and sung again: the same lines, as far in.
    const before = (is: (label: string | null) => boolean) => sections.reduce((last, x, j) => (j < k && own[j].length > 0 && is(x.label ?? null) ? j : last), -1);
    let from = own[k].length ? k : before((label) => same(label, s.label ?? ''));
    if (from < 0) from = before((label) => samePart(label, s.label ?? ''));
    if (!played.length) s.lyric = from >= 0 ? lines[own[from][0]].section : null;
    if (from >= 0 && from !== k) own[from].forEach((line) => at[line] - sections[from].start < s.length && cues.push({ at: at[line] - sections[from].start + s.start, line }));
  });
  cues.sort((a, b) => a.at - b.at);
  return { bars, sections, lines: at, cues: plan.ok.lyrics ? cues : [], timedLines: lines.length > 0 };
}
