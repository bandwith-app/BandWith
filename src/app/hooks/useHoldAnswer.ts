import { useEffect, useState } from 'react';
import type { DateHold, HoldAnswer } from '@/lib/dateHolds';
import { sendAnswerNow, undoAnswer, useGivenAnswers } from '@/lib/rowAnswer';
import { sendHoldAnswer } from '@/lib/sendHoldAnswer';

type Say = (message: string, type: 'success' | 'error' | 'info') => void;

/**
 * "I'm free / I can't" on a possible date, wherever it shows (Home's sheet, the Calendar's row):
 * saved at once, the other answer one tap away. An answer given on Home's row and still held for
 * its Undo is this one too, never two at a time.
 */
export function useHoldAnswer(hold: DateHold, { onShowToast, onAnswered, onGone }: { onShowToast?: Say; onAnswered?: (eventId: string, answer: HoldAnswer) => void; onGone?: (eventId: string) => void } = {}) {
  const [saved, setSaved] = useState<HoldAnswer | null>(hold.myAnswer);
  const [saving, setSaving] = useState<HoldAnswer | null>(null);
  // A reload with a newer answer (another device, its sheet) wins.
  useEffect(() => setSaved(hold.myAnswer), [hold.myAnswer]);
  const onRow = useGivenAnswers()[hold.eventId];
  const held: HoldAnswer | null = onRow ? (onRow.answer === 'yes' ? 'free' : 'busy') : null;
  const answer = held ?? saved;

  const answerWith = async (next: HoldAnswer) => {
    if (saving || (onRow && onRow.state !== 'waiting' && held !== saved)) return;
    if (next === answer) {
      if (onRow?.state === 'waiting') void sendAnswerNow(hold.eventId);
      return;
    }
    if (onRow?.state === 'waiting') undoAnswer(hold.eventId);
    const before = saved;
    setSaved(next);
    setSaving(next);
    try {
      await sendHoldAnswer(hold, next, onShowToast);
      onAnswered?.(hold.eventId, next);
    } catch (e) {
      setSaved(before);
      if ((e as { gone?: boolean }).gone) onGone?.(hold.eventId);
    } finally {
      setSaving(null);
    }
  };
  return { answer, saving, answerWith };
}
