import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { hasUnsavedChanges, runGuarded } from '@/lib/unsavedGuard';

/**
 * Two columns: a list, and ONE page beside it. The pages of the navigation model (navModel.ts) take each other's
 * place by themselves. A page that is not in it (the guide, the Terms, To practice, Band files, My money, a new
 * band) stood on over whatever was tapped next in the list: the row lit up and nothing else changed, or two rows
 * were lit (owner, Dec 29). Every such page calls this: a tap on something in the list closes it first, after
 * asking about what was typed in it, and then the tap does what it does.
 *
 * What only changes the list itself (a filter, the search, a tick) leaves it there; so does its own lit row
 * (`ownRow`: Band files, My money). A page that covers the one its list has lit (the guide over a song) leaves at a
 * tap on that row too. Another tab brings its own page beside it: it leaves, unless something is typed in it.
 * On one column nothing beside it can be tapped, and this does nothing.
 */
interface Open {
  close: () => void;
  ownRow: boolean;
}
const open = new Set<Open>();

const KEEPS = ':disabled, [aria-disabled="true"], [role="switch"], [role="checkbox"], [role="radio"], [aria-pressed], [aria-expanded], [aria-haspopup]:not([aria-haspopup="dialog"]), [data-keeps-beside]';
const LIT = '[aria-current="true"], [aria-current="page"]';
const NOT_LIST = '.bw-pane-detail, .bw-sheet, .bw-nav-bar, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

/** The thing tapped, when it is in the list column and changes what stands beside it. */
function tappedInList(target: EventTarget | null): HTMLElement | null {
  if (!document.documentElement.hasAttribute('data-bw-two-pane') || !(target instanceof Element)) return null;
  const el = target.closest<HTMLElement>('button, a[href], [role="button"], [role="link"], [role="tab"]');
  if (!el || el.matches(KEEPS)) return null;
  if (el.matches('[role="tab"]') && (el.getAttribute('aria-selected') === 'true' || hasUnsavedChanges())) return null;
  // A page of the list column can be a dialog itself (Repertoire); one that opened over it is not the list.
  const layer = el.closest(NOT_LIST);
  return layer && !layer.matches('.bw-pane-hub, .bw-hub-shell') ? null : el;
}

function onClick(e: MouseEvent) {
  const el = tappedInList(e.target);
  if (!el) return;
  const leaving = [...open].filter((p) => !(p.ownRow && el.matches(LIT)));
  if (!leaving.length) return;
  if (!hasUnsavedChanges()) return flushSync(() => leaving.forEach((p) => p.close()));
  e.preventDefault();
  e.stopPropagation();
  runGuarded(() => {
    // What was let go has closed itself: only what is still there is closed here, or it would ask again.
    flushSync(() => {});
    flushSync(() => leaving.filter((p) => open.has(p)).forEach((p) => p.close()));
    el.click();
  });
}

export function useLeavesWithList(shown: boolean, close: () => void, { ownRow = false }: { ownRow?: boolean } = {}): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!shown) return;
    const page: Open = { close: () => latest.current(), ownRow };
    if (!open.size) document.addEventListener('click', onClick, true);
    open.add(page);
    return () => {
      open.delete(page);
      if (!open.size) document.removeEventListener('click', onClick, true);
    };
  }, [shown, ownRow]);
}
