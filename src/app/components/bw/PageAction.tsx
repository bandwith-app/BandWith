import React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/app/components/ui/utils';

/**
 * The bar at the foot of a page, with its one main button (2.0): always there, whatever the page shows, an empty
 * list too. It sits at the end of the page's column (`flex flex-col` with `px-4`, and no bottom padding of its own
 * while the bar is there). With nothing in it (a slot nothing went into) it is the free space at the page's end.
 */
export const PageAction = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(({ className, style, children, ...rest }, ref) => (
  <div
    ref={ref}
    data-page-action
    {...rest}
    className={cn('bw-sticky-cta sticky bottom-0 z-20 mt-auto -mx-4 px-4 pt-3 bg-background empty:static', className)}
    style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)', ...style }}
  >
    {children}
  </div>
));
PageAction.displayName = 'PageAction';

/** The main button of a part of the page, in the page's bar: `slot` is the bar (or a place in it), once it is there. */
export const InPageAction: React.FC<{ slot: HTMLElement | null | undefined; children: React.ReactNode }> = ({ slot, children }) => (slot ? createPortal(children, slot) : null);
