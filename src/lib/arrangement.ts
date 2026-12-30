/**
 * Arrangements (plan docs/plans/live-v2-and-feedback.md, S3): the order the
 * band plays a song's sections in ("Verse · Chorus · Solo · Chorus"), set on
 * the song (songs.arrangement) and, for one gig, on the setlist
 * (setlist_songs.arrangement: "short version tonight").
 *
 * An arrangement lists the song's played-out sections as the chart (or the
 * lyrics) has them: entry `at` is an index in buildTimeline's sections
 * without an arrangement, with its label to find it again when the chart is
 * edited. The playhead, the lit bar, the lines and the chords all follow the
 * arranged timeline (applyArrangement), on every phone alike.
 *
 * A song played with a backing track keeps the recording's order: a file
 * can't be cut on stage, so its arrangement is not used there.
 *
 * The sections on the track (215, docs/plans/live-ready-songs.md §6, D4):
 * when the song's file is itself a cut (a short version, a medley piece),
 * songs.track_arrangement lists the sections it plays, in its order, tied
 * to that file. Live follows them and the file still plays (its order is
 * the file's own), with or without a backing track. The band's own order
 * (the gig's or the song's, or "as written") beats it: then the file
 * doesn't match what the band plays, and no file plays.
 *
 * Pure: no React.
 */
import { sectionLabel } from './songFormat';
import type { Timeline } from './playhead';
import { audioKey } from './tempoMap';

export const ARRANGEMENT_MAX = 64;

export interface ArrangementEntry {
  /** Index in the song's played-out sections (buildTimeline with no arrangement). */
  at: number;
  /** That section's label when it was picked (to find it again after an edit). */
  label: string | null;
}

/** As stored: an order, or (a gig's override) `full`: the chart as written. */
export type Arrangement = { v: 1; order: ArrangementEntry[] } | { v: 1; full: true };

/** songs.track_arrangement (215): the sections the file `audio` (tempoMap.audioKey) plays. */
export interface TrackArrangement {
  v: 1;
  audio: string;
  order: ArrangementEntry[];
}

/** The arrangement played; `track`: the track's own sections (its file plays). */
export type ResolvedArrangement = { v: 1; order: ArrangementEntry[]; track?: true };

type Section = Timeline['sections'][number];

export function parseArrangement(raw: unknown): Arrangement | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as { v?: unknown; order?: unknown; full?: unknown };
  if (r.v !== 1) return null;
  if (r.full === true) return { v: 1, full: true };
  if (!Array.isArray(r.order)) return null;
  const order: ArrangementEntry[] = [];
  for (const e of r.order) {
    if (order.length >= ARRANGEMENT_MAX) break;
    const at = (e as { at?: unknown })?.at;
    if (typeof at !== 'number' || !Number.isInteger(at) || at < 0 || at > 999) continue;
    const label = (e as { label?: unknown }).label;
    order.push({ at, label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 60) : null });
  }
  return order.length ? { v: 1, order } : null;
}

