/**
 * When to leave for a gig, and what comes next on its day, for who plays it
 * (review of 2.0, points 1 to 3). By car and without traffic, as the route is
 * (travel.ts): the screens say so. No start, no route or no time: nothing.
 */
import type { DayStep, DayTime } from '@/lib/gigDaySteps';

export interface Leave {
  at: Date;
  /** What they have to be there for: the first time of the day, or the doors. */
  step: DayTime;
}

const MINUTE = 60_000;
/** Down to the five minutes: "Leave by 12:43" says more than anybody knows. */
const ROUND = 5 * MINUTE;

/** With no load-in and no soundcheck, somebody who plays is there for the doors, not the show (eighth walk A3). */
function forDoors(steps: DayStep[], doors: string | null | undefined): DayTime | undefined {
  const show = steps.find((s) => s.key === 'show');
  const [h, m] = (doors ?? '').split(':').map(Number);
  if (!show || steps.some((s) => s.key === 'loadIn' || s.key === 'soundcheck') || !doors || Number.isNaN(h + m)) return undefined;
  const at = new Date(show.at);
  at.setHours(h, m, 0, 0);
  // Written later than the show: the evening before (a show after midnight).
  if (at > show.at) at.setDate(at.getDate() - 1);
  // Hours and hours before the show, it is no door of this night.
  return show.at.getTime() - at.getTime() <= 6 * 60 * MINUTE ? { key: 'doors', time: doors, at } : undefined;
}

export function leaveFor(steps: DayStep[], drive: number | null | undefined, spare: number, doors?: string | null): Leave | null {
  const step = forDoors(steps, doors) ?? steps.find((s) => s.key !== 'end');
  if (!step || !drive) return null;
  return { at: new Date(Math.floor((step.at.getTime() - (drive + spare) * MINUTE) / ROUND) * ROUND), step };
}

/** The time to leave has just gone by and the first time of the day has not come: leave now. */
export const leaveNow = (leave: Leave, now: Date = new Date()): boolean => now > leave.at && now < leave.step.at;

/** Live is the page's button this long before the soundcheck. */
export const LIVE_BEFORE = 30;

/**
 * The large button of the day: the way there until the first time, Live from
 * half an hour before the soundcheck until the end. Between the two, none.
 */
export function dayButton(steps: DayStep[], now: Date, can: { directions: boolean; live: boolean }): 'directions' | 'live' | null {
  const live = can.live ? ('live' as const) : null;
  const at = (key: DayStep['key']) => steps.find((s) => s.key === key)?.at.getTime();
  const [loadIn, soundcheck, show, end] = [at('loadIn'), at('soundcheck'), at('show'), at('end')];
  const first = soundcheck ?? loadIn ?? show;
  if (first === undefined) return live;
  const liveFrom = Math.max(first - LIVE_BEFORE * MINUTE, loadIn ?? 0);
  const ms = now.getTime();
  if (end !== undefined && ms >= end) return null;
  if (ms >= liveFrom) return live;
  return can.directions && ms < (loadIn ?? liveFrom) ? 'directions' : null;
}

/** A rehearsal runs over: still together this long after its end. */
const RUNS_OVER = 60;

/**
 * The band is at the rehearsal: from half an hour before it starts until an
 * hour after its end. With no hour written, all of its day.
 */
export function rehearsingNow(steps: DayStep[], now: Date): boolean {
  const start = steps.find((s) => s.key === 'show')?.at.getTime();
  const end = steps.find((s) => s.key === 'end')?.at.getTime();
  if (start === undefined) return true;
  const ms = now.getTime();
  return ms >= start - LIVE_BEFORE * MINUTE && (end === undefined || ms < end + RUNS_OVER * MINUTE);
}

/** On the way still: the first time of the day is to come. */
export const stillToArrive = (steps: DayStep[], now: Date): boolean => {
  const first = steps.find((s) => s.key !== 'end');
  return !!first && now < first.at;
};

/**
 * There already: from the first time somebody has to be there, the load-in, else
 * the soundcheck, else half an hour before the show.
 */
export function atTheVenue(steps: DayStep[], now: Date): boolean {
  const at = (key: DayStep['key']) => steps.find((s) => s.key === key)?.at.getTime();
  const show = at('show');
  const from = at('loadIn') ?? at('soundcheck') ?? (show === undefined ? undefined : show - LIVE_BEFORE * MINUTE);
  return from !== undefined && now.getTime() >= from;
}

/** How to get in stays until the show: who comes after the load-in needs it too. */
export const stillToGetIn = (steps: DayStep[], now: Date): boolean => {
  const show = steps.find((s) => s.key === 'show');
  return show ? now < show.at : stillToArrive(steps, now);
};
