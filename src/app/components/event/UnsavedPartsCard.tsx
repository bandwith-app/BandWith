import React, { useEffect, useRef } from 'react';
import { RotateCcw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { showAppToast } from '@/lib/appToast';
import { userMessage } from '@/lib/userError';
import { retryUnsavedParts, useUnsavedParts, useUnsavedRetry, type UnsavedPart } from '@/lib/unsavedEventParts';

/**
 * On a gig or rehearsal just created or edited: the parts that did not save,
 * each by name, and one Try again (Dec 20 feedback 78, 79). The lineup's
 * invitations wait for the lineup: "Nobody was invited" until it saves.
 * Invites refused after that are said too, and sent by Try again.
 */
export const UnsavedPartsCard: React.FC<{
  eventId?: string | null;
  className?: string;
  /** After each Try again: the page reads the parts that saved. */
  onRetried?: () => void;
  /** The page's Edit lineup: for a lineup someone else changed meanwhile. */
  onEditLineup?: () => void;
}> = ({ eventId, className, onRetried, onEditLineup }) => {
  const t = useT();
  const parts = useUnsavedParts(eventId);
  const { busy, finished } = useUnsavedRetry(eventId);
  // Read again after every try, one started before this page opened too.
  const seen = useRef({ eventId, finished });
  useEffect(() => {
    const before = seen.current;
    seen.current = { eventId, finished };
    if (before.eventId === eventId && finished > before.finished) onRetried?.();
  }, [eventId, finished, onRetried]);
  if (!eventId || parts.length === 0) return null;

  const lineup = parts.find((p) => p.key === 'lineup');
  const invites = parts.find((p) => p.key === 'invites');
  // Nobody new on it (an edit of a fee or a role): the others were invited before.
  const changed = !!lineup?.changed;
  const title = changed
    ? t('The lineup changed meanwhile. Yours was not saved.')
    : lineup
    ? lineup.count === 0 ? t('Lineup not saved') : t('Lineup not saved. Nobody was invited.')
    : invites ? t('Lineup saved, but the invites were not sent.') : t('Some parts were not saved');
  const value = (p: UnsavedPart): string => {
    switch (p.key) {
      case 'lineup':
        // Nobody missing: what was not saved is a removal, a role or a fee.
        if (p.count === 0) return t('Not saved yet');
        if (p.changed) return p.count === 1 ? t('1 not on it') : t('{count} not on it', { count: p.count ?? 0 });
        return p.count === 1 ? t('1 person ready to invite') : t('{count} people ready to invite', { count: p.count ?? 0 });
      case 'subs':
        return t('Not asked yet');
      case 'invites':
        return p.count === 1 ? t('1 not sent') : t('{count} not sent', { count: p.count ?? 0 });
      case 'tasks':
        return p.count === 1 ? t('1 not saved yet') : t('{count} not saved yet', { count: p.count ?? 0 });
      default:
        return t('Not saved yet');
    }
  };
  const label: Record<UnsavedPart['key'], string> = {
    lineup: t('Lineup'),
    invites: t('Invites'),
    subs: t('Subs'),
    tasks: t('To-dos'),
    setlist: t('Setlist'),
    stage: t('Rider & stage'),
  };
  const retry = async () => {
    const onlyInvites = parts.every((p) => p.key === 'invites');
    try {
      if (await retryUnsavedParts(eventId)) showAppToast(onlyInvites ? t('Invites sent') : t('Saved'), 'success');
    } catch (err) {
      showAppToast(userMessage(err, t('Not saved')), 'error');
    }
  };

  return (
    <section
      role="alert"
      data-testid="ed-unsaved-parts"
      className={cn('rounded-[16px] border border-destructive-solid/40 bg-destructive-solid/5 p-5 flex flex-col gap-3', className)}
    >
      <h2 className="bw-h3">{title}</h2>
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
      <div className="flex flex-wrap gap-2">
        {changed && onEditLineup && (
          <PillButton size="sm" fullWidth={false} variant="dark" onClick={onEditLineup}>
            {t('Edit lineup')}
          </PillButton>
        )}
        {/* A changed lineup is not tried again; the other parts are. */}
        {(!changed || parts.length > 1) && (
          <PillButton size="sm" fullWidth={false} variant="dark" loading={busy} icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={() => void retry()}>
            {t('Try again')}
          </PillButton>
        )}
      </div>
    </section>
  );
};
