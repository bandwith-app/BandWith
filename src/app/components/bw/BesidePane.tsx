import React from 'react';
import { createPortal } from 'react-dom';

/**
 * The right column of a hub page on two columns, when what stands there is a part of the page and not a row
 * opened (the next gig's kit, who covers what): always there, nothing to close (HubLayout, restingPane.ts).
 */
export const BesidePane: React.FC<{ label: string; /** Its PaneHead. */ head: React.ReactNode; children: React.ReactNode; testId?: string }> = ({ label, head, children, testId }) =>
  createPortal(
    <div
      role="region"
      aria-label={label}
      data-bw-beside=""
      data-testid={testId}
      className="bw-pane-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehavior: 'contain' }}
    >
      {head}
      <div className="w-full max-w-2xl mx-auto px-4 pt-3 flex flex-col gap-4" style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 32px)' }}>
        {children}
      </div>
    </div>,
    document.body,
  );
