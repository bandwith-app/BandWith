import { answerDateHold, dateAnswerOp, type DateHold, type HoldAnswer } from '@/lib/dateHolds';
import { hold as holdWrite } from '@/lib/heldWrites';
import { t } from '@/lib/i18n';

type Say = (message: string, type: 'success' | 'error' | 'info') => void;

/** Not taken: the day moved, the time did, the date is free again. */
export const refusedDateText = (res: { changed?: boolean; timeChanged?: boolean; gone?: boolean }): string | null =>
  res.changed ? t('The date changed. Check it and answer again.')
  : res.timeChanged ? t('The time changed. Check it and answer again.')
  : res.gone ? t('The date is free again')
  : null;

/**
 * Saves "I'm free / I can't" for a possible date given on a row, for the day and time the row showed.
 * On this device from the tap: no signal, or the app closed, it goes later. Rejects, having said why,
 * when it wasn't saved. `keptByRow`: its row keeps it (rowAnswer): no signal rejects with `later`.
 */
export async function sendHoldAnswer(hold: Pick<DateHold, 'eventId' | 'date' | 'startTime' | 'endTime'>, answer: HoldAnswer, say?: Say, keptByRow = false): Promise<void> {
  const held = keptByRow ? null : holdWrite(dateAnswerOp(hold, answer));
  const res = await answerDateHold(hold.eventId, answer, hold).catch((error: unknown) => ({ error: 'error', unsent: error, gone: false, changed: false, timeChanged: false }));
  if (res.error && res.unsent && (held || keptByRow)) {
    say?.(t("Saved on this device. Your answer will be sent when you're back online."), 'info');
    held?.letGo();
    if (held) return;
    throw Object.assign(new Error(res.error), { later: true });
  }
  held?.done();
  if (!res.error) return;
  const why = refusedDateText(res);
  if (why) say?.(why, 'info');
  else say?.(t("Couldn't save your answer. Try again."), 'error');
  throw Object.assign(new Error(res.error), { gone: !!res.gone });
}
