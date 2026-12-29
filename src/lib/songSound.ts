/**
 * A song's recording heard with a click on its beats, and its start as Live plays it: the count, the
 * recording, the first bars. The song editor's Listen and Hear it.
 *
 * The plans are pure; `playSong` sounds them on the app's one audio context, unlocked by the tap that
 * starts it (iOS), the click laid a little ahead as it goes, so a long song has it to the end.
 */
import { countInPlan } from './countIn';
import { audioContext, playClick, unlockAudio } from './liveAudio';
import { playThroughSilentSwitch } from './playbackSession';
import { tickMs, type Meter } from './meter';
import { planPlay, type PlaySong } from './playSequence';
import { bpmAt, msForBeats, type TempoSegment } from './tempoMap';

export interface Beat {
  /** ms */
  at: number;
  /** The first of its bar. */
  bar: boolean;
}

export interface SongBeats {
  /** The recording's tempo; none: `bpm` all through. */
  segments: readonly TempoSegment[];
  bpm: number | null;
  meter: Meter;
  /** ms into the file; null: its start. */
  bar1: number | null;
}

/** How many of the BPM's beats each counted beat lasts: 1 in 4/4 and 6/8, 1 1 1.5 in 7/8. */
const beatsOf = (meter: Meter): number[] => meter.beats.map((ticks) => (ticks * tickMs(meter, 60)) / 1000);

/** The beats as they are counted, over the whole recording up to `until`: from bar 1 on, and back from it to the start. */
export function songBeats({ segments, bpm, meter, bar1 }: SongBeats, until: number): Beat[] {
  const segs = segments.length ? [...segments] : bpm && bpm > 0 ? [{ at: 0, bpm }] : [];
  if (!segs.length) return [];
  const one = Math.max(0, bar1 ?? 0);
  const lengths = beatsOf(meter);
  const before: Beat[] = [];
  let t = one;
  for (let i = lengths.length - 1; before.length < 5000; i = i ? i - 1 : lengths.length - 1) {
    // Backwards at the tempo just before it.
    t -= (lengths[i] * 60000) / (bpmAt(segs, t - 1) ?? segs[0].bpm);
    if (t < 0) break;
    before.push({ at: t, bar: i === 0 });
  }
  const after: Beat[] = [];
  let beats = 0;
  for (let i = 0; after.length < 20000; i = (i + 1) % lengths.length) {
    const at = msForBeats(segs, one, beats);
    if (at > until) break;
    after.push({ at, bar: i === 0 });
    beats += lengths[i];
  }
  return [...before.reverse(), ...after];
}

/** What is heard, on a clock of its own (0: now). */
export interface SoundPlan {
  clicks: Beat[];
  /** When position 0 of the recording plays (before 0: it is joined on the way); null: no recording. */
  fileAt: number | null;
  /** When bar 1 starts. */
  bar1At: number;
  until: number;
}

/** The recording from `from` ms into it, with its click. */
export function listenPlan(beats: SongBeats, from: number, duration: number): SoundPlan {
  return {
    clicks: songBeats(beats, duration)
      .filter((b) => b.at >= from - 5)
      .map((b) => ({ ...b, at: b.at - from })),
    fileAt: -from,
    bar1At: (beats.bar1 ?? 0) - from,
    until: duration - from,
  };
}

/** Bars played after the count. */
const FIRST_BARS = 4;

/**
 * The start exactly as Live gives it (playSequence.planPlay): the count-in, the track where the song has one, bar 1
 * where it falls. The click goes on over the first bars, so the ear hears whether it is in the right place.
 */
export function startPlan(song: Omit<PlaySong, 'id' | 'fileFromTop'>, beats: SongBeats): SoundPlan {
  const plan = planPlay({ from: 'editor', song: { ...song, id: null, fileFromTop: true }, now: 0 });
  // The one is bar 1's own click.
  const counts = plan.countIn.on ? countInPlan(plan.countIn).events.map((e) => ({ at: plan.countIn.startAt + e.at, bar: e.go || e.downbeat })).filter((e) => e.at < plan.bar1At - 1) : [];
  const zero = plan.audio?.zeroAt ?? null;
  // The leader's moment for slow phones (COUNTIN_LEAD_MS) isn't waited for here.
  const first = Math.min(counts[0]?.at ?? Infinity, plan.bar1At, zero != null ? Math.max(0, zero) : Infinity);
  const inFile = songBeats({ ...beats, bar1: beats.bar1 ?? 0 }, (beats.bar1 ?? 0) + 60_000);
  const one = inFile.findIndex((b) => b.at >= (beats.bar1 ?? 0) - 1);
  const bars = inFile.slice(one).filter((_, i) => i <= FIRST_BARS * beats.meter.beats.length);
  const end = bars.length ? bars[bars.length - 1].at - (beats.bar1 ?? 0) : 8000;
  return {
    clicks: [...counts, ...bars.slice(0, -1).map((b) => ({ ...b, at: plan.bar1At + b.at - (beats.bar1 ?? 0) }))].map((b) => ({ ...b, at: b.at - first })),
    fileAt: zero == null ? null : zero - first,
    bar1At: plan.bar1At - first,
    until: plan.bar1At + end - first,
  };
}

const AHEAD_MS = 600;
const STEP_MS = 150;

export interface Playing {
  stop: () => void;
  /** ms on the plan's clock. */
  now: () => number;
}

/** Sounds a plan. Call it in the tap itself. Null: no sound on this device. `onEnd`: it came to its end by itself. */
export function playSong(plan: SoundPlan, buffer: AudioBuffer | null, onEnd: () => void): Playing | null {
  unlockAudio();
  playThroughSilentSwitch();
  const c = audioContext();
  if (!c) return null;
  const t0 = c.currentTime + 0.12;
  const now = () => (c.currentTime - t0) * 1000;
  let src: AudioBufferSourceNode | null = null;
  if (buffer && plan.fileAt != null) {
    src = c.createBufferSource();
    src.buffer = buffer;
    src.connect(c.destination);
    src.start(t0 + Math.max(0, plan.fileAt) / 1000, Math.max(0, -plan.fileAt) / 1000);
  }
  const clicks = new Set<() => void>();
  let next = 0;
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', hidden);
    c.removeEventListener?.('statechange', taken);
    clicks.forEach((off) => off());
    try {
      src?.stop();
    } catch {
      /* already stopped */
    }
    src?.disconnect();
  };
  const end = () => {
    if (over) return;
    stop();
    onEnd();
  };
  const hidden = () => document.hidden && end();
  // A call, or Siri: over. The context goes on by itself after (liveAudio), this doesn't.
  const taken = () => (c.state as string) === 'interrupted' && end();
  const lay = () => {
    const at = now();
    if (at > plan.until) return end();
    for (; next < plan.clicks.length && plan.clicks[next].at <= at + AHEAD_MS; next++) {
      const b = plan.clicks[next];
      if (b.at >= at - 20) clicks.add(playClick(c, Math.max(c.currentTime, t0 + b.at / 1000), b.bar ? 'bar' : 'beat'));
    }
  };
  const timer = window.setInterval(lay, STEP_MS);
  document.addEventListener('visibilitychange', hidden);
  c.addEventListener?.('statechange', taken);
  lay();
  return { stop, now };
}
