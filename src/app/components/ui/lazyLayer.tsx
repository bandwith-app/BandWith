import React from 'react';
import { Loader2 } from '@/app/components/icons';
import { runBack } from '@/lib/backStack';
import { t } from '@/lib/i18n';
import { loadOrWaitForReload } from '@/lib/staleBuildReload';
import { guardLayer } from './LayerBoundary';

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
    const { isOpen, open } = props as { isOpen?: boolean; open?: boolean };
    // Mounted closed: nothing to show for it, loading or not.
    return (
      <React.Suspense fallback={isOpen === false || open === false ? null : <Loading />}>
        <Lazy {...props} />
      </React.Suspense>
    );
  };
  // Its file may never come (walk L8): there is always a way back.
  return guardLayer(Layer, pane, undefined, () => void runBack('web'));
}
