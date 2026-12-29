/**
 * What Play sounds on this device, per file: in another key, or with the track on the left and a click on the right.
 * Said by the page that plays it, read by the players; the sound itself is made in mix.ts, loaded only when it is needed.
 */
import type { Meter } from '@/lib/meter';
import type { TrackPlan } from './plan';

// ── Where it goes, on this device ──

export type Output = 'stereo' | 'split';
const OUTPUT = 'bw-track-output';
const ASKED = 'bw-track-asked';
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Kept for this visit only.
  }
};
export const outputNow = (): Output => (read(OUTPUT) === 'split' ? 'split' : 'stereo');
export const setOutput = (o: Output) => write(OUTPUT, o);
/** "Add a click track?" is asked once. */
export const outputAsked = () => read(ASKED) === '1';
export const setOutputAsked = () => write(ASKED, '1');

// ── What Play sounds ──

export interface Playing {
  plan: TrackPlan | null;
  /** Semitones from the file's key. */
  shift: number;
  meter: Meter;
  /** Track left, click right. */
  split: boolean;
}
/** The click sounds only on a tempo somebody confirmed. */
export const clicksIn = (p: Playing) => p.split && !!p.plan?.ok.grid && p.plan.click > 0;
/** The file as it is would be another key, or has no click: it never takes this one's place unasked. */
export const mustBeMade = (p: Playing) => !!p.shift || p.split;
/** The file as it is does. */
export const asItIs = (p: Playing) => !p.shift && !p.split && (p.plan?.track ?? 1) === 1;
export const signOf = (ref: string, p: Playing) =>
  JSON.stringify([ref, p.shift, p.split, clicksIn(p), p.plan?.track ?? 1, ...(clicksIn(p) ? [p.plan!.click, p.plan!.segments, p.plan!.bar1, p.plan!.bpm, p.meter.time] : [])]);

/** Said by the page that plays it, per file. */
const playing = new Map<string, Playing>();
/** True: what was said before of this file sounded otherwise. */
export function setPlaying(ref: string, p: Playing | null): boolean {
  const was = playing.get(ref);
  if (p) playing.set(ref, p);
  else playing.delete(ref);
  const sign = (x: Playing | null | undefined) => (x && !asItIs(x) ? signOf(ref, x) : '');
  return sign(was) !== sign(p);
}
export const howPlays = (ref: string): Playing | null => {
  const p = playing.get(ref);
  return p && !asItIs(p) ? p : null;
};
/** How loud its click is, when it has one. */
export const clickLevel = (ref: string | null): number | null => {
  const p = ref ? playing.get(ref) : null;
  return p && clicksIn(p) ? p.plan!.click : null;
};
