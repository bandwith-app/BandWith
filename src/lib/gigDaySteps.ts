import { timelineDates } from './gigTiming';

/** One time of the day (load in, soundcheck, show, end), on its calendar moment. */
export interface DayStep {
  key: 'loadIn' | 'soundcheck' | 'show' | 'end';
  /** "17:00", as saved. */
  time: string;
  at: Date;
}

export type DayMoment =
  /** What comes next, and in how many minutes. */
  | { kind: 'next'; step: DayStep; minutes: number }
  /** The show has started: until when, if an end was set. */
  | { kind: 'on'; until: DayStep | null }
  | { kind: 'over'; step: DayStep };

/** The day's times that somebody set, in order (a show past midnight ends the day after). */
export function daySteps(date: string | undefined, times: { loadIn?: string | null; soundcheck?: string | null; show?: string | null; end?: string | null }): DayStep[] {
  const keys = ['loadIn', 'soundcheck', 'show', 'end'] as const;
  const at = timelineDates(date, keys.map((k) => times[k]));
  return keys.flatMap((key, i) => (at[i] ? [{ key, time: times[key] as string, at: at[i] as Date }] : []));
}

/** Where the day is now: the next step first; on stage once the show started; over after its end. */
export function dayMoment(steps: DayStep[], now: Date = new Date()): DayMoment | null {
  if (steps.length === 0) return null;
  const show = steps.find((s) => s.key === 'show');
  const end = steps.find((s) => s.key === 'end') ?? null;
  if (show && now >= show.at) {
    return end && now >= end.at ? { kind: 'over', step: end } : { kind: 'on', until: end };
  }
  const step = steps.find((s) => s.at > now);
  if (!step) return { kind: 'over', step: steps[steps.length - 1] };
  return { kind: 'next', step, minutes: Math.max(1, Math.ceil((step.at.getTime() - now.getTime()) / 60_000)) };
}
