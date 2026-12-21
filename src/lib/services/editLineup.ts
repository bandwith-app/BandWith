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
}

const lineupOf = (rows: { user_id: string; fee?: number | null }[]) => ({
  memberUserIds: rows.map((m) => m.user_id),
  memberFeeMap: Object.fromEntries(rows.map((m) => [m.user_id, m.fee?.toString() || '0'])),
});

/** Never a cached or half-read lineup: saved back, it would overwrite fees. */
export async function readEditLineup(eventId: string): Promise<EditLineup> {
  const { data: members, error, moneyError } = await getEventMembers(eventId);
  if (!error && !moneyError) return { ...lineupOf(members ?? []), lineupKnown: true };
  // The profile join failed: the money function alone has everyone and their fee.
  if (error) {
    const money = await getEventMemberMoney([eventId]);
    if (!money.error) return { ...lineupOf(money.data), lineupKnown: true };
  }
  return { memberUserIds: [], memberFeeMap: {}, lineupKnown: false };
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
