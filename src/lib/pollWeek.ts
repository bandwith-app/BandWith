/**
 * Where a new availability poll's "Days of a week" starts (UX review Dec 15:
 * "This week" with Mon–Thu picked offered days already gone).
 *
 * Mon–Thu still ahead this week, from tomorrow on; with fewer than two of
 * them left, next week's Mon–Thu. Days: 0 = Sunday … 6 = Saturday; weeks
 * start on Monday, so on a Sunday this week's are all gone.
 */
const MON_THU = [1, 2, 3, 4];

/** The Mon–Thu days to pick for a week: this week (0) only those after today. */
export function pollWeekDays(now: Date, weekOffset: number): number[] {
  if (weekOffset > 0) return MON_THU;
  const today = now.getDay();
  return today === 0 ? [] : MON_THU.filter((d) => d > today);
}

export function defaultPollWeek(now: Date): { weekOffset: number; days: number[] } {
  const ahead = pollWeekDays(now, 0);
  return ahead.length >= 2 ? { weekOffset: 0, days: ahead } : { weekOffset: 1, days: MON_THU };
}
