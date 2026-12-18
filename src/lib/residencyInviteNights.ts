/**
 * A residency invite's nights as the server has them now (final total audit 12-18 #5, #6, #7):
 * each night's day and start time, the member's own fee on it with the night's currency, and
 * their own answer on it. The invite's copy keeps the fee and the times it was sent with; an
 * admin may have changed them since, night by night.
 */
import { supabase } from '@/lib/supabase';
import { getEventMemberMoney } from '@/lib/services/eventMemberMoney';

export interface InviteNight {
  id: string;
  date?: string;
  /** Start time (null: none set). */
  time?: string | null;
  /** The member's own fee on the night (null: none). Undefined: not read. */
  fee?: number | null;
  /** The night's currency (null: none stored). Undefined: not read. */
  currency?: string | null;
  /** The member's own answer on the night (null: not on it). Undefined: not read. */
  status?: string | null;
}

/** Every night of the invite, or null when any part can't be read (no signal, an error). */
export async function readInviteNights(nightIds: string[], userId: string | null | undefined): Promise<InviteNight[] | null> {
  if (!nightIds.length || !userId) return null;
  try {
    const [ev, money, own] = await Promise.all([
      supabase.from('events').select('id, event_date, date, start_time, time, currency').in('id', nightIds),
      getEventMemberMoney(nightIds),
      supabase.from('event_members').select('event_id, status').eq('user_id', userId).in('event_id', nightIds),
    ]);
    if (!ev || ev.error || !ev.data || money.error || !own || own.error || !own.data) return null;
    const feeOf = new Map(money.data.filter((m) => m.user_id === userId).map((m) => [m.event_id, m.fee]));
    const statusOf = new Map((own.data as { event_id: string; status: string | null }[]).map((r) => [r.event_id, r.status ?? null]));
    return (ev.data as Record<string, any>[]).map((r) => ({
      id: String(r.id),
      date: r.event_date || r.date || undefined,
      time: r.start_time || r.time || null,
      fee: feeOf.get(String(r.id)) ?? null,
      currency: typeof r.currency === 'string' && /^[A-Za-z]{3}$/.test(r.currency.trim()) ? r.currency.trim().toUpperCase() : null,
      status: statusOf.get(String(r.id)) ?? null,
    }));
  } catch {
    return null;
  }
}

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '');
/** No fee and a fee of 0 read the same (neither is shown). */
const feeKey = (f: number | null | undefined) => (f != null && f > 0 ? String(f) : '');

/** The nights start at different times: each shows its own, never one shared time (#6). */
export const nightTimesDiffer = (nights: InviteNight[]): boolean => new Set(nights.map((n) => hhmm(n.time))).size > 1;

/**
 * The pay as read: one fee and currency for every night, or each night's when they differ.
 * Null until every night's pay was read (#7).
 */
export function invitePay(nights: InviteNight[]):
  | { kind: 'one'; fee: number | null; currency: string | null }
  | { kind: 'each'; nights: { id: string; date?: string; fee: number | null; currency: string | null }[] }
  | null {
  if (!nights.length || nights.some((n) => n.fee === undefined || n.currency === undefined)) return null;
  const keys = new Set(nights.map((n) => `${feeKey(n.fee)}|${n.currency ?? ''}`));
  if (keys.size === 1) return { kind: 'one', fee: nights[0].fee ?? null, currency: nights[0].currency ?? null };
  return { kind: 'each', nights: nights.map((n) => ({ id: n.id, date: n.date, fee: n.fee ?? null, currency: n.currency ?? null })) };
}

/** The pay compared on send: a change since it was shown means the member answers again (#7). */
export const invitePayKey = (nights: { id: string; fee?: number | null; currency?: string | null }[]): string =>
  [...nights]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => `${n.id}|${feeKey(n.fee)}|${n.currency ?? ''}`)
    .join(',');

/** How many of the nights the member already said they can't make (#5). */
export const declinedNights = (nights: InviteNight[]): number =>
  nights.filter((n) => String(n.status ?? '').trim().toLowerCase() === 'declined').length;
