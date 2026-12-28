import React from 'react';
import { ErrorBoundary } from '@/app/components/ui/ErrorBoundary';
import { ErrorState } from '@/app/components/ui/ErrorState';
import { Loader2 } from '@/app/components/icons';
import { runBack } from '@/lib/backStack';
import { t } from '@/lib/i18n';
import { loadOrWaitForReload } from '@/lib/staleBuildReload';

/**
 * React.lazy for the app's screens: the only way to load one (eslint refuses
 * plain React.lazy). When the file fails because the page is reloading onto a
 * new build, the screen waits for the reload instead of throwing.
 */
export function lazyScreen<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): React.LazyExoticComponent<T> {
  return React.lazy(() => loadOrWaitForReload(load));
}

/** At once, over the page that asked: a slow line says something is coming (walk L8). Touches go through. */
const Loading = () => (
  <div role="status" aria-label={t('Loading…')} className="fixed inset-0 z-[96] flex items-center justify-center pointer-events-none">
    <span className="w-14 h-14 rounded-full bg-card text-card-foreground shadow-lg flex items-center justify-center">
      <Loader2 aria-hidden className="w-6 h-6 animate-spin" />
    </span>
  </div>
);

/** The page's file never came: its own screen, with a way back; the app stays as it is (walk L8). */
const NotHere: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <div
    className="bw-fold-message fixed inset-0 z-[160] flex flex-col items-center justify-center overflow-y-auto bg-background text-foreground"
    style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
  >
    <ErrorState retryLabel={t('Reload')} onRetry={() => window.location.reload()} onBack={onBack} className="my-auto" />
  </div>
);

/**
 * A lazy screen that waits for its own code, not the whole layer list: when
 * one page opens for the first time while another closes, a shared Suspense
 * hid the list mid-change and the closing page's exit never finished, so it
 * stayed on screen (the Duo hub showed two pages, Back lost).
 */
export function lazyLayer<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): React.FC<React.ComponentProps<T>> {
  const Lazy = lazyScreen(load);
  const Layer: React.FC<React.ComponentProps<T>> = (props) => {
    const { onClose, onBack, isOpen, open } = props as { onClose?: () => void; onBack?: () => void; isOpen?: boolean; open?: boolean };
    // Mounted closed: nothing to show for it, loading or not.
    const shut = isOpen === false || open === false;
    return (
      <ErrorBoundary fallback={shut ? null : <NotHere onBack={onClose ?? onBack ?? (() => void runBack('web'))} />}>
        <React.Suspense fallback={shut ? null : <Loading />}>
          <Lazy {...props} />
        </React.Suspense>
      </ErrorBoundary>
    );
  };
  return Layer;
}
