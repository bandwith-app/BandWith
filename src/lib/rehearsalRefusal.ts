import { t } from '@/lib/i18n';
import { PartRefused } from '@/lib/unsavedEventParts';

/**
 * 291's bw_rehearsal_invite_subs refuses for good: the gig is off or a draft,
 * or the rehearsal is off or over. Trying again can never work.
 */
export const isRehearsalOff = (error: unknown): boolean => {
  const e = error as { code?: unknown; message?: unknown } | null | undefined;
  return String(e?.code ?? '') === '22023' && /off or over/i.test(String(e?.message ?? ''));
};

/** For the "Subs" part's Try again: that refusal leaves the card, in words; anything else is false (try again). */
export function throwIfRehearsalOff(error: unknown): false {
  if (isRehearsalOff(error)) throw new PartRefused(t('The subs weren’t asked: the gig or the rehearsal is off, over, or still a draft or a quote.'), { cause: error });
  return false;
}
