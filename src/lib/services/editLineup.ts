/** The lineup of a gig being edited: read for the form, and what its save writes. */
import { getEventMembers } from '@/lib/services/events';
import { getEventMemberMoney, type LineupRow } from '@/lib/services/eventMemberMoney';
import { waitingFees } from '@/lib/offline/syncQueue';

export interface EditLineup {
  memberUserIds: string[];
  memberFeeMap: Record<string, string>;
  /**
   * false: the lineup or its fees could not be read (#118). The form then
   * keeps the lineup closed and the save writes nothing on it.
   */
  lineupKnown: boolean;
  /**
   * The read failed: this is the copy this phone kept, with its fees. The save
   * sends only what the admin changes against it (lineupChanges).
   */
  lineupFromCopy?: boolean;
}

/** A person as this phone keeps them (AuthenticatedApp's eventMembersMap). */
export type CachedMember = { userId: string; fee?: number | null };

/** The copy, only when everyone in it has a fee (one read without the money has none). */
const copyOf = (cached?: readonly CachedMember[]) =>
  cached?.length && cached.every((m) => m.fee != null)
    ? lineupOf(cached.map((m) => ({ user_id: m.userId, fee: m.fee })))
    : null;

const lineupOf = (rows: { user_id: string; fee?: number | null }[]) => ({
  memberUserIds: rows.map((m) => m.user_id),
  memberFeeMap: Object.fromEntries(rows.map((m) => [m.user_id, m.fee?.toString() || '0'])),
});

/**
 * A cached or half-read lineup is never saved back whole: it would overwrite
 * fees. `cached` is used only as a copy to change (lineupFromCopy).
 */
export async function readEditLineup(eventId: string, cached?: readonly CachedMember[]): Promise<EditLineup> {
  const lineup = await readOrCopy(eventId, cached);
  // Their own fees still waiting in the queue: the form starts from them, as the sheets do (282).
  const waiting = await waitingFees(eventId).catch(() => null);
  waiting?.members.forEach((fee, id) => {
    if (id in lineup.memberFeeMap) lineup.memberFeeMap[id] = String(fee);
  });
  return lineup;
}

async function readOrCopy(eventId: string, cached?: readonly CachedMember[]): Promise<EditLineup> {
  const copy = copyOf(cached);
  // A gig not sent yet lives on this phone only: its copy is the lineup.
  if (eventId.startsWith('offline_') && copy) return { ...copy, lineupKnown: true };
  const { data: members, error, moneyError } = await getEventMembers(eventId);
  if (!error && !moneyError) return { ...lineupOf(members ?? []), lineupKnown: true };
  // The profile join failed: the money function alone has everyone and their fee.
  if (error) {
    const money = await getEventMemberMoney([eventId]);
    if (!money.error) return { ...lineupOf(money.data), lineupKnown: true };
  }
  if (copy) return { ...copy, lineupKnown: true, lineupFromCopy: true };
  return { memberUserIds: [], memberFeeMap: {}, lineupKnown: false };
}

/** What the admin changed against a copy, in the shape the offline queue replays. */
export interface LineupChanges {
  /** People added (with their part), and people whose fee was changed (no part: the server's stays). */
  rows: LineupRow[];
  /** Who was taken off, and whose fee was changed (not put back if removed meanwhile). */
  base: string[];
  /** The change to the extra band fee. */
  extra: number;
}

const amount = (v: unknown): number => parseFloat(String(v ?? '')) || 0;

export function lineupChanges(
  opened: { memberUserIds?: readonly string[]; memberFeeMap?: Record<string, string> },
  now: { id: string; role?: string | null; fee?: string | number | null }[],
  extra = 0,
  meId?: string,
): LineupChanges {
  const before = opened.memberUserIds ?? [];
  const had = new Set(before);
  const added = now.filter((m) => !had.has(m.id));
  const changed = now.filter((m) => had.has(m.id) && amount(m.fee) !== amount(opened.memberFeeMap?.[m.id]));
  const kept = new Set(now.map((m) => m.id));
  return {
    rows: [
      ...added.map((m) => ({ user_id: m.id, role: m.role || null, fee: amount(m.fee), status: m.id === meId ? 'confirmed' : 'pending' })),
      ...changed.map((m) => ({ user_id: m.id, fee: amount(m.fee) })),
    ],
    base: [...before.filter((id) => !kept.has(id)), ...changed.map((m) => m.id)],
    extra,
  };
}
