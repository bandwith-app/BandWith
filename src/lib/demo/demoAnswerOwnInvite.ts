/**
 * bw_answer_own_invite (265) in the demo, on the demo tables, with the server's rules (Codex rev2
 * of #703 #14: the e2e suite answers invites through the demo). The member's own row only; written
 * only for the day and time seen (a date of a repeating rehearsal: any of its dates), on the row
 * answered, over nothing newer than the row as read (or this phone's own requests), and a request
 * sent again gets its first reply. Admin notices stay with the app, as on the server.
 */
import { occursOn } from '@/lib/recurrenceSkips';
import type { Row } from './seed';

export interface DemoAnswerCtx {
  table: (name: string) => Row[];
  persist: () => void;
  uid: string;
}

const STATUSES = ['confirmed', 'declined', 'maybe', 'pending'];
const hhmm = (t: unknown) => (t ? String(t).slice(0, 5) : null);
const ms = (t: unknown) => (t == null ? null : Date.parse(String(t)));
const READABLE = ['id', 'event_id', 'user_id', 'status', 'responded_at', 'created_at', 'decline_reason', 'role', 'notes'];
const readable = (m: Row) => Object.fromEntries(READABLE.map((k) => [k, m[k] ?? null]));

/** JSON with its keys in order: jsonb's equality (key order doesn't count). */
const stable = (v: unknown): string =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? `{${Object.keys(v as Row).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Row)[k])}`).join(',')}}`
    : Array.isArray(v) ? `[${v.map(stable).join(',')}]` : JSON.stringify(v ?? null);

/** Each request's first reply, by request id (the server's event_answer_requests). */
const requests = new Map<string, { member: string; result: string; previous: string | null; written: string }>();

export function demoAnswerOwnInvite(args: Row, ctx: DemoAnswerCtx): { data: unknown; error: { message: string; code: string } | null } {
  const status = String(args.p_status ?? '');
  // Another account signed in on that phone meanwhile: nothing written (rev3 #10).
  if (args.p_user && args.p_user !== ctx.uid) return { data: { result: 'other_user' }, error: null };
  if (!STATUSES.includes(status)) return { data: null, error: { message: 'bw_answer_own_invite: unknown status', code: '22023' } };
  const ev = ctx.table('events').find((e) => e.id === args.p_event);
  const m = ctx.table('event_members').find((r) => r.event_id === args.p_event && r.user_id === ctx.uid);
  if (!ev || !m) return { data: { result: 'not_on_event' }, error: null };
  const out = (result: string, previous: string | null = null, retry = false) => ({
    data: { result, previous, member: readable(m), ...(retry ? { retry: true } : {}) }, error: null,
  });

  const req = args.p_request ? String(args.p_request) : null;
  const hit = req ? requests.get(req) : undefined;
  if (hit && hit.member === m.id && ms(hit.written) === ms(m.responded_at)) return out(hit.result, hit.previous, true);

  if ((args.p_member && args.p_member !== m.id) || (args.p_invited_at && m.created_at && ms(args.p_invited_at)! < ms(m.created_at)!)) {
    return out('replaced');
  }
  const day = (ev.event_date || ev.date || null) as string | null;
  const seen = args.p_day ? String(args.p_day).slice(0, 10) : null;
  const onDay = seen != null && (ev.is_recurring && ev.recurrence_rule
    ? occursOn({ date: day ?? undefined, is_recurring: true, recurrence_rule: ev.recurrence_rule }, seen)
    : day === seen);
  const start = ev.start_time || ev.time || null;
  // The series as seen (rev3 #3): its first date and rule, or one date only.
  const repeats = !!ev.is_recurring && !!ev.recurrence_rule && typeof ev.recurrence_rule === 'object' && !Array.isArray(ev.recurrence_rule);
  const series = repeats ? { repeats: true, anchor: day, rule: ev.recurrence_rule } : { repeats: false };
  const seriesMoved = args.p_series != null && stable(args.p_series) !== stable(series);
  if (!onDay || seriesMoved || (args.p_check_start !== false && hhmm(start) !== hhmm(args.p_start))) return out('moved');

  if (args.p_check_seen && ms(m.responded_at) !== ms(args.p_seen_at)) {
    const own = new Set<string>([...((args.p_own as string[] | null) || []), ...(req ? [req] : [])]);
    const byOwn = [...own].some((id) => {
      const r = requests.get(id);
      return !!r && r.member === m.id && ms(r.written) === ms(m.responded_at);
    });
    if (!byOwn) return out('stale');
  }

  const previous = (m.status ?? null) as string | null;
  const last = ms(m.responded_at) ?? -Infinity;
  const now = new Date(Math.max(Date.now(), last + 1)).toISOString();
  const result = previous === status ? 'unchanged' : 'saved';
  m.status = status;
  m.responded_at = now;
  // Never another member's receipt taken over (rev5 #11).
  if (req && (!hit || hit.member === String(m.id))) requests.set(req, { member: String(m.id), result, previous, written: now });
  ctx.persist();
  return out(result, previous);
}
