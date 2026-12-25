import { answerDateHold, type DateHold, type HoldAnswer } from '@/lib/dateHolds';
import { t } from '@/lib/i18n';

type Say = (message: string, type: 'success' | 'error' | 'info') => void;

/** Saves "I'm free / I can't" for a possible date given on a row, for the day and time the row showed. Rejects, having said why, when it wasn't saved. */
export async function sendHoldAnswer(hold: Pick<DateHold, 'eventId' | 'date' | 'startTime' | 'endTime'>, answer: HoldAnswer, say?: Say): Promise<void> {
  const res = await answerDateHold(hold.eventId, answer, hold);
  if (!res.error) return;
  if (res.changed) say?.(t('The date changed. Check it and answer again.'), 'info');
  else if (res.timeChanged) say?.(t('The time changed. Check it and answer again.'), 'info');
  else if (res.gone) say?.(t('The date is free again'), 'info');
  else say?.(t("Couldn't save your answer. Try again."), 'error');
  throw Object.assign(new Error(res.error), { gone: !!res.gone });
}
