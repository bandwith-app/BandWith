import React from 'react';
import { MAX_BPM } from '@/lib/tempo';
import type { FoundTempo, Known } from '@/lib/tempoFinder/find';
import { findIn, type NotHeard } from '@/lib/tempoFinder/listen';
import { sameBpm, sameTime, scaledTime, startsAsSaid, tempoLines, type RecordingTime } from '@/lib/songClock';
import { type SongClock } from './useSongClock';
import type { SongSound } from './useSongSound';

/** One way the recording can be counted. */
export interface Choice {
  bpm: number;
  /** Its beats, bar 1 and changes; asked for when it is played or used. */
  time: () => Promise<RecordingTime>;
}
export type Finding =
  | { is: 'idle' }
  | { is: 'finding'; part: number }
  | { is: 'failed'; why: NotHeard }
  /** `now`: what the song has already, shown beside them. */
  | { is: 'choose'; choices: Choice[]; now: boolean; sure: boolean }
  /** Written on the song (saved with it). `countIn`: beats counted in the recording. */
  | { is: 'found'; countIn: number; bar1Sure: boolean };

const rounded = (time: RecordingTime): RecordingTime => startsAsSaid({ ...time, bar1: time.bar1 == null ? null : Math.round(time.bar1) });

/** The song's number and its first line are one. */
const startsAt = (time: RecordingTime, or: number) => tempoLines(time.segments, time.bar1 ?? 0)[0]?.bpm ?? or;

/** "Find the tempo": from the recording to its BPM, bar 1 and changes. What the song has is never replaced without asking. */
export function useFindTempo(clock: SongClock, sound: SongSound) {
  const [state, setState] = React.useState<Finding>({ is: 'idle' });
  const run = React.useRef<AbortController | null>(null);
  const heardBar1 = React.useRef({ countIn: 0, bar1Sure: false });
  const cancel = React.useCallback(() => {
    run.current?.abort();
    run.current = null;
    setState({ is: 'idle' });
  }, []);
  const id = typeof clock.source === 'string' ? clock.source : clock.source ? `${clock.source.name}:${clock.source.size}` : null;
  React.useEffect(() => cancel, [id, cancel]);

  // The song may have been typed on while it listened.
  const latest = React.useRef(clock);
  latest.current = clock;
  const { meter } = clock;
  // A song with no time signature of its own counts every written note (meter.ts): the recording is heard in beats.
  const notes = meter.perTick && meter.den > 4 ? (meter.compound ? 3 : meter.den / 4) : 1;

  const find = async () => {
    cancel();
    sound.stop();
    const stop = (run.current = new AbortController());
    const live = () => run.current === stop;
    setState({ is: 'finding', part: 0 });
    const heard = await sound.open();
    if (!live()) return;
    if (!heard) return cancel(); // `sound.why` says why.
    const known: Known = { time: meter.time, bpm: clock.bpm ? clock.bpm / notes : null };
    let found: FoundTempo | null;
    try {
      found = await findIn(heard, { known, signal: stop.signal, onPart: (part) => live() && setState({ is: 'finding', part }) });
    } catch {
      if (live()) setState({ is: 'failed', why: 'unreadable' });
      return;
    }
    if (!live()) return;
    if (!found) return setState({ is: 'failed', why: 'quiet' });
    const first = found;
    heardBar1.current = { countIn: first.bar1.countIn, bar1Sure: first.bar1.sure };
    const timeOfFound = (f: FoundTempo): RecordingTime => {
      const time = { segments: f.segments, source: 'audio' as const, bar1: f.bar1.ms };
      // A tempo of its that can't be counted in those notes: the song's own, all through, never another count.
      return rounded(scaledTime(time, notes) ?? { ...time, segments: [{ at: f.segments[0].at, bpm: f.bpm * notes }] });
    };
    const choice = (bpm: number): Choice => {
      let time: Promise<RecordingTime> | null = null;
      return {
        bpm: Math.round(bpm * notes),
        time: () =>
          (time ??= (async () => {
            if (bpm === first.bpm) return timeOfFound(first);
            // Asked in the finder's own count: `bpm` is the tempo it starts with, maybe not the one most of it goes at.
            const by = bpm / first.bpm;
            const its = (first.heard ?? first.bpm) * by;
            const again = await findIn(heard, { known: { time: meter.time, bpm: its } }).catch(() => null);
            // Heard so, and from its start: a few BPM off the button is the finder hearing it better, now that it knows.
            if (again && sameBpm(again.heard ?? again.bpm, its) && Math.abs(again.bpm / bpm - 1) < 0.05) return timeOfFound(again);
            // Not heard that way: the beats there are, counted so.
            const time = { segments: first.segments, source: 'audio' as const, bar1: first.bar1.ms };
            return rounded(scaledTime(time, by * notes) ?? { ...time, segments: [{ at: 0, bpm: bpm * notes }] });
          })()),
      };
    };
    const choices = [first.bpm, ...(first.sure ? [] : first.others)].filter((b) => b * notes <= MAX_BPM || b === first.bpm).slice(0, 3).map(choice);
    const time = timeOfFound(first);
    const nowClock = latest.current;
    const bare = !nowClock.time.segments.length && nowClock.time.bar1 == null;
    const same = nowClock.bpm != null && Math.abs(nowClock.bpm - choices[0].bpm) <= 1;
    const asIs = sameTime(nowClock.time, time) && same;
    // Nothing there yet, or the BPM it has already: bar 1 and the changes are only added to it.
    if (first.sure && (asIs || (bare && (same || nowClock.bpm == null)))) {
      if (!asIs) latest.current.use(nowClock.bpm ?? startsAt(time, choices[0].bpm), time);
      return setState({ is: 'found', ...heardBar1.current });
    }
    setState({ is: 'choose', choices, now: nowClock.bpm != null || !bare, sure: first.sure });
  };

  const pick = async (choice: Choice) => {
    const time = await choice.time();
    sound.stop();
    clock.use(startsAt(time, choice.bpm), time);
    setState({ is: 'found', ...heardBar1.current });
  };

  return { state, find: () => void find(), cancel, pick: (c: Choice) => void pick(c) };
}
