/**
 * When to leave for a gig, and what comes next on its day, for who plays it
 * (review of 2.0, points 1 to 3). By car and without traffic, as the route is
 * (travel.ts): the screens say so. No start, no route or no time: nothing.
 */
import type { DayStep } from '@/lib/gigDaySteps';

export interface Leave {
  at: Date;
  /** What they have to be there for: the first time of the day. */
  step: DayStep;
}

const MINUTE = 60_000;
/** Down to the five minutes: "Leave by 12:43" says more than anybody knows. */
const ROUND = 5 * MINUTE;

export function leaveFor(steps: DayStep[], drive: number | null | undefined, spare: number): Leave | null {
  const step = steps.find((s) => s.key !== 'end');
  if (!step || !drive) return null;
  return { at: new Date(Math.floor((step.at.getTime() - (drive + spare) * MINUTE) / ROUND) * ROUND), step };
}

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

/** On the way still: the first time of the day is to come. */
export const stillToArrive = (steps: DayStep[], now: Date): boolean => {
  const first = steps.find((s) => s.key !== 'end');
  return !!first && now < first.at;
};

/** How to get in stays until the show: who comes after the load-in needs it too. */
export const stillToGetIn = (steps: DayStep[], now: Date): boolean => {
  const show = steps.find((s) => s.key === 'show');
  return show ? now < show.at : stillToArrive(steps, now);
};
