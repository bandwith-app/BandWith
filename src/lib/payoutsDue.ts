import { isGigOver } from './gigTiming';
import { payoutState, receiptOverdue } from './payouts';

/** Window event fired after payouts are marked paid, so Home updates at once. */
export const PAYOUTS_CHANGED = 'bw:payouts-changed';

/**
 * Payouts due (Figma "Phone · Next", Home action center): musicians the band
 * still has to pay for gigs that are over.
 *
 * A payout is due when the gig is a band gig that took place (confirmed or
 * completed, and over, including shows that end after midnight), the musician
 * confirmed, has a fee above zero and has no `paid_at`. Pending and declined
 * musicians are not owed anything. This is the band paying its musicians,
 * not the client paying the band (`events.payment_status`).
 *
 * Privacy: members only ever get their own payout; the fee rows come from
 * bw_event_member_money (071), which already limits them, and this filter
 * keeps it that way whatever the input.
 */

export interface PayoutsDueInput {
  gigs: {
    id: string;
    band_id?: string | null;
    title?: string | null;
    event_type?: string | null;
    status?: string | null;
    event_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    /** events.currency: the fee's currency (final total audit #4). */
    currency?: string | null;
  }[];
  /** event_members rows: who is on the gig and their RSVP. */
  members: { event_id: string; user_id: string; status?: string | null }[];
  /**
   * Fee rows from getEventMemberPayouts() (or getEventMemberMoney()).
   * `received_at` null: sent, not confirmed by the member (221); absent: a
   * paid payout is closed, as before.
   */
  money: { event_id: string; user_id: string; fee: number | null; paid_at: string | null; received_at?: string | null }[];
  now: Date;
  viewerId: string | null | undefined;
  isAdmin: boolean;
  /**
   * Admins only: the gigs whose shares are locked because the client has
   * not paid in full (sharesLocked). Never given for a member: they are not
   * told about the client's payment.
   */
  locked?: ReadonlySet<string>;
}

export interface DuePayout {
  userId: string;
  fee: number;
}

export interface GigPayouts {
  eventId: string;
  title: string;
  date: string;
  payouts: DuePayout[];
  total: number;
  /** Admins: the shares wait for the client's payment (M1). Never set for a member. */
  locked?: boolean;
  /** The gig's currency, when known (final total audit #4). */
  currency?: string;
}

/** A payout the band sent that the member has not confirmed yet (M1). */
export interface AwaitingPayout {
  eventId: string;
  title: string;
  date: string;
  userId: string;
  fee: number;
  /** When the admin marked it. */
  paidAt: string;
  /** Sent 3 days ago or more: both sides are reminded. */
  overdue: boolean;
  /** Admins: when the musician said "I haven't received this" (254). */
  flaggedAt?: string;
  /** The gig's currency, when known (final total audit #4). */
  currency?: string;
}

/** A gig's currency as an ISO code, or nothing (final total audit #4). */
const gigCurrency = (g: { currency?: string | null }): { currency?: string } =>
  /^[A-Za-z]{3}$/.test(String(g.currency || '')) ? { currency: String(g.currency).toUpperCase() } : {};

const PLAYED = new Set(['confirmed', 'completed']);

/**
 * Band events that are not gigs. The gig wizards save the gig's kind
 * (club, wedding, pub…) in event_type, so a gig is any band event that is
 * not one of these.
 */
export const NOT_GIG_TYPES = ['rehearsal', 'quote'] as const;

export function isGigType(eventType: string | null | undefined): boolean {
  return !(NOT_GIG_TYPES as readonly string[]).includes((eventType || '').toLowerCase());
}

/**
 * Who is owed on a played gig: confirmed, a fee above 0, not paid yet. The
 * list (Home, Analytics, the gig's Fee & payouts) and "Mark all as paid"
 * (bw_mark_event_paid, 186) use this one rule.
 */
export function isOwedPayout(row: { status?: string | null; fee?: number | string | null; paidAt?: string | null }): boolean {
  return (row.status || '').toLowerCase() === 'confirmed' && Number(row.fee) > 0 && !row.paidAt;
}

export function payoutsDue(input: PayoutsDueInput): GigPayouts[] {
  const statusOf = new Map(input.members.map((m) => [`${m.event_id}:${m.user_id}`, (m.status || '').toLowerCase()]));
  const result: GigPayouts[] = [];

  for (const gig of input.gigs) {
    if (!gig.band_id || !isGigType(gig.event_type)) continue;
    if (!PLAYED.has((gig.status || '').toLowerCase())) continue;
    const date = gig.event_date || '';
    if (!date || !isGigOver({ date, start: gig.start_time, end: gig.end_time }, input.now)) continue;

    const payouts: DuePayout[] = [];
    for (const row of input.money) {
      if (row.event_id !== gig.id) continue;
      if (!input.isAdmin && row.user_id !== input.viewerId) continue;
      const fee = Number(row.fee);
      if (!isOwedPayout({ status: statusOf.get(`${gig.id}:${row.user_id}`), fee, paidAt: row.paid_at })) continue;
      payouts.push({ userId: row.user_id, fee });
    }
    if (payouts.length === 0) continue;
    result.push({
      eventId: gig.id,
      title: gig.title || '',
      date,
      payouts,
      total: payouts.reduce((sum, p) => sum + p.fee, 0),
      ...(input.isAdmin && input.locked?.has(gig.id) ? { locked: true } : {}),
      ...gigCurrency(gig),
    });
  }

  return result.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Payouts sent and waiting for the member's "Received" (M1): a member gets
 * only their own; an admin every musician's but their own (who pays
 * themselves has nothing to confirm). Oldest first.
 */
export function payoutsAwaiting(input: PayoutsDueInput): AwaitingPayout[] {
  const gigOf = new Map(input.gigs.filter((g) => !!g.band_id && isGigType(g.event_type)).map((g) => [g.id, g]));
  const out: AwaitingPayout[] = [];
  for (const row of input.money) {
    const gig = gigOf.get(row.event_id);
    if (!gig || !row.paid_at) continue;
    if (payoutState({ paidAt: row.paid_at, receivedAt: row.received_at }) !== 'sent') continue;
    if (input.isAdmin ? row.user_id === input.viewerId : row.user_id !== input.viewerId) continue;
    out.push({
      eventId: gig.id,
      title: gig.title || '',
      date: gig.event_date || '',
      userId: row.user_id,
      fee: Number(row.fee) || 0,
      paidAt: row.paid_at,
      overdue: receiptOverdue({ paidAt: row.paid_at, receivedAt: null }, input.now),
      ...gigCurrency(gig),
    });
  }
  return out.sort((a, b) => a.paidAt.localeCompare(b.paidAt) || a.eventId.localeCompare(b.eventId) || a.userId.localeCompare(b.userId));
}
