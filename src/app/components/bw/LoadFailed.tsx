import React from 'react';
import { AlertCircle, RefreshCw } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { updatedWhen } from '@/lib/lastSynced';
import type { LoadState } from '@/lib/loadState';
import { withoutRetryWords } from '@/lib/userError';

/**
 * A read that failed (Dec 20 feedback 60-313): "Couldn't load your files"
 * with Try again, in place of the list and of its empty state. Never
 * "No files yet". `message` says what did not load, translated.
 */
export const LoadFailed: React.FC<{
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
  /** One line, for a section inside a page (a gig's gear, a sheet's table). */
  compact?: boolean;
  className?: string;
}> = ({ message, onRetry, retrying, compact, className }) => {
  const t = useT();
  return (
    <div
      role="alert"
      data-bw-load-failed=""
      className={cn(
        'flex gap-3 rounded-[20px] border-2 border-destructive text-destructive',
        compact ? 'items-center p-3' : 'flex-col p-4',
        className
      )}
    >
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <AlertCircle className="w-5 h-5 shrink-0 mt-px" />
        <p className="text-[14px] leading-[1.4] font-medium [overflow-wrap:anywhere]">{onRetry ? withoutRetryWords(message) : message}</p>
      </div>
      {onRetry && (
        <PillButton
          variant="outline"
          size={compact ? 'sm' : 'md'}
          fullWidth={false}
          className={cn('shrink-0', !compact && 'self-start')}
          icon={<RefreshCw className="w-4 h-4" />}
          onClick={onRetry}
          loading={retrying}
        >
          {t('Try again')}
        </PillButton>
      )}
    </div>
  );
};

/**
 * An older copy on screen because the new read failed (case 303): says how
 * old it is, with Try again. `savedAt` in ms (e.g. lastSyncedAt()).
 */
export const StaleCopyNote: React.FC<{ savedAt: number | null; onRetry?: () => void; className?: string }> = ({
  savedAt,
  onRetry,
  className,
}) => {
  const t = useT();
  return (
    <div role="status" data-bw-stale-copy="" className={cn('flex items-center gap-3 rounded-[16px] bg-card px-4 py-3', className)}>
      <p className="bw-body-sm text-muted-foreground flex-1 min-w-0">
        {savedAt ? t('Couldn’t update. Saved copy from {when}.', { when: updatedWhen(savedAt) }) : t('Couldn’t update. This is a saved copy.')}
      </p>
      {onRetry && (
        <PillButton variant="outline" size="sm" fullWidth={false} onClick={onRetry}>
          {t('Try again')}
        </PillButton>
      )}
    </div>
  );
};

/**
 * What is on screen is the copy kept on this device: there is no signal (offline study, Dec 24). One quiet
 * line above it; the page reads again by itself once back online. Nothing without `savedAt`.
 */
export const SavedCopyLine: React.FC<{ savedAt?: number | null; className?: string }> = ({ savedAt, className }) => {
  const t = useT();
  if (!savedAt) return null;
  return (
    <p role="status" data-bw-saved-copy="" className={cn('bw-body-sm text-muted-foreground', className)}>
      {t('Saved copy from {when}', { when: updatedWhen(savedAt) })}
    </p>
  );
};

/**
 * Loading / couldn't load / empty / the content, in that order: the empty
 * state shows only for a read that worked and found nothing.
 *
 *   <Loadable load={files} failed={couldNotLoadFiles} loading={<SkeletonRows />}
 *     isEmpty={(d) => d.length === 0} empty={<EmptyState … />}>
 *     {(rows) => <FileList rows={rows} />}
 *   </Loadable>
 */
export function Loadable<T>({
  load,
  failed,
  loading = null,
  isEmpty,
  empty = null,
  compact,
  children,
}: {
  load: LoadState<T> & { retry?: () => void };
  failed: string;
  loading?: React.ReactNode;
  isEmpty?: (data: T) => boolean;
  empty?: React.ReactNode;
  compact?: boolean;
  children: (data: T) => React.ReactNode;
}): React.ReactElement {
  if (load.status === 'error') return <LoadFailed message={failed} onRetry={load.retry} compact={compact} />;
  if (load.status === 'loading') return <>{loading}</>;
  if (isEmpty?.(load.data)) return <>{empty}</>;
  return <>{children(load.data)}</>;
}
