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
 *
 * Looked at in the list (Dec 27): `read_at` alone, whatever the row is. `read`
 * does more than take the mark off: while it is false the server joins the next
 * news to the row, replaces it or takes it back, and an accepted quote has its
 * card. None of that may change because someone glanced at a list.
 */
export interface InboxRow {
  id: string;
  type: string;
  read?: boolean | null;
  read_at?: string | null;
  data?: Record<string, unknown> | null;
}

/**
 * Every notice that can ask something on its row: by its type, or by what its data says. The one list for rowState
 * (inboxAsk.ts: a kind that isn't here never asks) and for the rows the server is asked for: a question looked at,
 * with twenty newer notices, stays in the list until it is answered.
 */
export const QUESTION_KINDS = [
  { type: 'event_invite' },
  { type: 'rehearsal_poll' },
  { type: 'rehearsal_proposal' },
  { type: 'date_hold' },
  { type: 'date_hold_changed' },
  // A new date after a no.
  { key: 'kind', is: 'date_changed_declined' },
  { key: 'requires_rsvp', is: true },
  // "How do you plug in?" (361): answered on the band rider's page.
  { key: 'kind', is: 'plug_in' },
] as const;
export const canAsk = (n: Pick<InboxRow, 'type' | 'data'>): boolean =>
  QUESTION_KINDS.some((k) => ('type' in k ? n.type === k.type : n.data?.[k.key] === k.is));

/** The older rows still to do, for PostgREST's or=(…): never seen, a question, or an accepted quote (its card, financeAttention.ts). */
export const STILL_TO_DO = [
  'read_at.is.null',
  `type.in.(${[...QUESTION_KINDS.flatMap((k) => ('type' in k ? [k.type] : [])), 'quote_accepted'].join(',')})`,
  ...QUESTION_KINDS.flatMap((k) => ('key' in k ? [`data->>${k.key}.eq.${k.is}`] : [])),
].join(',');

/** Those of them that stay `read` false once opened, until the answer. */
const ANSWER_TYPES = new Set(['event_invite', 'rehearsal_poll', 'rehearsal_proposal']);

/** Does it ask for an answer, given or not? */
export const asksAnswer = (n: Pick<InboxRow, 'type' | 'data'>): boolean => ANSWER_TYPES.has(n.type) || n.data?.requires_rsvp === true || n.data?.kind === 'plug_in';

export function needsYourAnswer(n: InboxRow): boolean {
  return !n.read && asksAnswer(n);
}

/** Never opened: what the bell, the Unread filter and the app icon count. */
export const isNew = (n: Pick<InboxRow, 'read' | 'read_at'>): boolean => !n.read && !n.read_at;

/** What happened to a row on this phone: seen in the list, its page or sheet opened, or dealt with (answered, "Mark all read"). */
export type Seen = 'looked' | 'opened' | 'done';

const RANK: Record<Seen, number> = { looked: 0, opened: 1, done: 2 };
/** Already as much as that: an answer is never taken back by a later look. */
export const atLeast = (had: Seen, how: Seen): boolean => RANK[had] >= RANK[how];

/**
 * What a glance at the list says of a row. New songs are the one notice the server
 * updates in place while it is unread (337): the next songs would come into a row
 * already looked at, with no number. Read, they get a row of their own.
 */
export const lookedAs = (n: Pick<InboxRow, 'type' | 'data'>): Seen => (updatedInPlace(n) ? 'opened' : 'looked');
const updatedInPlace = (n: Pick<InboxRow, 'type' | 'data'>): boolean => n.type === 'song_added' && n.data?.kind === 'summary';
/** Which of its news were seen: 337 moves created_at each time it writes more into the row. */
export const heldAt = (n: Pick<InboxRow, 'type' | 'data'> & { created_at?: string }): string | undefined => (updatedInPlace(n) ? n.created_at : undefined);

/** The row after that. The same object when nothing changes. */
export function seenAs<T extends InboxRow>(n: T, how: Seen, at: string): T {
  const read = !!n.read || how === 'done' || (how === 'opened' && !asksAnswer(n));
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
