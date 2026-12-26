import React, { useMemo, useState } from 'react';
import { Check, Flag } from '@/app/components/icons';
import { FormError, FormSheet, Toggle } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { formDraftKey, readFormDraft, useFormDraft } from '@/lib/formDraft';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { sendReport, type ReportKind, type ReportReason, type ReportTarget } from '@/lib/moderation';
import { notePersonBlocked } from '@/lib/blockedPeople';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { newUuid } from '@/lib/uuid';
import { placeOf } from '@/lib/bandTab';

type T = ReturnType<typeof useT>;

const titleOf = (kind: ReportKind, name: string | undefined, t: T): string => {
  switch (kind) {
    case 'message': return t('Report this message');
    case 'band_file': return t('Report this file');
    case 'rehearsal_note': return t('Report this note');
    case 'song_suggestion': return t('Report this suggestion');
    case 'person': return t('Report {name}', { name: name ?? '' });
  }
};

const REASONS: Array<{ id: ReportReason; label: (t: T) => string }> = [
  { id: 'spam', label: (t) => t('Spam') },
  { id: 'harassment', label: (t) => t('Harassment or threats') },
  { id: 'sexual_violent', label: (t) => t('Sexual or violent content') },
  { id: 'other', label: (t) => t('Something else') },
];

interface Draft {
  reportId: string;
  reason: ReportReason | null;
  note: string;
  block: boolean;
}

const refusal = (error: unknown, t: T): string => {
  const message = String((error as { message?: string } | null)?.message ?? '');
  if (/report_not_found/.test(message)) return t('This isn’t there any more, so it can’t be reported.');
  if (/report_too_many/.test(message)) return t('You’ve sent a lot of reports today. Write to us at {email}.', { email: 'ciao@bandwith.fun' });
  if ((typeof navigator !== 'undefined' && !navigator.onLine) || isOfflineError(error) || isNoAnswer(error)) {
    return t('No connection. What you wrote is kept: send it when you’re back online.');
  }
  return t('Report not sent. Try again.');
};

/**
 * Report something somebody else wrote or sent, or a person (App Store
 * guideline 1.2): why, a note if wanted, and block them in the same tap. What
 * is typed stays on this device until the report is sent.
 */
export const ReportSheet: React.FC<{
  target: ReportTarget;
  userId: string;
  /** Already blocked: nothing to offer. */
  blocked: boolean;
  open: boolean;
  onClose: () => void;
  zIndex?: number;
}> = ({ target, userId, blocked, open, onClose, zIndex }) => {
  const t = useT();
  const key = formDraftKey('report', userId, target.kind, target.id);
  const kept = useMemo(() => readFormDraft<Draft>(key)?.value ?? null, [key]);
  const [reportId] = useState(() => kept?.reportId ?? newUuid());
  const [reason, setReason] = useState<ReportReason | null>(kept?.reason ?? null);
  const [note, setNote] = useState(kept?.note ?? '');
  const [block, setBlock] = useState(kept?.block ?? false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ blocked: boolean } | null>(null);
  const draft = useFormDraft<Draft>(key, { reportId, reason, note, block }, !sent && (!!reason || !!note.trim() || block));
  const person = target.person ?? null;

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    setError('');
    try {
      const done = await sendReport(reportId, target, reason, note, block && !!person && !blocked);
      draft.clear();
      setSent(done);
      haptic.confirm();
      if (done.blocked && person) notePersonBlocked(userId, person.id);
    } catch (e) {
      draft.store();
      setError(refusal(e, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title={sent ? t('Report sent') : titleOf(target.kind, person?.name, t)}
      tone="light"
      zIndex={zIndex}
      primary={
        sent
          ? { label: t('Done'), onClick: onClose, icon: <Check className="w-[18px] h-[18px]" /> }
          : { label: t('Send report'), onClick: () => void send(), disabled: !reason, loading: sending, icon: <Flag className="w-[18px] h-[18px]" /> }
      }
    >
      {sent ? (
        <div role="status" className="flex flex-col gap-2">
          <p className="bw-body-lg">{t('Thanks. We look at every report within 24 hours.')}</p>
          {sent.blocked && person && (
            <p className="bw-body-md text-muted-foreground">
              {t('You blocked {name}. To undo it: {place}.', { place: placeOf('blocked', t), name: person.name })}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2 min-w-0">
            <legend className="sr-only">{t('Why are you reporting it?')}</legend>
            {REASONS.map((r) => (
              <label
                key={r.id}
                className={cn(
                  'flex items-center gap-3 min-h-14 px-4 py-3 rounded-[16px] bg-card text-card-foreground cursor-pointer',
                  'ring-inset has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground',
                  reason === r.id ? 'ring-2 ring-foreground' : 'ring-1 ring-border',
                )}
              >
                <input type="radio" name="report-reason" value={r.id} checked={reason === r.id} onChange={() => setReason(r.id)} className="sr-only" />
                <span className="flex-1 min-w-0 bw-body-lg [overflow-wrap:anywhere]">{r.label(t)}</span>
                {reason === r.id && <Check className="w-5 h-5 shrink-0" aria-hidden />}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-2 p-4 rounded-[24px] bg-field border border-border focus-within:border-2 focus-within:border-foreground">
            <span className="bw-label-sm text-muted-foreground">{t('Add a note (optional)')}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={1000}
              className="w-full bg-transparent outline-none bw-body-lg text-foreground min-h-[56px] resize-none"
            />
          </label>
          {person && !blocked && (
            <label className="flex items-center gap-3 min-h-14 p-4 rounded-[20px] bg-card text-card-foreground cursor-pointer">
              <span className="flex-1 min-w-0 bw-label-md [overflow-wrap:anywhere]">{t('Also block {name}', { name: person.name })}</span>
              <Toggle checked={block} onCheckedChange={setBlock} aria-label={t('Also block {name}', { name: person.name })} />
            </label>
          )}
          {error && <FormError>{error}</FormError>}
        </div>
      )}
    </FormSheet>
  );
};
