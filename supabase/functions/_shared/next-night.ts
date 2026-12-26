// Which nights an event is on, for the functions: the app's one rule (src/lib/nextNight.ts, 292's
// bw_event_next_day), written again because a function can't import the app. What repeats is ONE row,
// dated on its first night. src/lib/__tests__/nextNightFunctions.test.ts holds the two together.
// Days are "YYYY-MM-DD" and times "HH:MM", on the band's clock: no Date in a time zone of its own.

export interface NightRow {
  event_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
  status?: string | null;
}

/** What the functions below read. */
export const NIGHT_COLUMNS = "event_date, start_time, end_time, is_recurring, recurrence_rule, status";

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const moved = (day: string, by: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1, d + by)));
};

/** The wall clock in a band's zone; no zone, or one unknown here: New York (bw_band_time_zone). */
export function wallClock(at: Date, timeZone?: string | null): { day: string; time: string } {
  const read = (tz: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = read(timeZone || "America/New_York");
  } catch {
    parts = read("America/New_York");
  }
  const of = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { day: `${of("year")}-${of("month")}-${of("day")}`, time: `${of("hour")}:${of("minute")}` };
}

/** Its nights from `from` to `to` (both included), at most `max`: its own, and each repeat not called off. */
export function nightsBetween(e: NightRow, from: string, to: string, max = Infinity): string[] {
  const m = DAY.exec(e.event_date ?? "");
  if (!m) return [];
  const first = m[0];
  const rule = e.is_recurring && e.recurrence_rule && typeof e.recurrence_rule === "object" ? e.recurrence_rule as Record<string, unknown> : null;
  const skips = new Set(rule && Array.isArray(rule.skip_dates) ? rule.skip_dates : []);
  const out = first >= from && first <= to && !skips.has(first) ? [first] : [];
  if (!rule) return out;

  const freq = String(rule.freq || rule.frequency || "").toLowerCase();
  const n = Number(rule.interval);
  const every = Number.isInteger(n) && n >= 1 && n <= 52 ? n : 1;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Counted from the first night: the 31st is the last day of a shorter month, then the 31st again.
  const nth = (k: number): string | null => {
    if (freq === "weekly") return moved(first, 7 * every * k);
    if (freq === "biweekly") return moved(first, 14 * k);
    if (freq !== "monthly") return null;
    const last = new Date(Date.UTC(y, mo + every * k, 0)).getUTCDate();
    return iso(new Date(Date.UTC(y, mo - 1 + every * k, Math.min(d, last))));
  };
  const until = DAY.exec(typeof rule.until === "string" ? rule.until : "")?.[0];
  // Repeats after the first one; a night called off still counts.
  const count = Number(rule.count);
  const total = Number.isFinite(count) && count >= 1 ? Math.floor(count) : Infinity;
  for (let k = 1; k <= total && out.length < max; k++) {
    const night = nth(k);
    if (!night || night > to || (until && night > until)) break;
    if (night >= from && !skips.has(night)) out.push(night);
  }
  return out;
}

/** Began the day before and still on: it ends after midnight, later than now. */
const stillOn = (e: NightRow, time: string) => {
  const clock = (v?: string | null) => /^(\d{1,2}):(\d{2})/.exec(v ?? "");
  const [start, end] = [clock(e.start_time), clock(e.end_time)];
  if (!start || !end) return false;
  const min = (c: RegExpExecArray) => Number(c[1]) * 60 + Number(c[2]);
  return min(end) < min(start) && min(end) > min(clock(time)!);
};

/** The night an event counts on, last night's while it is still on past midnight; null when it is over, or has no day. */
export function nextNight(e: NightRow, now: { day: string; time: string }): string | null {
  const last = moved(now.day, -1);
  if (stillOn(e, now.time) && nightsBetween(e, last, last).length > 0) return last;
  return nightsBetween(e, now.day, "9999-12-31", 1)[0] ?? null;
}

/** For `.or()` on events: every row that may still have a night. */
export const toCome = (now: { day: string }): string => `event_date.gte.${moved(now.day, -1)},is_recurring.eq.true`;
/** For `.or()` on events: every row that may have a night from `from` to `to`. */
export const nightIn = (from: string, to: string): string => `and(event_date.gte.${from},event_date.lte.${to}),and(event_date.lte.${to},is_recurring.eq.true)`;

const CALLED_OFF = new Set(["cancelled", "canceled"]);
export const calledOff = (e: { status?: string | null }): boolean => CALLED_OFF.has((e.status ?? "").trim().toLowerCase());

/** How many of these are still to come: one that repeats is one, one called off or over is none. */
export const countToCome = (rows: NightRow[], now: { day: string; time: string }): number =>
  rows.filter((e) => !calledOff(e) && nextNight(e, now) !== null).length;
