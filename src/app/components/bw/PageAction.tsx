import React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/app/components/ui/utils';

/**
 * The bar at the foot of a page, with its one main button (2.0): always there, whatever the page shows, an empty
 * list too. It sits at the end of the page's column (`flex flex-col` with `px-4`, and no bottom padding of its own
 * while the bar is there). One to a page. A slot (`ref`, no children) that nothing went into is never drawn, and the
 * page ends with the room it always has at its end.
 */
export const PageAction = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { /** The page covers the whole screen, the tab bar too: no room is kept for it. */ wholeScreen?: boolean }>(
  ({ className, style, children, wholeScreen = false, ...rest }, ref) => {
    // bw-sticky-cta: above the tab bar, the Duo's rail and the mini player (tablet.css, duo-panes.css, index.css).
    const over = !wholeScreen && 'bw-sticky-cta';
    const end = { paddingBottom: 'calc(var(--safe-bottom) + 16px)' };
    return (
      <>
        <div
          ref={ref}
          data-page-action
          {...rest}
          className={cn(over, 'peer sticky bottom-0 z-20 mt-auto -mx-4 px-4 pt-3 bg-background empty:hidden', className)}
          style={{ ...end, ...style }}
        >
          {children}
        </div>
        {!children && <div data-page-end aria-hidden className={cn(over, 'shrink-0 peer-[:not(:empty)]:hidden')} style={end} />}
      </>
    );
  },
);
PageAction.displayName = 'PageAction';

/** The main button of a part of the page, in the page's bar: `slot` is the bar (or a place in it), once it is there. */
export const InPageAction: React.FC<{ slot: HTMLElement | null | undefined; children: React.ReactNode }> = ({ slot, children }) => (slot ? createPortal(children, slot) : null);
