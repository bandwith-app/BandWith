import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { answerResidencyInvite } from './residency';
import { residencyErrorText } from '@/lib/residency';
import { markAsRead } from './notifications';
import { answerWaits, sendOrQueueRsvp, type RsvpMeta } from '@/lib/offline/rsvpQueue';
import { eventStartTime, isResidencyInvite, type InviteWhen } from '@/lib/inviteWhen';
import { isGigOver, isSurelyOver } from '@/lib/gigTiming';
import { UserError } from '@/lib/userError';

/** The answer was not saved; the message is translated and safe to show. */
export class InviteResponseError extends UserError {}

/**
 * What became of the answer. `sent`: saved; `changed` is false when that was already the answer
 * (the caller tells no one again: no second "is going" / "dropped out"), `previous` is the answer
 * it replaced on the server, `requestId` the request the admins' notice is for (sent once: rev4 #7).
 * `queued`: no reply came (or no signal), kept on this phone and sent again as itself (rev4 #6): the
 * admins hear then. `overtaken`: a newer answer given on this phone since stands.
 */
export type OwnInviteAnswer =
  | { kind: 'sent'; changed: boolean; previous: string | null; requestId?: string }
  | { kind: 'queued' }
  | { kind: 'overtaken' };

/**
 * Records the signed-in user's own answer to an event invite (notification RSVP sheet, inbox
 * Going / Can't make it): the same way as Event Detail's (rsvpQueue). Throws InviteResponseError
 * when nothing was saved or kept (removed from the event, event deleted, moved, invited again), so
 * the caller neither tells the admins nor shows the answer as sent.
 */
export const respondToOwnInvite = async (
  eventId: string,
  userId: string,
  status: 'confirmed' | 'declined',
  /** The day and time the sheet showed (H12), read from the event: written only if it is still on them. */
  shown?: InviteWhen,
  /**
   * When the invitation answered was made (rev2 #7): a row made after it is another invitation.
   * The rest is what a kept answer needs later (the admins' notice, the answer shown before, the
   * row as this phone last read it), and the note written with it: kept, it waits with the answer.
   */
  opts: { invitedAt?: string } & Pick<RsvpMeta, 'title' | 'bandId' | 'eventType' | 'previousStatus' | 'seenAt' | 'note'> = {},
): Promise<OwnInviteAnswer> => {
  // Only for a day and time read from the event, never the notification's copy (rev2 #1).
  if (shown?.source !== 'event') throw new InviteResponseError(t('Check your connection and try again.'));
  const outcome = await sendOrQueueRsvp({
    owner: userId,
    membershipId: '',
    status,
    online: true,
    meta: {
      eventId, title: opts.title, bandId: opts.bandId, eventType: opts.eventType,
      date: shown.date, startTime: shown.time ?? null, previousStatus: opts.previousStatus,
      // As the member saw the row (rev5 of #703 #3); none known: not answered yet (rev6 #3 #4).
      seenAt: opts.seenAt ?? null, invitedAt: opts.invitedAt, series: shown.series,
      ...(opts.note ? { note: opts.note } : {}),
    },
  });
  if (outcome.kind === 'sent') return { kind: 'sent', changed: !outcome.unchanged, previous: outcome.previous ?? null, requestId: outcome.requestId };
  if (outcome.kind === 'queued' || outcome.kind === 'overtaken') return { kind: outcome.kind };
  const code = outcome.kind === 'refused' ? (outcome.error as { code?: string } | null)?.code : undefined;
  if (code === 'BW_RSVP_DATE_MOVED') {
    throw new InviteResponseError(t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: t('This event') }));
  }
  if (code === 'BW_RSVP_SUPERSEDED') {
    throw new InviteResponseError(t('Your answer to {title} wasn’t sent: the invitation changed since. Open it to answer again.', { title: t('this event') }));
  }
  if (code === 'BW_RSVP_REFUSED') throw new InviteResponseError(t('You are no longer on this event, so there is nothing to answer.'));
  throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
};

/**
 * A residency invite answered from the inbox (Codex audit 12-17 #2): one
 * answer for the invite's nights (263's bw_answer_gig_series_invite, Codex
 * delta 12-17 H10: only those nights), which also tells the admins once.
 * Throws InviteResponseError when nothing was saved.
 */
