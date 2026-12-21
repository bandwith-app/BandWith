/**
 * A member's answer to a gig or rehearsal, told to the band's admins
 * (12-20 #288). The answer and the notice go together: the app says the
 * answer is done ("You dropped out of this event.", "You're confirmed!") only
 * once the admins were told; when the notice fails the member reads "Your
 * answer is saved. Emma wasn't told yet." with Try again. Sending again is
 * safe: every notice carries the answer's request id (data.answer_request,
 * unique per admin since migration 265), so the admins are told once.
 */
import {
  declineNotice,
  notifyAdminsOfAnswer,
  notifyMemberDeclined,
  notifyMemberDroppedOut,
} from '@/lib/services/notifications';
import { personFirstName } from '@/lib/personName';

export interface AnswerNoticeInput {
  bandId: string;
  eventId: string;
  title: string;
  eventType: string;
  /** The day answered (YYYY-MM-DD), for the notice's text. */
  date?: string;
  memberName: string;
  memberUserId: string;
  status: 'confirmed' | 'declined';
  /** The answer it replaced on the server: the same answer again tells nobody. */
  previousStatus?: string | null;
  /** The answer's request id (265): told once per admin, however often it is sent. */
  requestId?: string;
  /** The member's note with a no (the RSVP sheet's), shown to the admins. */
  note?: string;
}

/** 'told': the admins have it (or there is nobody to tell); 'none': nothing changed; 'failed': not told. */
export type AnswerNoticeOutcome = { kind: 'told' | 'none' | 'failed' };

export async function sendAnswerNotice(r: AnswerNoticeInput): Promise<AnswerNoticeOutcome> {
  const once = { answerRequest: r.requestId };
  try {
    if (r.status === 'confirmed') {
      // Already going: the admins were told the first time.
      if (r.previousStatus === 'confirmed') return { kind: 'none' };
      const { error } = await notifyAdminsOfAnswer(r.bandId, r.eventId, r.title, r.eventType || 'gig', r.memberName, r.memberUserId, 'confirmed', once);
      return { kind: error ? 'failed' : 'told' };
    }
    // Already out: the admins were told the first time.
    if (r.previousStatus === 'declined') return { kind: 'none' };
    // UX audit B-13: "dropped out" only after a Going; an invite never accepted is a calm decline.
    const { error } = declineNotice(r.previousStatus) === 'dropout'
      ? await notifyMemberDroppedOut(r.bandId, r.eventId, r.title, r.date || '', r.memberName, r.memberUserId, once)
      : await notifyMemberDeclined(r.bandId, r.eventId, r.title, r.date || '', r.memberName, r.memberUserId, r.note, once);
    return { kind: error ? 'failed' : 'told' };
  } catch {
    // No signal, a refused request: the answer is saved, the notice is not.
    return { kind: 'failed' };
  }
}

interface BandMemberLike {
  user_id?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  profile?: { full_name?: string | null; email?: string | null } | null;
}

/** First names of the band's active admins other than the member (who a notice goes to). */
export function adminNamesToTell(members: BandMemberLike[] | null | undefined, memberUserId: string | undefined): string[] {
  return (members || [])
    .filter((m) => m.role === 'admin' && m.is_active !== false && !!m.user_id && m.user_id !== memberUserId)
    .map((m) => personFirstName(m.profile ?? {}, ''))
    .filter(Boolean);
}

/** What the member reads when the notice failed: one admin by first name, else "the admins". */
export function answerNoticeFailedText(t: (key: string, vars?: Record<string, string | number>) => string, adminNames: string[]): string {
  return adminNames.length === 1
    ? t("Your answer is saved. {name} wasn't told yet.", { name: adminNames[0] })
    : t("Your answer is saved. The admins weren't told yet.");
}
