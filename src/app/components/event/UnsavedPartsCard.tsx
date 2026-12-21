import React, { useState } from 'react';
import { RotateCcw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { showAppToast } from '@/lib/appToast';
import { retryUnsavedParts, useUnsavedParts, type UnsavedPart } from '@/lib/unsavedEventParts';

/**
 * On a gig or rehearsal just created or edited: the parts that did not save,
 * each by name, and one Try again (Dec 20 feedback 78, 79). The lineup's
 * invitations wait for the lineup: "Nobody was invited" until it saves.
 */
export const UnsavedPartsCard: React.FC<{
  eventId?: string | null;
  className?: string;
  /** After each Try again: the page reads the parts that saved. */
  onRetried?: () => void;
}> = ({ eventId, className, onRetried }) => {
  const t = useT();
  const parts = useUnsavedParts(eventId);
  const [busy, setBusy] = useState(false);
  if (!eventId || parts.length === 0) return null;

  const lineup = parts.find((p) => p.key === 'lineup');
  const value = (p: UnsavedPart): string => {
    switch (p.key) {
      case 'lineup':
        return p.count === 1 ? t('1 person ready to invite') : t('{count} people ready to invite', { count: p.count ?? 0 });
      case 'tasks':
        return p.count === 1 ? t('1 not saved yet') : t('{count} not saved yet', { count: p.count ?? 0 });
      default:
        return t('Not saved yet');
    }
  };
  const label: Record<UnsavedPart['key'], string> = {
    lineup: t('Lineup'),
    tasks: t('Tasks'),
    setlist: t('Setlist'),
    stage: t('Rider & stage'),
  };
  const retry = async () => {
    setBusy(true);
    try {
      const done = await retryUnsavedParts(eventId);
      onRetried?.();
      if (done) showAppToast(t('Saved'), 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      role="alert"
      data-testid="ed-unsaved-parts"
      className={cn('rounded-[16px] border border-destructive-solid/40 bg-destructive-solid/5 p-5 flex flex-col gap-3', className)}
    >
      <h2 className="bw-h3">{lineup ? t('Lineup not saved. Nobody was invited.') : t('Some parts were not saved')}</h2>
      <dl className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="bw-body-md">{t('Date and place')}</dt>
          <dd className="bw-label-sm text-muted-foreground">{t('Saved')}</dd>
        </div>
        {parts.map((p) => (
          <div key={p.key} className="flex items-baseline justify-between gap-3" data-part={p.key}>
            <dt className="bw-body-md">{label[p.key]}</dt>
            <dd className="bw-label-sm text-destructive text-right">{value(p)}</dd>
          </div>
        ))}
      </dl>
      <PillButton size="sm" fullWidth={false} variant="dark" className="self-start" loading={busy} icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => void retry()}>
        {t('Try again')}
      </PillButton>
    </section>
  );
};
