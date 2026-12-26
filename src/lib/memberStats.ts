/**
 * Member stats (Phase 4.4). The database computes them in bw_member_stats
 * (migration 083, last redefined by 223, its rehearsals by 339): admins get every member's row,
 * other members only their own. memberStatsFromRows() is the same
 * aggregation in TypeScript, for the demo client and the tests; keep the two
 * in step.
 *
 * Money (223): `paid` is only payouts that are closed (the member's
 * "Received", an admin's close after 30 days, or paid before 221); `sent` is
 * money an admin marked and nobody confirmed yet. earned - paid - sent is
 * what nobody has paid.
 */

export interface MemberStats {
  user_id: string;
  is_active: boolean;
  gigs_played: number;
  gigs_upcoming: number;
  rehearsals: number;
  declined: number;
  pending: number;
  earned: number;
  /** Closed payouts only. On a database before 223: every payout an admin marked. */
  paid: number;
  /** Marked by an admin, not confirmed yet. Zero on a database before 223. */
  sent: number;
}

/** One lineup row joined with its event. */
export interface MemberEventRow {
  user_id: string;
  /** event_members.status: confirmed, pending, declined… */
  answer?: string | null;
  fee?: number | string | null;
  paid_at?: string | null;
  /** The payout has a receipt (221). Absent: a database before 221, where marked = paid. */
  closed?: boolean | null;
  event_date: string; // YYYY-MM-DD
  event_type?: string | null;
  event_status?: string | null;
  /** 339: a rehearsal that repeats, its nights in the period (lib/recurrenceSkips daysOf), in order. */
  nights?: string[] | null;
  /** 339: the day their present yes counts from, once it changed (lib/seriesNights). */
  since?: string | null;
}

const lower = (v?: string | null) => (v || '').trim().toLowerCase();
/** The day of a moment, by this device's clock (the server uses the band's zone). */
const dayOf = (moment?: string | null): string | null => {
  const d = moment ? new Date(moment) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const CANCELLED = new Set(['cancelled', 'canceled']);

/** Same rules as bw_member_stats: one entry per member, zeros included. */
export function memberStatsFromRows(
  rows: MemberEventRow[],
  members: { user_id: string; is_active?: boolean | null; joined_at?: string | null; left_at?: string | null }[],
  today: string,
  /** 339: the nights kept from before an answer, a series or their place in the band changed, in the period. */
  kept: { user_id: string; nights: string[] }[] = [],
): MemberStats[] {
  const out = new Map<string, MemberStats>();
  for (const m of members) {
    if (!m.user_id || out.has(m.user_id)) continue;
    out.set(m.user_id, {
      user_id: m.user_id,
      is_active: m.is_active ?? true,
      gigs_played: 0,
      gigs_upcoming: 0,
      rehearsals: 0,
      declined: 0,
      pending: 0,
      earned: 0,
      paid: 0,
      sent: 0,
    });
  }
  const time = new Map(members.map((m) => [m.user_id, { from: dayOf(m.joined_at), to: dayOf(m.left_at) }]));
  for (const r of rows) {
    const s = out.get(r.user_id);
    if (!s) continue;
    const answer = lower(r.answer);
    const status = lower(r.event_status);
    const rehearsal = lower(r.event_type) === 'rehearsal';
    const cancelled = CANCELLED.has(status);
    const nights = rehearsal ? r.nights : null;
    const past = (nights?.length ? nights[nights.length - 1] : r.event_date) < today;
    const bookedGig = !rehearsal && (status === 'confirmed' || status === 'completed') && answer === 'confirmed';
    if (bookedGig && past) {
      s.gigs_played += 1;
      const fee = Number(r.fee) || 0;
      s.earned += fee;
      if (r.paid_at && r.closed !== false) s.paid += fee;
      if (r.paid_at && r.closed === false) s.sent += fee;
    }
    if (bookedGig && !past) s.gigs_upcoming += 1;
    if (rehearsal && !cancelled && answer === 'confirmed') {
      const { from, to } = time.get(r.user_id) ?? {};
      s.rehearsals += nights ? nights.filter((n) => n < today && (!r.since || n >= r.since) && (!from || n >= from) && (!to || n <= to)).length : past && (!r.since || r.event_date >= r.since) ? 1 : 0;
    }
    if (answer === 'declined') s.declined += 1;
    if (answer === 'pending' && !cancelled && !past) s.pending += 1;
  }
  for (const k of kept) {
    const s = out.get(k.user_id);
    if (s) s.rehearsals += k.nights.filter((n) => n < today).length;
  }
  return [...out.values()];
}

/** Fee earned for gigs played that nobody has paid yet: money sent and not confirmed is on its way, not owed. */
export const stillOwed = (s: Pick<MemberStats, 'earned' | 'paid'> & { sent?: number }) =>
  Math.max(0, Math.round(((Number(s.earned) || 0) - (Number(s.paid) || 0) - (Number(s.sent) || 0)) * 100) / 100);

/**
 * Order for the list: the viewer first, then active members by gigs
 * (played + coming up), rehearsals, then name; former members last.
 */
export function orderMemberStats<T extends MemberStats & { name: string }>(rows: T[], viewerId?: string): T[] {
  const gigs = (s: MemberStats) => s.gigs_played + s.gigs_upcoming;
  return [...rows].sort(
    (a, b) =>
      Number(b.user_id === viewerId) - Number(a.user_id === viewerId) ||
      Number(b.is_active) - Number(a.is_active) ||
      gigs(b) - gigs(a) ||
      b.rehearsals - a.rehearsals ||
      a.name.localeCompare(b.name),
  );
}
