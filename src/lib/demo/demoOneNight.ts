/** "I can't" on one date of a repeating rehearsal (355) in the demo, with the server's rules. The admins' notice is the server's: nobody else reads it here. */
import { occursOn } from '@/lib/recurrenceSkips';
import { todayLocal } from '@/lib/dates';
import type { DemoDB, Row } from './seed';

const hhmm = (t: unknown) => (t ? String(t).slice(0, 5) : null);
const said = (s: unknown) => String(s ?? 'pending').trim().toLowerCase();

export function demoAnswerNight(args: Row, ctx: { table: (name: string) => Row[]; persist: () => void; uid: string; changed: (table: string, now: Row, was?: Row) => void }): { data: unknown; error: { message: string; code: string } | null } {
  const { table, uid } = ctx;
  const answer = String(args.p_answer ?? '');
  const night = String(args.p_night ?? '').slice(0, 10);
  const say = (result: string, extra: Row = {}) => ({ data: { result, answer, ...extra }, error: null });
  if (args.p_user && args.p_user !== uid) return say('other_user');
  if (!['declined', 'confirmed'].includes(answer)) return { data: null, error: { message: 'bw_answer_night: unknown answer', code: '22023' } };
  const e = table('events').find((x) => x.id === args.p_event);
  const m = table('event_members').find((x) => x.event_id === args.p_event && x.user_id === uid);
  if (!e || !m) return say('not_on_event');
  if (['cancelled', 'canceled'].includes(said(e.status))) return say('cancelled');
  const series = { date: e.event_date, is_recurring: e.is_recurring, recurrence_rule: e.recurrence_rule };
  if (!e.is_recurring || !occursOn(series, night) || (args.p_check_start !== false && hhmm(e.start_time) !== hhmm(args.p_start))) return say('moved');
  if (night < todayLocal()) return say('past');
  if (said(m.status) === 'declined') return say('stale');
  const rows = table('event_night_answers');
  const at = rows.findIndex((r) => r.event_id === e.id && r.user_id === uid && r.night === night);
  const was = at >= 0 ? rows[at] : undefined;
  if (was && args.p_said_at && Date.parse(String(args.p_said_at)) < Date.parse(String(was.said_at))) return say('stale');
  const waits = said(m.status) !== 'confirmed';
  if (!waits && (was?.answer ?? 'confirmed') === answer && (!was || hhmm(was.start_time) === hhmm(e.start_time))) return say('unchanged');
  const now = { event_id: e.id, user_id: uid, night, answer, start_time: hhmm(e.start_time), said_at: args.p_said_at ?? new Date().toISOString(), answered_at: new Date().toISOString() };
  if (was) rows[at] = now;
  else rows.push(now);
  // In for the others: one step.
  if (waits) {
    const before = { ...m };
    Object.assign(m, { status: 'confirmed', responded_at: new Date().toISOString() });
    ctx.changed('event_members', m, before);
  }
  ctx.changed('event_night_answers', now, was);
  ctx.persist();
  return say('saved', { member: { id: m.id, status: m.status, responded_at: m.responded_at } });
}

/** On every save: a no to all of it, off the lineup or a rehearsal gone takes the nights' answers along. */
export function demoNightsFollow(db: DemoDB) {
  const rows = db.event_night_answers;
  if (!rows?.length) return;
  const on = new Set((db.event_members ?? []).filter((m) => said(m.status) !== 'declined').map((m) => `${m.event_id}|${m.user_id}`));
  if (rows.some((r) => !on.has(`${r.event_id}|${r.user_id}`))) db.event_night_answers = rows.filter((r) => on.has(`${r.event_id}|${r.user_id}`));
}

/** The nights a person can't make of a rehearsal, as it is now. */
export const demoCantNights = (table: (name: string) => Row[], e: Row, user: unknown): string[] =>
  table('event_night_answers').filter((r) => r.event_id === e.id && r.user_id === user && r.answer === 'declined' && hhmm(r.start_time) === hhmm(e.start_time)).map((r) => String(r.night));
