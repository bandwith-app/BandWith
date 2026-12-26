/**
 * 339: what was played stays played. The same cases run on the database in
 * supabase/tests/repeat_nights.pglite.mjs: both must give the numbers written in the file.
 */
import { describe, it, expect } from 'vitest';
import { keptIn, nightsAfter, type KeptNights, type NightsState } from '../seriesNights';
import { memberStatsFromRows } from '../memberStats';
import { daysOf } from '../recurrenceSkips';

type Step = { at: string; answer?: string; series?: Record<string, unknown>; skip?: string; band?: string; lineup?: string };
type Case = { what: string; first: string; start?: string; rule?: unknown; answer?: string; created?: string; joined?: string; year?: number; steps: Step[]; today: string; nights: number };

// Read through a variable: the app has no Node types.
const NODE_FS = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (path: string, encoding: string) => string };
const { cases } = JSON.parse(readFileSync('supabase/tests/fixtures/kept-nights.json', 'utf8')) as { cases: Case[] };

const newYork = (at: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { at: Date.parse(at), day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};

function played(c: Case): number {
  let s: NightsState = {
    user_id: 'leo',
    event: { id: 'e', event_date: c.first, start_time: c.start ?? '20:00', is_recurring: true, recurrence_rule: c.rule ?? { freq: 'weekly', interval: 1 }, event_type: 'rehearsal', status: 'confirmed', created_at: c.created ?? `${c.first}T00:00:00Z` },
    answer: c.answer ?? 'confirmed', band: 'in', joined: newYork(c.joined ?? '2024-01-01T12:00:00Z').day,
  };
  let kept: KeptNights | null = null;
  for (const step of c.steps) {
    const clock = newYork(step.at);
    const now: NightsState = { ...s, event: { ...s.event, ...step.series } };
    if (step.answer) now.answer = step.answer;
    if (step.lineup) now.answer = step.lineup === 'out' ? null : step.lineup;
    if (step.skip) now.event.recurrence_rule = { ...(s.event.recurrence_rule as object), skip_dates: [step.skip] };
    // 258: a new day or start asks a yes again. 292: who leaves is a no.
    if (step.series && ('start_time' in step.series || 'event_date' in step.series) && now.answer === 'confirmed') now.answer = 'pending';
    if (step.band === 'leaves' || step.band === 'aside') Object.assign(now, { band: step.band === 'aside' ? 'aside' : 'out', answer: 'declined' });
    if (step.band === 'joins') Object.assign(now, { band: 'in', joined: clock.day });
    if (step.band === 'back') now.band = 'in';
    kept = nightsAfter(s, now, kept, clock);
    s = now;
  }
  const [from, to] = [`${c.year ?? 2026}-01-01`, `${c.year ?? 2026}-12-31`];
  const nights = s.event.is_recurring ? daysOf({ ...s.event, date: s.event.event_date }, from, to) : null;
  const rows = s.answer && (nights ? nights.length > 0 : s.event.event_date! >= from && s.event.event_date! <= to)
    ? [{ user_id: 'leo', answer: s.answer, event_date: s.event.event_date!, event_type: 'rehearsal', event_status: s.event.status, nights, since: kept?.since }] : [];
  return memberStatsFromRows(rows, [{ user_id: 'leo', joined_at: `${s.joined}T12:00:00` }], c.today,
    kept ? [{ user_id: 'leo', nights: keptIn(kept, s.event.recurrence_rule, from, to) }] : [])[0].rehearsals;
}

describe('the nights a member played, whatever changes later', () => {
  it.each(cases.map((c) => [c.what, c] as const))('%s', (_, c) => {
    expect(played(c)).toBe(c.nights);
  });
});
