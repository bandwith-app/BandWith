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
  notifyMemberNote,
} from '@/lib/services/notifications';
import { deviceAccount, isDeviceAccount } from '@/lib/deviceAccount';
import { hold } from '@/lib/heldWrites';
import type { QueuedRsvp } from '@/lib/offline/syncQueue';
import { personFirstName } from '@/lib/personName';
import { getOwnInviteStatus } from '@/lib/services/inviteResponse';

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
  /** The member's note (the RSVP sheet's), shown to the admins with the answer, or on its own. */
  note?: string;
  /** The answer is for every date of a repeating rehearsal: the admins read so. */
  allDates?: boolean;
}

/** The notice of an answer kept on this phone and sent now: its note goes with it (case 116). */
export const answerNoticeInput = (r: QueuedRsvp, member: { name: string; userId: string; bandId?: string }): AnswerNoticeInput => ({
  bandId: r.bandId || member.bandId || '', eventId: r.eventId, title: r.title || '', eventType: r.eventType || 'gig', date: r.date || '',
  memberName: member.name, memberUserId: member.userId, status: r.status, previousStatus: r.previousStatus, requestId: r.requestId,
  note: r.note, ...(r.series?.repeats ? { allDates: true } : {}),
});

/** 'told': the admins have it (or there is nobody to tell); 'none': nothing changed; 'failed': not told. */
export type AnswerNoticeOutcome = { kind: 'told' | 'none' | 'failed' };

/** A notice that hangs (a stalled connection) counts as not told after this long. */
export const NOTICE_TIMEOUT_MS = 15_000;

export async function sendAnswerNotice(r: AnswerNoticeInput, opts: { resend?: boolean } = {}): Promise<AnswerNoticeOutcome> {
  // The app closed before the admins were told: they are when it opens again (offline/handOver.ts).
  const held = opts.resend || !r.eventId || deviceAccount() !== r.memberUserId || (r.previousStatus === r.status && !r.note?.trim())
    ? null
    : hold({ kind: 'tap', key: `untold:${r.eventId}`, type: 'untold', payload: r });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Sent>((res) => {
    timer = setTimeout(() => res({ kind: 'failed' }), NOTICE_TIMEOUT_MS);
  });
  // A note on an answer whose own notice never went: that notice goes now, with the note.
  const untold = r.note?.trim() && r.previousStatus === r.status
    ? readUntold(r.memberUserId).find((x) => x.eventId === r.eventId && x.status === r.status)
    : undefined;
  const input = untold ? { ...r, previousStatus: untold.previousStatus } : r;
  const sent = await Promise.race([sendOnce(input), late]);
  clearTimeout(timer);
  settleUntold(input, sent, !!opts.resend);
  held?.done();
  return { kind: sent.kind };
}

type Sent = AnswerNoticeOutcome & { error?: unknown };

/**
 * Not told: kept on this device (per account, `bw:untold_answers:<uid>`: a
 * sign-out tries it once more, then keeps it for that account's next sign-in;
 * deleting the account clears it) and sent again on reconnect or the next launch, so a missed Try again never leaves the admins without it (told
 * once: the same request id). One per event: the newest answer wins, so an old
 * Going never reaches the admins after a drop out that did.
 */
function settleUntold(r: AnswerNoticeInput, sent: Sent, resend: boolean) {
  if (!r.memberUserId || !r.eventId) return;
  const list = readUntold(r.memberUserId);
  const others = list.filter((x) => x.eventId !== r.eventId);
  const kept = list.find((x) => x.eventId === r.eventId);
  // A kept notice sent again settles only itself: a newer answer kept meanwhile stays as it is.
  if (resend) {
    if (kept && sameRequest(kept, r) && sent.kind !== 'failed') writeUntold(r.memberUserId, others);
    else if (kept && sameRequest(kept, r) && refusedForGood(sent.error)) writeUntold(r.memberUserId, others);
    return;
  }
  if (sent.kind === 'failed' && !refusedForGood(sent.error)) {
    writeUntold(r.memberUserId, [...others, { ...r, keptAt: new Date().toISOString() }]);
  } else if (sent.kind === 'none' && kept && kept.status === r.status) {
    // The same answer again: the kept one (its own request) still has to be told.
  } else if (kept) {
    writeUntold(r.memberUserId, others);
  }
}

/** The server said no for good (not a member any more, the event gone): sending again can't help. */
function refusedForGood(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null | undefined;
  return !!e && (['42501', '23503', '22P02'].includes(String(e.code ?? '')) || /row-level security/i.test(String(e.message ?? '')));
}

