import React, { useEffect, useState } from 'react';
import { Check, X } from '@/app/components/icons';
import { BwSheet, PillButton } from '@/app/components/bw';
import { FormError, PillField } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { holdDay, type DateHold } from '@/lib/dateHolds';
import type { RowAnswer } from '@/lib/rowAnswer';

/**
 * "Add a note" on a possible date (or a gig as a sub) just answered: the answer is saved already,
 * the note goes to the band's admins. Closed with nothing written, nothing is lost.
 */
export const HoldNoteSheet: React.FC<{
  asked: { hold: DateHold; answer: RowAnswer; /** What it is, when it isn't a possible date. */ what?: string } | null;
  /** Rejects when it wasn't sent: the sheet stays, with what was written. */
  onSend: (hold: DateHold, answer: RowAnswer, note: string) => Promise<void>;
  onClose: () => void;
}> = ({ asked, onSend, onClose }) => {
  const t = useT();
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setNote('');
    setFailed(false);
  }, [asked?.hold.eventId]);

  const send = async () => {
    if (!asked || sending || !note.trim()) return;
    setSending(true);
    setFailed(false);
    try {
      await onSend(asked.hold, asked.answer, note.trim());
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <BwSheet
      open={!!asked}
      onClose={onClose}
      overline={asked ? `${asked.what ?? t('Possible gig')} · ${holdDay(asked.hold.date)}` : undefined}
      title={t('Add a note')}
      footer={
        <PillButton onClick={() => void send()} disabled={!note.trim()} loading={sending}>
          {t('Send')}
        </PillButton>
      }
    >
      {asked && (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 bw-label-sm">
            {asked.answer === 'yes' ? <Check className="w-4 h-4 shrink-0" aria-hidden /> : <X className="w-4 h-4 shrink-0" aria-hidden />}
            <span className="min-w-0">{asked.answer === 'yes' ? t("You said you're free") : t("You said you can't")}</span>
          </p>
          <PillField label={t('Note for the band (optional)')} value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} disabled={sending} />
          {failed && <FormError>{t('Your note was not saved: {error}', { error: t('Check your connection and try again.') })}</FormError>}
        </div>
      )}
    </BwSheet>
  );
};
