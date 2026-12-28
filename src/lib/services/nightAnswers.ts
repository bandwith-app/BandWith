import { supabase } from '@/lib/supabase';
import { dropHeld, kept, type ToHold } from '@/lib/heldWrites';
import { t } from '@/lib/i18n';
import type { SeriesSeen } from '@/lib/inviteWhen';
import { isNoAnswer, isOfflineError, isServerUnreachable } from '@/lib/offline/networkErrors';
import { answerWaits, newAnswerRequestId } from '@/lib/offline/rsvpQueue';
import { reserveOwnAnswerRequest } from '@/lib/offline/syncQueue';
import { nightKey, ofNightKey, type NightRow } from '@/lib/oneNight';
import { givenAnswers, undoAnswer } from '@/lib/rowAnswer';
import { deviceAccount } from '@/lib/deviceAccount';

/** An answer for one night of a repeating rehearsal, for the night and time on screen (355). */
export interface NightAnswer {
  eventId: string;
  night: string;
  start: string | null;
  answer: 'declined' | 'confirmed';
  /** When it was tapped: said before another one, it goes behind it. */
  saidAt: string;
  /** Not answered for all its dates yet: a no to one is a yes to the others. */
  series?: SeriesSeen;
  request?: string;
}
export const nightAnswer = (at: Pick<NightAnswer, 'eventId' | 'night' | 'start' | 'answer' | 'series'>): NightAnswer => ({ ...at, saidAt: new Date().toISOString(), request: newAnswerRequestId() });

/** One was saved: every lineup on screen is read again. */
export const NIGHTS_CHANGED = 'bw:nights-changed';

/** As this device keeps it until it is saved. */
export const nightOp = (night: NightAnswer): ToHold => ({ kind: 'night', key: nightKey(night.eventId, night.night), night });
/** Those that wait on this device, as rows. */
export const waitingNights = (userId: string | null | undefined = deviceAccount()): NightRow[] =>
  userId ? kept('night', userId).map(({ night: n }) => ({ event_id: n.eventId, user_id: userId, night: n.night, answer: n.answer, start_time: n.start })) : [];

/** An answer for all its dates takes the place of those for one of them still on this device. */
export function dropNights(eventId: string): void {
  for (const id of Object.keys(givenAnswers())) if (ofNightKey(id)?.eventId === eventId) undoAnswer(id);
  for (const op of kept('night')) if (op.night.eventId === eventId) dropHeld('night', op.key);
}

/** Every night somebody can't make, of these rehearsals. A server without 355 has none. */
export async function listNightAnswers(eventIds: readonly string[], from: string): Promise<{ data: NightRow[] | null; error: unknown }> {
  if (!eventIds.length) return { data: [], error: null };
  const { data, error } = await supabase.from('event_night_answers').select('event_id, user_id, night, answer, start_time').in('event_id', eventIds as string[]).gte('night', from).eq('answer', 'declined');
  if (!error) return { data: (data ?? []) as NightRow[], error: null };
  return ['42P01', 'PGRST205'].includes(String((error as { code?: string }).code)) ? { data: [], error: null } : { data: null, error };
}

export type NightResult = 'saved' | 'unchanged' | 'stale' | 'moved' | 'past' | 'cancelled' | 'not_on_event' | 'other_user';
/** Saved, or why not. `unsent`: no signal, or its turn hasn't come (the answer for all the dates goes first). */
export async function sendNight(n: NightAnswer, userId: string): Promise<{ result?: NightResult; /** Saved, but the series changed since they saw it: they are still asked about its other dates. */ othersOpen?: boolean; unsent?: unknown; error?: unknown }> {
  if (await answerWaits(n.eventId)) return { unsent: Object.assign(new Error('the answer for all its dates goes first'), { code: 'PGRST000' }) };
  if (n.request) await reserveOwnAnswerRequest(n.eventId, userId, () => n.request!).catch(() => undefined);
  const { data, error } = await supabase.rpc('bw_answer_night', {
    p_event: n.eventId, p_night: n.night, p_answer: n.answer, p_start: n.start ? n.start.slice(0, 5) : null, p_said_at: n.saidAt,
    p_series: n.series ?? null, p_request: n.request ?? null, p_user: userId,
  });
  if (error) return isOfflineError(error) || isNoAnswer(error) || isServerUnreachable(error) ? { unsent: error } : { error };
  const said = data as { result?: NightResult; series_open?: boolean } | null;
  return { result: said?.result, ...(said?.series_open ? { othersOpen: true } : {}) };
}

export const othersOpenText = (): string => t('This rehearsal changed since. Answer for its other dates too.');

/** Not taken, in words; null: it was, or a newer one of mine stands. */
export const refusedNightText = (result: NightResult | undefined): string | null =>
  result === 'moved' ? t('This rehearsal changed since. Check its date and answer again.')
  : result === 'past' ? t('This date has passed.')
  : result === 'cancelled' ? t('This event was canceled.')
  : result === 'not_on_event' || result === 'other_user' || result === undefined ? t("Couldn't save your answer. Try again.")
  : null;
