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

/** One of the day's times as the gig's page lists them: with what the venue has, when somebody wrote it. */
export type DayTime = Omit<DayStep, 'key'> & { key: DayStep['key'] | 'doors' | 'curfew' };

/**
 * The day's times with the doors and the curfew (show_info, 206) in their place. They are beside
 * the others, never what comes next: nobody plays at the doors, and most gigs have neither.
 */
export function withVenueTimes(date: string | undefined, steps: DayStep[], venue: { doors?: string | null; curfew?: string | null }): DayTime[] {
  const show = steps.find((s) => s.key === 'show')?.at;
  const on = (time: string | null | undefined, days: number) => {
    const at = timelineDates(date, [time])[0];
    if (at && show) at.setFullYear(show.getFullYear(), show.getMonth(), show.getDate());
    if (at && days) at.setDate(at.getDate() + days);
    return at;
  };
  const doors = on(venue.doors, 0);
  if (doors && show && doors > show) doors.setDate(doors.getDate() - 1);
  let curfew = on(venue.curfew, 0);
  if (curfew && (show ? curfew <= show : curfew.getHours() < 12)) curfew = on(venue.curfew, 1);
  const extra: DayTime[] = [
    ...(doors ? [{ key: 'doors' as const, time: venue.doors as string, at: doors }] : []),
    ...(curfew ? [{ key: 'curfew' as const, time: venue.curfew as string, at: curfew }] : []),
  ];
  // The same minute: the doors before the show, the curfew after the end.
  const rank = { loadIn: 0, soundcheck: 1, doors: 2, show: 3, end: 4, curfew: 5 };
  return [...steps, ...extra].sort((a, b) => a.at.getTime() - b.at.getTime() || rank[a.key] - rank[b.key]);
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
