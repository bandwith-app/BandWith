import React from 'react';
import { reportClientError } from '@/lib/crashReports';
import { t } from '@/lib/i18n';
import { isReloadingForNewBuild } from '@/lib/staleBuildReload';
import { ErrorState } from './ErrorState';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /**
   * What shows instead of the broken part. 'app': the shared "Couldn't load this" screen with Reload
   * (the last resort around the whole app). Anything else is drawn in place; a function gets what
   * happened and the way to draw the children again.
   */
  fallback: React.ReactNode | 'app' | ((failure: { missing: boolean; again: () => void }) => React.ReactNode);
  /** A new value (another song, new lyrics…) tries again. */
  resetKey?: unknown;
}

interface ErrorBoundaryState {
  failed: boolean;
  /** The page's own file never arrived (no signal, a file gone): it did not load. Otherwise it broke. */
  missing?: boolean;
  key: unknown;
}

/** How Chrome, Firefox, Safari, Vite and lazyScreen say that a file of the app did not arrive. */
const NOT_ARRIVED = /dynamically imported module|importing a module script failed|unable to preload css|a file of the app did not load/i;

/**
 * Catches a render error below it so one bad piece of data (a malformed
 * lyric, an odd chart) can't blank the whole app. The error goes to the
 * console only; people see a translated message.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return { failed: true, missing: NOT_ARRIVED.test(error instanceof Error ? error.message : String(error)) };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: ErrorBoundaryState): Partial<ErrorBoundaryState> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown) {
    console.error('[BandWith] render error', error);
    // A screen that fails to draw never reaches window.onerror in production.
    void reportClientError('render', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // The page is reloading onto a new web release (src/lib/staleBuildReload.ts).
    if (isReloadingForNewBuild()) return null;
    const { fallback } = this.props;
    if (typeof fallback === 'function') return fallback({ missing: !!this.state.missing, again: () => this.setState({ failed: false }) });
    if (fallback !== 'app') return fallback;
    return (
      <div
        data-bw-app-stopped=""
        className="bw-fold-message fixed inset-0 flex flex-col items-center justify-center overflow-y-auto bg-background text-foreground"
        style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
      >
        {/* No signal: it says so, and reloads by itself once it is back. */}
        <ErrorState
          {...(!this.state.missing && { title: t('Something went wrong'), body: t('Reload to try again.'), anySignal: true })}
          retryLabel={t('Reload')}
          onRetry={() => window.location.reload()}
          className="my-auto"
        />
      </div>
    );
  }
}
