/**
 * Invites that were refused after the lineup saved (Dec 20 feedback 78): kept
 * on the event's page, with Try again that only sends them. Never "Gig
 * created" or "Saved" alone while someone has not been told.
 */
import { supabase } from '@/lib/supabase';
import { isCancelledNow } from '@/lib/services/cancelledMeanwhile';
import { getEventMemberMoney } from '@/lib/services/eventMemberMoney';
import { accountEpoch } from '@/lib/deviceAccount';
import { dropUnsavedPart, putUnsavedPart, unsavedParts } from '@/lib/unsavedEventParts';

/** The event as it is when the invites are sent again. */
export interface EventNow {
  title: string;
  date: string;
  time: string | null;
  venue?: string;
  /** Each person's fee by user id: it may have changed since (#742 T3). */
  fees: Record<string, number>;
}

/** The fees an invite names: as saved now, for one sent later. "To be discussed" only while there is none. */
export function inviteFees(typed: Record<string, number>, feeTbd: boolean, now?: Pick<EventNow, 'fees'>): { memberFees: Record<string, number>; feeTbd: boolean } {
  if (!now) return { memberFees: typed, feeTbd };
  return { memberFees: now.fees, feeTbd: feeTbd && !Object.values(now.fees).some((fee) => fee > 0) };
}

/** The saved fees of an event, by user id. Null: could not be read. */
export const savedFees = (eventId: string): Promise<Record<string, number> | null> => readFees(eventId).catch(() => null);

/** The same, throwing why they could not be read. */
export async function readFees(eventId: string): Promise<Record<string, number>> {
  const { data, error } = await getEventMemberMoney([eventId]);
  if (error) throw error;
  return Object.fromEntries(data.filter((r) => r.fee).map((r) => [r.user_id, Number(r.fee)]));
}

/** Writes the invites; notifyEventMembersCreated answers { error }, it does not throw. */
export type SendInvites = (ids: string[], now?: EventNow) => Promise<{ error: unknown } | void>;

export interface InviteOptions {
  /** `ids` is the whole band (a rehearsal with no list): there may be no lineup to check them against. */
  wholeBand?: boolean;
  /** accountEpoch() as the save began: its account left meanwhile, nothing is sent or kept as the next one. */
  epoch?: number;
}

async function sent(epoch: number, send: SendInvites, ids: string[], now?: EventNow): Promise<boolean> {
  if (epoch !== accountEpoch()) return false;
  try {
    return !(await send(ids, now))?.error;
  } catch (err) {
    console.error('Notify error:', err);
    return false;
  }
}

/**
 * Sends the invites to `ids` (none: the whole band, a rehearsal with no list).
 * Refused: kept for the event, and false. Nobody is invited to an event that
 * is cancelled (audit of #760): put back, the server asks who was added (290).
 */
export async function sendOrKeepInvites(eventId: string, ids: string[], send: SendInvites, actorId: string, options: InviteOptions = {}): Promise<boolean> {
  // Read before anything is awaited: an account that changes meanwhile is noticed.
  const epoch = options.epoch ?? accountEpoch();
  // Not readable: the invites meet the same and are kept.
  const cancelled = await isCancelledNow(eventId).catch(() => false);
  if (epoch !== accountEpoch()) return false;
  if (cancelled) {
    invitesSent(eventId, ids);
    return true;
  }
  if (await sent(epoch, send, ids)) {
    invitesSent(eventId, ids);
    return true;
  }
  // Its account left meanwhile: not kept for the next one.
  if (epoch !== accountEpoch()) return false;
  const kept = unsavedParts(eventId).find((p) => p.key === 'invites');
  const wholeBand = !!options.wholeBand || (!!kept && !!meta.get(kept)?.wholeBand);
  keepInvites(eventId, [...new Set([...(kept?.ids ?? []), ...ids.filter((id) => id !== actorId)])], { send, wholeBand, epoch });
  return false;
}

/** These people (none given: all of them) have been told since: they are not told again. */
export function invitesSent(eventId: string, ids?: string[]): void {
  const part = unsavedParts(eventId).find((p) => p.key === 'invites');
  if (!part?.ids) return;
  const left = ids ? part.ids.filter((id) => !ids.includes(id)) : [];
  if (left.length === 0) dropUnsavedPart(eventId, 'invites');
  else if (left.length < part.ids.length) keepInvites(eventId, left, meta.get(part)!);
}

interface Kept { send: SendInvites; wholeBand: boolean; epoch: number }
const meta = new WeakMap<object, Kept>();

async function eventNow(eventId: string): Promise<EventNow | null> {
  const { data, error } = await supabase.from('events').select('title, event_date, start_time, venue_name').eq('id', eventId).maybeSingle();
  if (error || !data) return null;
  const fees = await savedFees(eventId);
  if (!fees) return null;
  const e = data as { title?: string | null; event_date: string; start_time?: string | null; venue_name?: string | null };
  return { title: e.title || 'Event', date: e.event_date, time: e.start_time ? e.start_time.slice(0, 5) : null, venue: e.venue_name || undefined, fees };
}

function keepInvites(eventId: string, ids: string[], kept: Kept): void {
  const { send, wholeBand, epoch } = kept;
  const part = {
    key: 'invites' as const,
    ids,
    count: ids.length,
    retry: async () => {
      const now = await eventNow(eventId);
      if (!now) return false;
      // The band could not be listed when this was kept: the whole band.
      if (ids.length === 0) return sent(epoch, send, [], now);
      // Only who is still on the lineup and has not answered.
      const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
      if (error) return false;
      const rows = (data || []) as { user_id: string; status?: string | null }[];
      const waiting = new Set(rows.filter((r) => (r.status || 'pending') === 'pending').map((r) => r.user_id));
      const still = wholeBand && rows.length === 0 ? ids : ids.filter((id) => waiting.has(id));
      // An empty list would mean the whole band.
      return still.length === 0 ? true : sent(epoch, send, still, now);
    },
  };
  meta.set(part, kept);
  putUnsavedPart(eventId, part, epoch);
}
