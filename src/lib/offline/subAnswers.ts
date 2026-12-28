/**
 * A sub's answer and their rehearsal dates given with no signal (walk 2-L1): kept like a member's, sent when
 * the signal is back (keptActionReplay.ts). If the gig is not as it was answered any more, nothing is said as done.
 */
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { answerDeputyGig, type DeputyAnswer } from '@/lib/services/deputies';
import { answerSubPoll } from '@/lib/services/rehearsalSubs';
import type { DroppedMutation } from './syncQueue';

export interface KeptSubAnswer {
  requestId: string;
  token: string;
  answer: DeputyAnswer;
  note: string | null;
  title: string;
  /** The day shown when answering. */
  date: string | null;
}
export interface KeptSubDates { requestId: string; token: string; pollId: string; optionIds: string[] }

const TAKEN = 'BW_SUB_TAKEN';
const CLOSED = 'BW_SUB_CLOSED';
const MOVED = 'BW_SUB_MOVED';
const DATES = 'BW_SUB_DATES';
type Outcome = { ok: true } | { ok: false; error: unknown; refused?: true };
const refused = (code: string): Outcome => ({ ok: false, refused: true, error: Object.assign(new Error(code), { code }) });

export async function replaySubAnswer(p: KeptSubAnswer): Promise<Outcome> {
  const now = await supabase.rpc('bw_deputy_request_view', { p_token: p.token });
  if (now.error) return { ok: false, error: now.error };
  const day = (now.data as { event_date?: string | null } | null)?.event_date;
  // A yes (or a maybe) was for the day they read; a no stands whatever the day.
  if (p.answer !== 'unavailable' && p.date && day && day.slice(0, 10) !== p.date.slice(0, 10)) return refused(MOVED);
  const { data, error } = await answerDeputyGig(p.token, p.answer, p.note);
  if (error) return { ok: false, error };
  // A no to a gig that went meanwhile loses nothing.
  if (p.answer === 'unavailable') return { ok: true };
  if (data?.covered) return refused(TAKEN);
  if (!data || data.closed || data.status !== p.answer) return refused(CLOSED);
  return { ok: true };
}

export async function replaySubDates(p: KeptSubDates): Promise<Outcome> {
  const { data, error } = await answerSubPoll(p.token, p.pollId, p.optionIds);
  if (error) return { ok: false, error };
  return data ? { ok: true } : refused(DATES);
}

export const isSubKind = (type: string): boolean => type === 'sub_answer' || type === 'sub_dates';

/** What the sub is told of an answer the server didn't take; null: not one of theirs. */
export function subDroppedMessage(dropped: readonly DroppedMutation[]): string | null {
  const d = dropped.find((x) => isSubKind(x.mutation.type));
  if (!d) return null;
  if (d.mutation.type === 'sub_dates') return t('Your votes weren’t sent: the vote on those rehearsal dates is closed.');
  const p = d.mutation.payload as KeptSubAnswer;
  const title = p.title || t('This event');
  if (d.error === TAKEN) return t('{title} was already given to another sub, so your yes didn’t book you.', { title });
  if (d.error === MOVED) return t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title });
  return t('Your answer to {title} wasn’t sent: the request is closed.', { title });
}
