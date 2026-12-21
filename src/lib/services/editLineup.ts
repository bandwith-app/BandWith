/** The lineup of a gig being edited: read for the form, and what its save writes. */
import { getEventMembers } from '@/lib/services/events';
import { getEventMemberMoney, type LineupRow } from '@/lib/services/eventMemberMoney';
import { lineupDiff } from '@/lib/offline/eventExtras';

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

/**
 * What an online save writes on the lineup: the rows (everyone keeps their
 * RSVP), who is new (to invite), and who is left out. `existing`: user id →
 * status on the server now. `base`: the lineup the form opened with.
 */
export function onlineLineup(
  eventId: string,
  members: { id: string; role?: string | null; fee?: string | number | null }[],
  existing: ReadonlyMap<string, string>,
  base: readonly string[] | null,
  meId?: string,
): { rows: (LineupRow & { event_id: string })[]; added: string[]; gone: string[] } {
  // As offline (lineupDiff): who another admin removed meanwhile is not put back.
  const { rows: kept } = lineupDiff(
    [...existing].map(([user_id, status]) => ({ user_id, status })),
    members.map((m) => ({
      user_id: m.id,
      role: m.role || null,
      fee: parseFloat(String(m.fee)) || 0,
      status: m.id === meId ? 'confirmed' : 'pending',
    })),
    base,
  );
  const rows = kept.map((r) => ({ ...r, event_id: eventId }));
  const written = new Set(rows.map((r) => r.user_id));
  return {
    rows,
    added: rows.map((r) => r.user_id).filter((id) => !existing.has(id) && id !== meId),
    gone: members.map((m) => m.id).filter((id) => !written.has(id)),
  };
}
