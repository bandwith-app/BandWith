/**
 * An answer on a repeating rehearsal is one for all its dates (one lineup row for the series). Said
 * before the answer and after it, on every road, and to the admins who are told (second walk C1).
 */
import { t } from '@/lib/i18n';
import type { RowAnswer } from '@/lib/rowAnswer';

/** Under the two answers, and beside the one given: a no is asked for one date or all (355). */
export const oneDateLine = (): string => t('It repeats: you can say no to one date at a time.');
/** Where the answer is one for all of it: a yes after a no. */
export const everyDateLine = (): string => t('It repeats: your answer is for all its dates.');

/** The toast at the tap, before its Undo is over. `told`: the band has another admin to tell. */
export function answerGivenText(answer: RowAnswer, at: { repeats?: boolean; told?: boolean; offline?: boolean }): string {
  if (at.offline) {
    const kept = t("Saved on this device. Your answer will be sent when you're back online.");
    return at.repeats ? `${kept} ${everyDateLine()}` : kept;
  }
  if (answer === 'yes') {
    if (at.repeats) return at.told ? t("You're in for all its dates. The band's admins will be told.") : t("You're in for all its dates");
    return at.told ? t("You're in. The band's admins will be told.") : t("You're in");
  }
  if (at.repeats) return at.told ? t("You can't make any of its dates. The band's admins will be told.") : t("You can't make any of its dates");
  return at.told ? t("You can't make it. The band's admins will be told.") : t("You can't make it");
}

/** The same words in the notice an app writes in English (the server puts the other languages from the data). */
export const EVERY_DATE_EN = 'It repeats: this is for all its dates.';

export const isEveryDate = (data: Record<string, unknown> | null | undefined): boolean => data?.all_dates === true || data?.all_dates === 'true';

/** An admin's notice of such an answer, in the reader's language: said once. */
export function everyDateBody(body: string, data: Record<string, unknown> | null | undefined): string {
  const line = t('It repeats: this is for all its dates.');
  if (!isEveryDate(data) || body.includes(line) || body.includes(EVERY_DATE_EN)) return body;
  return body ? `${body} ${line}` : line;
}
