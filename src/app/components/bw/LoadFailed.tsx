import React from 'react';
import { AlertCircle, RefreshCw, WifiOff } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { useT } from '@/lib/i18n';
import { updatedWhen } from '@/lib/lastSynced';
import { useOnline } from '@/lib/offline/useOnline';
import type { LoadState } from '@/lib/loadState';
import { withoutRetryWords } from '@/lib/userError';
import { noteTrouble } from '@/lib/reviewMemory';

const ROOM_FOR_WORDS = 'grow shrink basis-[180px]';

/**
 * A read that failed (Dec 20 feedback 60-313): "Couldn't load your files"
 * with Try again, in place of the list and of its empty state. Never
 * "No files yet". `message` says what did not load, translated.
 *
 * With no signal and nothing kept on this device nothing went wrong: one
 * quiet line, with no button that can't help, and it is read again by itself
 * when the signal is back. The alarm is for a read that failed with signal.
 */
export const LoadFailed: React.FC<{
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
  /** One line, for a section inside a page (a gig's gear, a sheet's table). */
  compact?: boolean;
  className?: string;
  /** The words for no signal, where the page can say something more useful. */
  noSignal?: string;
}> = ({ message, onRetry, retrying, compact, className, noSignal }) => {
  const t = useT();
  // Said by the right column: nothing here, and that one is the one that reads again.
  const said = React.useContext(SaidBeside).includes(message);
  const quiet = useNoSignal(said ? undefined : onRetry);
  if (said) return null;
  if (quiet) {
    return (
      <NoSignal className={cn(compact ? 'py-1' : 'py-4', className)}>
        {noSignal ?? (onRetry ? t('No signal. This page loads by itself when it’s back.') : message)}
      </NoSignal>
    );
  }
  return (
    <div
      // No review card on a day something didn't load (lib/reviewAsk).
      ref={(el) => { if (el) noteTrouble(); }}
      role="alert"
      data-bw-load-failed=""
      className={cn(
        'flex gap-3 rounded-[20px] border-2 border-destructive text-destructive',
        compact ? 'flex-wrap items-center p-3' : 'flex-col p-4',
        className
      )}
    >
      {/* No room for the words beside the button (long words, a small phone): the button goes under them. */}
      <div className={cn('flex items-start gap-3 min-w-0', compact ? ROOM_FOR_WORDS : 'flex-1')}>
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

/** Nothing kept on this device and no signal to read it: said quietly, it is nobody's fault. */
export const NoSignal: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <p role="status" data-bw-no-signal="" className={cn('flex items-start gap-3 bw-body-lg opacity-70', className)}>
    <WifiOff aria-hidden className="w-5 h-5 shrink-0 mt-0.5" />
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </p>
);

/** No signal now, or just back and being read again: `again` runs once, and a failure after that is one. */
export function useNoSignal(again?: () => void): boolean {
  const online = useOnline();
  const [reading, setReading] = React.useState(false);
  const was = React.useRef(online);
  const retry = React.useRef(again);
  retry.current = again;
  React.useEffect(() => {
    const back = online && !was.current;
    was.current = online;
    if (!back || !retry.current) return;
    setReading(true);
    retry.current();
    const timer = setTimeout(() => setReading(false), 5000);
    return () => clearTimeout(timer);
  }, [online]);
  return !online || reading;
}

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
    <div role="status" data-bw-stale-copy="" className={cn('flex flex-wrap items-center gap-3 rounded-[16px] bg-card px-4 py-3', className)}>
      <p className={cn('bw-body-sm text-muted-foreground min-w-0', ROOM_FOR_WORDS)}>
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
