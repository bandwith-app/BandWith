import React from 'react';
import { Loader2 } from '@/app/components/icons';
import { runBack } from '@/lib/backStack';
import { t } from '@/lib/i18n';
import { loadOrWaitForReload } from '@/lib/staleBuildReload';
import { ErrorState } from './ErrorState';
import { guardLayer } from './LayerBoundary';

/**
 * React.lazy for the app's screens: the only way to load one (eslint refuses
 * plain React.lazy). When the file fails because the page is reloading onto a
 * new build, the screen waits for the reload instead of throwing.
 */
export function lazyScreen<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): React.LazyExoticComponent<T> {
  return React.lazy(() => loadOrWaitForReload(load));
}

/** After this long a slow line gets words and the ways out. */
export const SLOW_PAGE_MS = 6000;

/**
 * At once, over the page that asked: a slow line says something is coming (walk L8), and what is
 * under it can't be touched. Some seconds later, the words and the way back (walk 2-L4).
 */
const Loading = ({ onBack }: { onBack: () => void }) => {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const id = setTimeout(() => setSlow(true), SLOW_PAGE_MS);
    return () => clearTimeout(id);
  }, []);
  if (slow) {
    return (
      <div
        role="status"
        className="bw-fold-message fixed inset-0 z-[160] flex flex-col overflow-y-auto bg-background text-foreground"
        style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
      >
        <ErrorState
          title={t('This is taking a while')}
          body={t('The signal may be weak. Wait, or go back.')}
          retryLabel={t('Reload')}
          onRetry={() => window.location.reload()}
          onBack={onBack}
          anySignal
          className="my-auto"
        />
      </div>
    );
  }
  return (
    <div role="status" aria-label={t('Loading…')} className="fixed inset-0 z-[96] flex items-center justify-center">
      <span className="w-14 h-14 rounded-full bg-card text-card-foreground shadow-lg flex items-center justify-center">
        <Loader2 aria-hidden className="w-6 h-6 animate-spin" />
      </span>
    </div>
  );
};

/**
 * A lazy screen that waits for its own code, not the whole layer list: when
 * one page opens for the first time while another closes, a shared Suspense
 * hid the list mid-change and the closing page's exit never finished, so it
 * stayed on screen (the Duo hub showed two pages, Back lost).
 * In its own boundary (LayerBoundary): a page that breaks leaves the rest of the app. `pane`: where it stands.
 */
export function lazyLayer<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>, pane?: 'hub' | 'detail'): React.FC<React.ComponentProps<T>> {
  const Lazy = lazyScreen(load);
  const Layer: React.FC<React.ComponentProps<T>> = (props) => {
    const { isOpen, open, onClose, onBack } = props as { isOpen?: boolean; open?: boolean; onClose?: () => void; onBack?: () => void };
    const close = onClose ?? onBack;
    // Mounted closed: nothing to show for it, loading or not.
    return (
      <React.Suspense fallback={isOpen === false || open === false ? null : <Loading onBack={() => void (close ? close() : runBack('web'))} />}>
        <Lazy {...props} />
      </React.Suspense>
    );
  };
  // Its file may never come (walk L8): there is always a way back.
  return guardLayer(Layer, pane, undefined, () => void runBack('web'));
}
