/** The lineup of a gig being edited: read for the form, and what its save writes. */
import { getEventMembers } from '@/lib/services/events';
import { getEventMemberMoney, type LineupRow } from '@/lib/services/eventMemberMoney';

export interface EditLineup {
  memberUserIds: string[];
  memberFeeMap: Record<string, string>;
  /** Review L5: false when every read of the lineup failed (then nobody is "kept meanwhile"). */
  lineupKnown: boolean;
}

const lineupOf = (rows: { user_id: string; fee?: number | null }[]) => ({
  memberUserIds: rows.map((m) => m.user_id),
  memberFeeMap: Object.fromEntries(rows.map((m) => [m.user_id, m.fee?.toString() || '0'])),
});

export async function readEditLineup(eventId: string, cached?: { userId: string; fee?: number }[]): Promise<EditLineup> {
  // Try getEventMembers (has profile join)
  const { data: members, error: membersErr } = await getEventMembers(eventId);
  let lineupKnown = !membersErr;
  if (members?.length) return { ...lineupOf(members), lineupKnown };
  // Fallback 1: simple query without profile join
  const { data: rawMembers, error: rawErr } = await getEventMemberMoney([eventId]);
  if (!rawErr) lineupKnown = true;
  if (rawMembers?.length) return { ...lineupOf(rawMembers), lineupKnown };
  // Fallback 2: the cached lineup
  return { ...lineupOf((cached ?? []).map((m) => ({ user_id: m.userId, fee: m.fee }))), lineupKnown };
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
  const gone: string[] = [];
  const rows = members.map((m) => ({
    event_id: eventId,
    user_id: m.id,
    role: m.role || null,
    fee: parseFloat(String(m.fee)) || 0,
    status: existing.get(m.id) || (m.id === meId ? 'confirmed' : 'pending'),
  }));
  const added = members.map((m) => m.id).filter((id) => !existing.has(id) && id !== meId);
  return { rows, added, gone };
}
