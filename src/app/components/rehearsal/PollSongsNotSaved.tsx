/**
 * The songs a poll's lock-in could not save, on the rehearsal's page
 * (Dec 20 feedback, block 4, case 119): "6 songs not saved yet" with Try
 * again, instead of "No songs picked for this rehearsal yet". Nothing when
 * none are waiting. A refused retry says so and keeps them (never the
 * server's own words).
 */
import React, { useState } from 'react';
import { AlertCircle, RotateCcw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';
import { retryPollSongs, usePollSongsWaiting } from '@/lib/pollSongsRetry';

export const PollSongsNotSaved: React.FC<{ eventId: string | null | undefined; onSaved: (eventId: string) => void }> = ({ eventId, onSaved }) => {
  const t = useT();
  const waiting = usePollSongsWaiting(eventId);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!eventId || !waiting) return null;
  const tryAgain = async () => {
    setSaving(true);
    setFailed(false);
    const error = await retryPollSongs(eventId).catch((e: unknown) => (e instanceof Error ? e : new Error('retry failed')));
    setSaving(false);
    if (error) {
      console.warn('Poll songs not saved again:', error);
      setFailed(true);
      return;
    }
    onSaved(eventId);
  };
  return (
    <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="bw-body-md inline-flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-foreground shrink-0" />
          {waiting.songIds.length === 1 ? t('1 song not saved yet') : t('{count} songs not saved yet', { count: waiting.songIds.length })}
        </span>
        <PillButton variant="outline" size="sm" fullWidth={false} loading={saving} icon={<RotateCcw className="w-4 h-4" />} onClick={tryAgain}>
          {t('Try again')}
        </PillButton>
      </div>
      {failed && (
        <p role="alert" className="bw-body-sm text-destructive">
          {t('The songs weren’t saved. Try again.')}
        </p>
      )}
    </div>
  );
};