/** The sections on the track, for the file the song has now (another file, or none: null). */
export function trackArrangementFor(raw: unknown, audioUrl: string | null | undefined): { v: 1; order: ArrangementEntry[] } | null {
  if (!audioUrl || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if ((raw as { audio?: unknown }).audio !== audioKey(audioUrl)) return null;
  const a = parseArrangement(raw);
  return a && !('full' in a) ? a : null;
}

/** The track's sections to store (labels as the song has them now); none picked: null. */
export function trackArrangementOf(order: number[], sections: Section[], audioUrl: string): TrackArrangement | null {
  const a = arrangementOf(order, sections);
  return a && 'order' in a ? { v: 1, audio: audioKey(audioUrl), order: a.order } : null;
}

/**
 * The arrangement played: the gig's (as a whole) over the song's; "full"
 * (the gig's or the song's) plays the chart as written. Neither: the
 * track's sections (`track`, from trackArrangementFor), if it has any. With
 * a backing track the band follows the recording: only the track's.
 */
export function resolveArrangement(song: unknown, gig: unknown, opts: { backingTrack?: boolean; track?: unknown } = {}): ResolvedArrangement | null {
  const t = parseArrangement(opts.track);
  const track: ResolvedArrangement | null = t && !('full' in t) ? { ...t, track: true } : null;
  if (opts.backingTrack) return track;
  const g = parseArrangement(gig);
  if (g) return 'full' in g ? null : g;
  const s = parseArrangement(song);
  if (s) return 'full' in s ? null : s;
  return track;
}

/**
 * What a Live song plays, for buildTimeline: the arrangement resolved, and
 * whether its file is a cut with sections of its own (then any other order
 * is not the file's: buildTimeline marks it `arranged`, no file plays).
 */
export function liveArrangement(song: {
  arrangement?: unknown;
  setlistArrangement?: unknown;
  backingTrack?: boolean;
  trackArrangement?: unknown;
  audio?: string | null;
}): { arrangement: ResolvedArrangement | null; trackCut: boolean } {
  const track = trackArrangementFor(song.trackArrangement, song.audio);
  return {
    arrangement: resolveArrangement(song.arrangement, song.setlistArrangement, { backingTrack: song.backingTrack, track }),
    trackCut: !!track,
  };
}

/**
 * The arrangement on the sections as the chart is now: each entry by its
 * index while the label still matches, else the section with that label
 * nearest its old place, else the same place if only its number changed, else left out. Null when nothing is left, or when
 * it is just the order as written.
 */
export function arrangementOrder(raw: unknown, sections: Section[]): number[] | null {
  const a = parseArrangement(raw);
  if (!a || 'full' in a || !sections.length) return null;
  const same = (x: string | null, y: string | null) => (x ?? '').trim().toLowerCase() === (y ?? '').trim().toLowerCase();
  const kind = (l: string | null) => (l ?? '').replace(/\s*\d+$/, '');
  const order: number[] = [];
  for (const e of a.order) {
    if (e.at < sections.length && (e.label == null || same(sections[e.at].label, e.label))) {
      order.push(e.at);
      continue;
    }
    let best = -1;
    sections.forEach((s, i) => {
      if (e.label != null && same(s.label, e.label) && (best < 0 || Math.abs(i - e.at) < Math.abs(best - e.at))) best = i;
    });
    // "Verse 1" and "Verse 2" written once, as "Verse" with a repeat: the same place still plays it.
    if (best < 0 && e.at < sections.length && same(kind(sections[e.at].label), kind(e.label))) best = e.at;
    if (best >= 0) order.push(best);
  }
  if (!order.length) return null;
  if (order.length === sections.length && order.every((k, i) => k === i)) return null;
  return order;
}

/** The order to store (labels as the chart has them now); empty: none. */
export function arrangementOf(order: number[], sections: Section[]): Arrangement | null {
  const entries = order.filter((k) => k >= 0 && k < sections.length).slice(0, ARRANGEMENT_MAX);
  return entries.length ? { v: 1, order: entries.map((at) => ({ at, label: sections[at].label })) } : null;
}

/** "Verse · Chorus · Solo · Chorus", in the words the song page uses; a name the band made up stays as typed. */
export function arrangementWords(order: number[], sections: Section[], t: Parameters<typeof sectionLabel>[1]): string {
  return order.map((k) => (sections[k]?.label ? sectionLabel(sections[k].label!, t) : '—')).join(' · ');
}

/**
 * The timeline played in the arrangement's order: each section's bars, its
 * sung lines (`cues`) moved with it. A section with no lines of its own
 * borrows them from an earlier time through with the same label, as Follow
 * reads repeats. A line no section sings any more starts at -1 (in no
 * section: never lit, Sync here on it does nothing).
 */
export function applyArrangement(tl: Timeline, order: number[]): Timeline {
  const bars: Timeline['bars'] = [];
  const sections: Timeline['sections'] = [];
  const cues: Timeline['cues'] = [];
  const inSpan = (at: number, s: Section) => at >= s.start - 1e-9 && at < s.start + s.length - 1e-9;
  for (const k of order) {
    const s = tl.sections[k];
    if (!s) continue;
    const start = bars.length;
    bars.push(...tl.bars.slice(s.start, s.start + s.length));
    const length = bars.length - start;
    sections.push({ ...s, start, length });
    let own = tl.cues.filter((c) => inSpan(c.at, s));
    let from = s;
    if (!own.length && s.label) {
      // Lines of the same section sung elsewhere in the song (a chorus written once).
      const other = tl.sections.find((x) => x !== s && x.label === s.label && tl.cues.some((c) => inSpan(c.at, x)));
      if (other) {
        own = tl.cues.filter((c) => inSpan(c.at, other));
        from = other;
      }
    }
    const scale = length / Math.max(1e-9, from.length);
    for (const c of own) cues.push({ at: start + (c.at - from.start) * scale, line: c.line });
  }
  cues.sort((a, b) => a.at - b.at);
  const lines = tl.lines.map((_, i) => cues.find((c) => c.line === i)?.at ?? -1);
  return { ...tl, bars, sections, cues, lines, arranged: true };
}

/**
 * The pedal while the band plays: the start of the next section (1), or
 * back (-1) to the start of this one, or of the one before when it has just
 * begun (within a beat). Null at either end.
 */
export function sectionStep(tl: Timeline, pos: number, d: 1 | -1): number | null {
  const { sections, bars } = tl;
  if (!sections.length) return null;
  let k = sections.findIndex((s) => pos >= s.start - 1e-9 && pos < s.start + s.length - 1e-9);
  if (k < 0) k = pos < sections[0].start ? 0 : sections.length - 1;
  if (d === 1) return k + 1 < sections.length ? sections[k + 1].start : null;
  const s = sections[k];
  const beat = 1 / Math.max(1, bars[s.start]?.meter?.beats?.length ?? 4);
  if (pos - s.start > beat + 1e-9) return s.start;
  return k > 0 ? sections[k - 1].start : null;
}
