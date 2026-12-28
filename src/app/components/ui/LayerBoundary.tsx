import React from 'react';
import { t } from '@/lib/i18n';
import { cn } from './utils';
import { ErrorBoundary } from './ErrorBoundary';
import { ErrorState } from './ErrorState';

/** Where the layer stands: a list on the left page, a page on the right one (phones: the whole screen); null: in its place in the page. */
type Pane = 'hub' | 'detail' | null;

/**
 * One large layer (the gig, a quote, the repertoire, a tab's page) that fails to draw: only that one says so, with
 * the way to try again and the way out. The rest of the app stays (N2). Without it one bad row took the whole app down.
 */
export const LayerBoundary: React.FC<{ children: React.ReactNode; pane?: Pane; /** Closes the layer. */ onClose?: () => void; /** A list standing over the page in front of it. */ front?: boolean; /** Mounted closed: a failure shows nothing. */ shut?: boolean; resetKey?: unknown }> = ({ children, pane = 'detail', onClose, front, shut, resetKey }) => (
  <ErrorBoundary
    resetKey={resetKey}
    fallback={({ missing, again }) => {
      if (shut) return null;
      const words = (
        <ErrorState
          {...(!missing && { title: t('Something went wrong'), body: t('The rest of the app still works.'), anySignal: true })}
          // A file of the app that never came is asked for again only by loading the app again.
          {...(missing && { retryLabel: t('Reload') })}
          onRetry={missing ? () => window.location.reload() : again}
          onBack={onClose}
          className="my-auto"
        />
      );
      if (!pane) return words;
      return (
        <div
          data-bw-layer-stopped=""
          className={cn(pane === 'hub' ? 'bw-pane-hub' : 'bw-pane-detail', pane === 'hub' && !front ? 'z-[72]' : 'z-[102]', 'bw-fold-message fixed inset-0 flex flex-col overflow-y-auto bg-background text-foreground')}
          style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
        >
          {words}
        </div>
      );
    }}
  >
    {children}
  </ErrorBoundary>
);

/** A layer in its boundary; its own onClose (or onBack, or `back`) is the way out. Closed and opened again (or on another thing: `of`), it is drawn again. */
export function guardLayer<P extends object>(Layer: React.ComponentType<P>, pane: Pane = 'detail', of?: (props: P) => unknown, back?: () => void): React.FC<P> {
  const Guarded: React.FC<P> = (props) => {
    const { onClose, onBack, isOpen, open, front } = props as { onClose?: () => void; onBack?: () => void; isOpen?: boolean; open?: boolean; front?: boolean };
    const close = onClose ?? onBack ?? back;
    return (
      <LayerBoundary pane={pane} front={front} onClose={close && (() => close())} shut={isOpen === false || open === false} resetKey={of ? of(props) : isOpen ?? open}>
        <Layer {...props} />
      </LayerBoundary>
    );
  };
  return Guarded;
}
