/**
 * What in the inbox still waits for my answer (UX audit B-16; 12-20 #229).
 * Unanswered gig invitations and rehearsal polls (unread until answered),
 * and anything else unread that asks for an RSVP. They sit under "Needs your
 * answer", "Mark all read" leaves them and "Clear all" keeps them.
 */
export interface InboxRow {
  id: string;
  type: string;
  read?: boolean | null;
  data?: Record<string, unknown> | null;
}

const ANSWER_TYPES = new Set(['event_invite', 'rehearsal_poll', 'rehearsal_proposal']);

export function needsYourAnswer(n: InboxRow): boolean {
  if (n.read) return false;
  return ANSWER_TYPES.has(n.type) || n.data?.requires_rsvp === true;
}

/** "Clear all": the ids it removes, and the rows it keeps (they still need my answer). */
export function clearAllSplit<T extends InboxRow>(rows: T[]): { clear: string[]; keep: T[] } {
  const clear: string[] = [];
  const keep: T[] = [];
  for (const n of rows) {
    if (needsYourAnswer(n)) keep.push(n);
    else clear.push(n.id);
  }
  return { clear, keep };
}