type KeptAnswer = AnswerNoticeInput & { keptAt?: string };
const UNTOLD_PREFIX = 'bw:untold_answers:';
const KEEP_DAYS = 7;
const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Kept notices still worth sending: at most a week old, and not for a day already past. */
function readUntold(memberUserId: string): KeptAnswer[] {
  try {
    const list = JSON.parse(localStorage.getItem(UNTOLD_PREFIX + memberUserId) || '[]');
    if (!Array.isArray(list)) return [];
    const now = Date.now();
    const today = localDay(new Date());
    return (list as KeptAnswer[]).filter((x) => {
      const at = Date.parse(x.keptAt || '');
      if (!Number.isNaN(at) && now - at > KEEP_DAYS * 86_400_000) return false;
      return !x.date || x.date.slice(0, 10) >= today;
    });
  } catch {
    return [];
  }
}

function writeUntold(memberUserId: string, list: KeptAnswer[]) {
  try {
    if (list.length) localStorage.setItem(UNTOLD_PREFIX + memberUserId, JSON.stringify(list.slice(-50)));
    else localStorage.removeItem(UNTOLD_PREFIX + memberUserId);
  } catch {
    /* storage blocked: Try again still works */
  }
  untoldListeners.forEach((l) => l());
}

const untoldListeners = new Set<() => void>();
/** Told or kept: the lists that show it follow (useUntoldAnswers). */
export function onUntoldChange(fn: () => void): () => void {
  untoldListeners.add(fn);
  return () => {
    untoldListeners.delete(fn);
  };
}
/** What is kept for this account, as written. */
export function untoldRaw(memberUserId: string | null | undefined): string | null {
  try {
    return memberUserId ? localStorage.getItem(UNTOLD_PREFIX + memberUserId) : null;
  } catch {
    return null;
  }
}

const sameRequest = (a: AnswerNoticeInput, b: AnswerNoticeInput) => (a.requestId ?? a.status) === (b.requestId ?? b.status) && a.status === b.status;

/** The app was closed while its admins were being told: kept as not told. */
export function keepUntold(r: AnswerNoticeInput): void {
  writeUntold(r.memberUserId, [...readUntold(r.memberUserId).filter((x) => x.eventId !== r.eventId), { ...r, keptAt: new Date().toISOString() }]);
}

/** A new answer to this event (saved, or waiting on this phone): the notice kept for an older one goes. */
export function forgetUntoldFor(memberUserId: string | undefined, eventId: string | undefined) {
  if (!memberUserId || !eventId) return;
  const list = readUntold(memberUserId);
  if (list.some((x) => x.eventId === eventId)) writeUntold(memberUserId, list.filter((x) => x.eventId !== eventId));
}

/** This member's notices kept as not told. */
export function untoldAnswers(memberUserId: string): AnswerNoticeInput[] {
  return readUntold(memberUserId);
}

/**
 * Sends this member's kept notices again (on reconnect, at launch). How many
 * went: the app says so then; the ones that fail again stay kept.
 */
const resending = new Set<string>();

export async function resendUntold(memberUserId: string): Promise<{ told: number; failed: number }> {
  // One at a time (launch and reconnect can come together), per account.
  if (resending.has(memberUserId)) return { told: 0, failed: 0 };
  resending.add(memberUserId);
  try {
    return await resendEach(memberUserId);
  } finally {
    resending.delete(memberUserId);
  }
}

async function resendEach(memberUserId: string): Promise<{ told: number; failed: number }> {
  let told = 0;
  let failed = 0;
  for (const snap of untoldAnswers(memberUserId)) {
    // Read again before each: a newer answer may have replaced or cleared it meanwhile.
    const kept = readUntold(memberUserId).find((x) => x.eventId === snap.eventId);
    if (!kept || !sameRequest(kept, snap)) continue;
    // The answer moved on since (the date moved and it was asked again, or answered on another
    // device): its notice would tell the admins something no longer true. Unknown (no signal): sent.
    const now = await statusOrUnknown(kept.eventId, memberUserId);
    // Signed out meanwhile: the rest waits for this account (its rows can't be read as anybody else).
    if (!isDeviceAccount(memberUserId)) return { told, failed: failed + 1 };
    if (now === null || (now !== undefined && now !== kept.status)) {
      forgetUntoldFor(memberUserId, kept.eventId);
      continue;
    }
    const { keptAt: _keptAt, ...r } = kept;
    const o = await sendAnswerNotice(r, { resend: true });
    if (o.kind === 'failed') failed++;
    else if (o.kind === 'told') told++;
  }
  return { told, failed };
}

