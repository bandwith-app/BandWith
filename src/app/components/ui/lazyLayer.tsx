import React from 'react';
import { loadOrWaitForReload } from '@/lib/staleBuildReload';

/**
 * React.lazy for the app's screens: the only way to load one (eslint refuses
 * plain React.lazy). When the file fails because the page is reloading onto a
 * new build, the screen waits for the reload instead of throwing.
 */
export function lazyScreen<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): React.LazyExoticComponent<T> {
  return React.lazy(() => loadOrWaitForReload(load));
}

/**
 * A lazy screen that waits for its own code, not the whole layer list: when
 * one page opens for the first time while another closes, a shared Suspense
 * hid the list mid-change and the closing page's exit never finished, so it
 * stayed on screen (the Duo hub showed two pages, Back lost).
 */
export function lazyLayer<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>): React.FC<React.ComponentProps<T>> {
  const Lazy = lazyScreen(load);
  const Layer: React.FC<React.ComponentProps<T>> = (props) => (
    <React.Suspense fallback={null}>
      <Lazy {...props} />
    </React.Suspense>
  );
  return Layer;
}
