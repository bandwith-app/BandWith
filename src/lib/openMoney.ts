/**
 * Walk H2, H9: what is still open between a band and a person before one of them
 * goes. Own rows for a member; an admin reads the band's (bw_member_statement).
 */
import { readAllPages } from './services/allPages';
import { supabase } from '@/lib/supabase';
import { getActiveSymbol } from '@/lib/currency';
import { toLocalDateString } from '@/lib/dates';
import { moneyWithCents } from '@/lib/gigExpenses';
import { intlLocale } from '@/lib/i18n';
import { moneyByCurrency, statementTotalsByCurrency } from '@/lib/payouts';
import { getEventMemberPayouts, getMemberStatement } from '@/lib/services/payouts';

export interface Standing {
  /** "$300" or "$300 · €80"; null: nothing still owed. */
  owed: string | null;
  /** They have played gigs on record here. */
  played: boolean;
}

export async function standingIn(bandId: string, userId: string): Promise<Standing> {
  const today = toLocalDateString(new Date());
  const { data, error } = await getMemberStatement(bandId, userId, '1900-01-01', today);
  if (error) throw error;
  const groups = statementTotalsByCurrency(data, today);
  const owes = groups.some((g) => g.totals.due > 0);
  return {
    owed: owes ? moneyByCurrency(groups, (t) => t.due, (n) => moneyWithCents(n, getActiveSymbol(), intlLocale())) : null,
    played: data.some((r) => r.date < today),
  };
}

export interface BandOpen {
  /** Fees of gigs already played not paid to somebody else. */
  unpaid: boolean;
  /** Dates still to come. */
  dates: number;
}

/** Before a band is deleted (its only member asks): what goes with it that is still open. */
export async function bandOpen(bandId: string, me: string): Promise<BandOpen> {
  const today = toLocalDateString(new Date());
  const { data, error } = await readAllPages<unknown>((from, to) =>
    supabase.from('events').select('id, event_date, status, event_type').eq('band_id', bandId).order('id').range(from, to));
  if (error) throw error;
  const events = (data ?? []) as { id: string; event_date: string | null; status: string | null; event_type: string | null }[];
  const status = (e: { status: string | null }) => String(e.status ?? '').toLowerCase();
  const dates = events.filter((e) => !!e.event_date && e.event_date >= today && !['cancelled', 'canceled', 'completed', 'draft'].includes(status(e))).length;
  const played = events
    .filter((e) => !!e.event_date && e.event_date < today && ['confirmed', 'completed'].includes(status(e)) && String(e.event_type ?? '').toLowerCase() !== 'rehearsal')
    .map((e) => e.id);
  if (!played.length) return { unpaid: false, dates };
  const money = await getEventMemberPayouts(played);
  if (money.error) throw money.error;
  return { unpaid: money.data.some((m) => m.user_id !== me && Number(m.fee) > 0 && !m.paid_at), dates };
}