/** The member's answer now; unknown (undefined) when it can't be read in time (a stalled connection). */
async function statusOrUnknown(eventId: string, memberUserId: string): Promise<string | null | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((res) => {
    timer = setTimeout(() => res(undefined), NOTICE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([getOwnInviteStatus(eventId, memberUserId).catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function sendOnce(r: AnswerNoticeInput): Promise<Sent> {
  const note = r.note?.trim() || undefined;
  const once = { answerRequest: r.requestId, ...(note ? { note } : {}), ...(r.allDates ? { allDates: true } : {}) };
  // No event: nobody to tell. (No band given: answerRecipients reads the event's.)
  if (!r.eventId) return { kind: 'none' };
  // Never sent as another person (Try again pressed, or a send under way, as the account changed): kept for theirs.
  if (!isDeviceAccount(r.memberUserId)) return { kind: 'failed' };
  try {
    // The answer itself was told the first time: only a note written since is new (case 116).
    if (r.previousStatus === r.status) {
      if (!note) return { kind: 'none' };
      const { error } = await notifyMemberNote(r.bandId, r.eventId, r.title, r.date || '', r.memberName, r.memberUserId, r.status, note, { answerRequest: r.requestId });
      return error ? { kind: 'failed', error } : { kind: 'told' };
    }
    if (r.status === 'confirmed') {
      const { error } = await notifyAdminsOfAnswer(r.bandId, r.eventId, r.title, r.eventType || 'gig', r.memberName, r.memberUserId, 'confirmed', once);
      return error ? { kind: 'failed', error } : { kind: 'told' };
    }
    // UX audit B-13: "dropped out" only after a Going; an invite never accepted is a calm decline.
    const { error } = declineNotice(r.previousStatus) === 'dropout'
      ? await notifyMemberDroppedOut(r.bandId, r.eventId, r.title, r.date || '', r.memberName, r.memberUserId, once)
      : await notifyMemberDeclined(r.bandId, r.eventId, r.title, r.date || '', r.memberName, r.memberUserId, note, once);
    return error ? { kind: 'failed', error } : { kind: 'told' };
  } catch (error) {
    // No signal, a refused request: the answer is saved, the notice is not.
    return { kind: 'failed', error };
  }
}

interface BandMemberLike {
  user_id?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  profile?: { full_name?: string | null; email?: string | null } | null;
}

/**
 * First names of the band's active admins other than the member (who a notice
 * goes to). Empty when one of them has no name to show: then "the admins".
 */
export function adminNamesToTell(members: BandMemberLike[] | null | undefined, memberUserId: string | undefined): string[] {
  const names = (members || [])
    .filter((m) => m.role === 'admin' && m.is_active !== false && !!m.user_id && m.user_id !== memberUserId)
    // A real name only: never an email address in the message.
    .map((m) => personFirstName({ full_name: m.profile?.full_name }, ''));
  return names.every(Boolean) ? names : [];
}

/** What the member reads when the notice failed: one admin by first name, else "the admins". */
export function answerNoticeFailedText(t: (key: string, vars?: Record<string, string | number>) => string, adminNames: string[]): string {
  return adminNames.length === 1
    ? t("Your answer is saved. {name} wasn't told yet.", { name: adminNames[0] })
    : t("Your answer is saved. The admins weren't told yet.");
}

export interface AnswerToast {
  message: string;
  type: 'success' | 'error';
  duration?: number;
  /** Offer Try again (sends the same answers' notices again). */
  retry: boolean;
}

/**
 * The toast after one or more answers (#288): `done` in green when every
 * notice went (or there was nobody to tell); otherwise the "wasn't told yet"
 * error with Try again, naming the one admin only for a single answer.
 */
export function answerDoneToast(
  t: (key: string, vars?: Record<string, string | number>) => string,
  outcomes: AnswerNoticeOutcome[],
  done: string,
  adminNames: string[],
): AnswerToast {
  const failed = outcomes.filter((o) => o.kind === 'failed').length;
  if (failed === 0) return { message: done, type: 'success', retry: false };
  return { message: answerNoticeFailedText(t, outcomes.length === 1 ? adminNames : []), type: 'error', duration: 30000, retry: true };
}