export const respondToOwnResidencyInvite = async (
  seriesId: string,
  eventIds: string[],
  cant: string[],
  today: string,
  notificationId?: string,
  /** Case 103: the day each night had on screen; one moved since: nothing is written. */
  seen?: Record<string, string>,
): Promise<{ nights: number; in: number; out: number }> => {
  const r = await answerResidencyInvite(seriesId, eventIds, cant, today, seen);
  if (r.data?.moved?.length) throw new InviteResponseError(t('The date changed. Check it and answer again.'));
  if (r.error || !r.data) {
    // Codex round 4 (#701): nothing left to answer (its nights were cancelled
    // or changed) is final: the invite is closed, or the launch pop-up asks
    // for it again forever. Any other failure leaves it to answer.
    if (notificationId && /invite_gone/.test(r.error?.message ?? '')) await markAsRead(notificationId);
    throw new InviteResponseError(residencyErrorText(r.error?.message));
  }
  // Final total audit 12-18 #5: a Going confirms only nights still waiting (263); nights the
  // member declined stay declined. None confirmed is said, never a silent success.
  if (cant.length === 0 && Number(r.data.in) === 0 && Number(r.data.nights) > 0) {
    throw new InviteResponseError(t('You said you can’t make these nights, so Going isn’t available here. Ask an admin to add you back.'));
  }
  return r.data;
};

/** The user's answer on an event: 'confirmed', 'declined', … ; null when not on it, undefined when unknown (offline). */
export const getOwnInviteStatus = async (eventId: string, userId: string): Promise<string | null | undefined> => {
  const { data, error } = await supabase
    .from('event_members')
    .select('status')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return undefined;
  return data ? (data.status as string) : null;
};

/** An invite that needs no answer any more: already answered, or no longer on the event. */
export const inviteSettled = (status: string | null | undefined): boolean =>
  status === null || status === 'confirmed' || status === 'declined';

/**
 * Whether the invite pop-up asks (case 298): 'waiting', an answer for it is kept on this phone and
 * not sent yet (after the app is reopened too); 'settled', answered on the server, no longer on
 * the event, or its night is over; 'ask' otherwise, when the status can't be read too. The event
 * not readable either (no signal), `notice` says the day: passed, it isn't asked, nor closed
 * ('waiting'), since the gig may have moved.
 */
export const invitePrompt = async (
  eventId: string,
  userId: string,
  notice?: { band_id?: string | null; data?: Record<string, unknown> | null } | null,
): Promise<'waiting' | 'settled' | 'ask'> => {
  if (await answerWaits(eventId)) return 'waiting';
  const [status, over] = await Promise.all([getOwnInviteStatus(eventId, userId), inviteOver(eventId, notice)]);
  if (inviteSettled(status) || over === 'event') return 'settled';
  return over === 'notice' ? 'waiting' : 'ask';
};

/**
 * The invitation's night is over by the event as it is now ('event'); 'notice' when that isn't certain, so it is
 * neither asked nor closed: only the notice's copy says so, or the band's zone isn't known yet (at the start the
 * bands may not be loaded). Never a repeating one's or a residency's.
 */
const inviteOver = async (eventId: string, notice?: Parameters<typeof invitePrompt>[2]): Promise<'event' | 'notice' | null> => {
  if (isResidencyInvite(notice?.data)) return null;
  const { data: row, error } = await supabase
    .from('events')
    .select('band_id, event_date, date, start_time, time, end_time, is_recurring')
    .eq('id', eventId)
    .maybeSingle();
  const day = row?.event_date || row?.date;
  if (!error && day) {
    const night = { date: day, start: eventStartTime(row), end: row.end_time, band: row.band_id };
    return row.is_recurring || !isGigOver(night) ? null : isSurelyOver(night) ? 'event' : 'notice';
  }
  const told = notice?.data;
  const date = typeof told?.event_date === 'string' ? told.event_date.slice(0, 10) : '';
  const start = typeof told?.event_time === 'string' ? told.event_time : null;
  return error && date && isGigOver({ date, start, end: null, band: notice?.band_id }) ? 'notice' : null;
};
