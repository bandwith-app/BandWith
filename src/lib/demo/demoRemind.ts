/** Remind, and what each one said about a possible date (350), with the database's rules. */
import { isQuoteStageEvent } from '@/lib/dateHoldRules';
import { pollDatesLeft } from '@/lib/pollDates';
import type { Row } from './seed';

type Table = (name: string) => Row[];
const DAY = 24 * 60 * 60 * 1000;
const said = (s: unknown) => String(s ?? 'pending').trim().toLowerCase();
const waits = (s: unknown) => ['pending', 'invited', ''].includes(said(s));
const reminded = new Map<string, number>();
const saidFree = new Map<string, string[]>();
const saidBusy = new Map<string, string[]>();

function unanswered(table: Table, kind: string, id: string, today: string): string[] {
  const members = (band: unknown) => table('band_members').filter((m) => m.band_id === band && m.is_active !== false);
  if (kind === 'poll') {
    const p = table('rehearsal_polls').find((x) => x.id === id);
    if (p?.status !== 'polling' || !pollDatesLeft(table('rehearsal_poll_options').filter((o) => o.poll_id === id), today).length) return [];
    const asked: string[] = p.invited_user_ids ?? [];
    const by = (name: string) => table(name).filter((v) => v.poll_id === id).map((v) => v.user_id);
    const done = [...by('rehearsal_poll_votes'), ...by('rehearsal_poll_unavailable')];
    return members(p.band_id).map((m) => String(m.user_id)).filter((u) => (!asked.length || asked.includes(u)) && !done.includes(u));
  }
  const e = table('events').find((x) => x.id === id);
  if (!e?.band_id || ['draft', 'cancelled', 'canceled', 'completed'].includes(said(e.status))) return [];
  if (!e.is_recurring && String(e.event_date || e.date || '').slice(0, 10) < today) return [];
  if (isQuoteStageEvent(e)) {
    const done = table('event_hold_answers').filter((a) => a.event_id === id).map((a) => a.user_id);
    return members(e.band_id).filter((m) => m.role !== 'admin' && !done.includes(m.user_id)).map((m) => String(m.user_id));
  }
  const inBand = new Set(members(e.band_id).map((m) => m.user_id));
  return table('event_members').filter((m) => m.event_id === id && waits(m.status) && inBand.has(m.user_id)).map((m) => String(m.user_id));
}

export function demoRemindRpc(fn: string, args: Row, ctx: { table: Table; uid: string; isAdmin: (band: string) => boolean }) {
  if (fn !== 'bw_lineup_waiting' && fn !== 'bw_remind_unanswered') return null;
  const { table, uid } = ctx;
  const { p_kind: kind, p_id: id } = args as { p_kind: string; p_id: string };
  const band = table(kind === 'poll' ? 'rehearsal_polls' : 'events').find((x) => x.id === id)?.band_id;
  if (!band || !ctx.isAdmin(band)) return { data: null, error: { code: '42501', message: 'Only band admins can remind the band' } };
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const key = (u: string) => `${kind}:${id}:${u}`;
  const recent = (u: string) => { const at = reminded.get(key(u)); return at && Date.now() - at < DAY ? at : null; };
  const list = unanswered(table, kind, id, today).filter((u) => u !== uid);
  if (fn === 'bw_lineup_waiting') {
    return { data: list.map((u) => ({ user_id: u, name: table('profiles').find((p) => p.id === u)?.full_name ?? '', reminded_at: recent(u) ? new Date(recent(u)!).toISOString() : null, said_free: kind === 'event' && !!saidFree.get(id)?.includes(u) })), error: null };
  }
  const waiting = list.filter((u) => recent(u));
  const sent = list.filter((u) => !recent(u));
  for (const u of sent) reminded.set(key(u), Date.now());
  return { data: { sent, waiting }, error: null };
}

/** An event was saved: a possible gig confirmed keeps what each one said about its date; back to possible, it is asked again. */
export function demoHoldSaid(before: Row, after: Row, table: Table, changed: (was: Row, now: Row) => void) {
  const say = (m: Row, status: string) => { const was = { ...m }; m.status = status; changed(was, m); };
  const [was, is] = [isQuoteStageEvent(before), isQuoteStageEvent(after)];
  const id = String(after.id);
  const rows = table('event_members').filter((m) => m.event_id === id);
  if (was && !is && ['confirmed', 'completed'].includes(said(after.status))) {
    const answers = table('event_hold_answers').filter((a) => a.event_id === id);
    const of = (m: Row) => answers.find((a) => a.user_id === m.user_id)?.answer;
    const no = rows.filter((m) => of(m) === 'busy' && waits(m.status));
    for (const m of no) say(m, 'declined');
    saidBusy.set(id, no.map((m) => String(m.user_id)));
    saidFree.set(id, rows.filter((m) => of(m) === 'free' && waits(m.status)).map((m) => String(m.user_id)));
  } else if (is && !was) {
    for (const m of rows) if (saidBusy.get(id)?.includes(String(m.user_id)) && said(m.status) === 'declined') say(m, 'pending');
    saidBusy.delete(id);
    saidFree.delete(id);
  }
}
