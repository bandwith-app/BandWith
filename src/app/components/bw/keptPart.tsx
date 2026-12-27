import React from 'react';
import { createPortal } from 'react-dom';
import { moveInList } from './HubLayout';

/**
 * A part of the page that stays as it is, with what is typed and picked in it, while the page changes its layout
 * around it (a foldable closed or opened, a tablet turned, a window made narrow). `slot` goes on an empty
 * `className="contents"` where the layout wants the part; `keep(part)` is drawn once, at the same place in every layout.
 */
export function useKeptPart(): { slot: React.RefCallback<HTMLElement>; keep: (part: React.ReactNode) => React.ReactNode } {
  const [host] = React.useState(() => {
    const el = document.createElement('div');
    el.className = 'contents';
    return el;
  });
  const slot = React.useCallback((el: HTMLElement | null) => void el?.append(host), [host]);
  return {
    slot,
    // Up and Down go on from the list's other rows to these: React sends their keys here, not to the list.
    keep: (part) => createPortal(<div className="contents" onKeyDown={moveInList}>{part}</div>, host),
  };
}
