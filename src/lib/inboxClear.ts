/**
 * What in the inbox still waits for my answer (UX audit B-16; 12-20 #229).
 * Unanswered gig invitations and rehearsal polls (unread until answered),
 * and anything else unread that asks for an RSVP. They sit under "Needs your
 * answer", "Mark all read" leaves them and "Clear all" keeps them.
 *
 * Opened and answered are two things (owner, Dec 22). `read`: done with
 * (news opened, a question answered). `read_at` on a row still unread: opened,
 * its answer still missing. Opening takes a row off every number (the bell,
 * the Unread filter, the app icon); only the answer takes it off "Needs your
 * answer". Both columns were there already, and app versions from before look
 * at `read` alone: for them such a row is unread, as it always was.
 */
export interface InboxRow {
  id: string;
  type: string;
  read?: boolean | null;
  read_at?: string | null;
  data?: Record<string, unknown> | null;
}

const ANSWER_TYPES = new Set(['event_invite', 'rehearsal_poll', 'rehearsal_proposal']);

/** Does it ask for an answer, given or not? */
export const asksAnswer = (n: Pick<InboxRow, 'type' | 'data'>): boolean => ANSWER_TYPES.has(n.type) || n.data?.requires_rsvp === true;

export function needsYourAnswer(n: InboxRow): boolean {
  return !n.read && asksAnswer(n);
}

/** Never opened: what the bell, the Unread filter and the app icon count. */
export const isNew = (n: Pick<InboxRow, 'read' | 'read_at'>): boolean => !n.read && !n.read_at;

/** What happened to a row on this phone: its page or sheet was opened, or it was dealt with (answered, "Mark all read"). */
export type Seen = 'opened' | 'done';

/** The row after that. The same object when nothing changes. */
export function seenAs<T extends InboxRow>(n: T, how: Seen, at: string): T {
  const read = n.read || how === 'done' || !asksAnswer(n);
  if (read === !!n.read && (read || n.read_at)) return n;
  return { ...n, read, read_at: n.read_at ?? at };
}

/** One row standing for two copies: new while either is, done once both are. */
export function foldSeen(a: Pick<InboxRow, 'read' | 'read_at'>, b: Pick<InboxRow, 'read' | 'read_at'>): { read: boolean; read_at?: string } {
  const read = !!a.read && !!b.read;
  const at = a.read_at ?? b.read_at ?? undefined;
  return isNew(a) || isNew(b) ? { read: false, read_at: undefined } : { read, read_at: at };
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
