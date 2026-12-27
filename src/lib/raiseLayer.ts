/**
 * Detail screens share the right pane on the iPad and the open Duo, each with
 * a fixed z-index. A screen opened from the list column while a higher one
 * already fills the pane (Edit profile, a chat) would open underneath it and
 * the tap would look dead. Used as a ref callback, this lifts the screen just
 * above the detail screens already showing, staying under the app's own
 * confirm sheets (z-170) and the Duo rail (z-190). Once those are gone it is
 * back at its own level: lifted, it is over the small player too (z-96).
 */
const CEILING = 160;

export function raiseAboveOpenPanes(probe: HTMLElement | null): void {
  raise(probe, '.bw-pane-detail');
}

/** Lifted now: its own level, as it was written on it, and what waits for the panes under it to go. */
const lifted = new WeakMap<HTMLElement, { own: number; inline: string; mo: MutationObserver | null }>();

function raise(probe: HTMLElement | null, panes: string): void {
  // Put on an element inside the screen: a ref on AnimatePresence's direct
  // child makes motion read `props.ref`, which React 18 warns about.
  const el = probe?.closest<HTMLElement>('.bw-pane-detail') ?? null;
  // One shown by itself beside its list never comes over what somebody opened (restingPane.ts).
  if (!el || typeof window === 'undefined' || el.matches('[data-bw-beside="resting"]')) return;
  const was = lifted.get(el);
  const own = was?.own ?? (Number.parseInt(window.getComputedStyle(el).zIndex, 10) || 0);
  let top = own;
  let over: HTMLElement[] = [];
  document.querySelectorAll<HTMLElement>(panes).forEach((other) => {
    if (other === el || other.contains(el) || el.contains(other)) return;
    if (other.getClientRects().length === 0) return;
    const z = Number.parseInt(window.getComputedStyle(other).zIndex, 10);
    if (!Number.isFinite(z) || z < own) return;
    over.push(other);
    top = Math.max(top, z + 1);
  });
  if (top <= own) return;
  was?.mo?.disconnect();
  const inline = was?.inline ?? el.style.zIndex;
  el.style.zIndex = String(Math.min(top, CEILING));
  const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
    // Closed, not only hidden: one hidden while a hub is up comes back, and stays under this page.
    const left = over.filter((pane) => pane.isConnected);
    if (el.isConnected && left.length === over.length) return;
    over = left;
    if (el.isConnected && left.length) {
      const highest = Math.max(...left.map((pane) => Number.parseInt(window.getComputedStyle(pane).zIndex, 10) || 0));
      el.style.zIndex = String(Math.min(Math.max(highest + 1, own), CEILING));
      return;
    }
    mo?.disconnect();
    lifted.delete(el);
    el.style.zIndex = inline;
  });
  lifted.set(el, { own, inline, mo });
  mo?.observe(document.body, { childList: true, subtree: true });
}

/**
 * The same for a page opened while another pane is still on its way: Home's
 * first event, or Settings' profile editor, hidden until the hub that closes
 * is gone. Lifted again as panes show up in the first moments, until the
 * first tap: a pane the person opens is the newer one and stays on top.
 * Returns the clean-up.
 */
export function raiseAsPanesArrive(probe: HTMLElement | null): () => void {
  raiseAboveOpenPanes(probe);
  // Lyrics that open now open over this page (Resume brings them back with it): newer, not on their way.
  const lift = () => raise(probe, '.bw-pane-detail:not(.bw-fold-reader)');
  if (typeof MutationObserver === 'undefined') return () => {};
  const mo = new MutationObserver(lift);
  mo.observe(document.body, { childList: true, subtree: true });
  const stop = () => {
    mo.disconnect();
    window.clearTimeout(timer);
    window.removeEventListener('click', stop, true);
  };
  const timer = window.setTimeout(stop, 1500);
  window.addEventListener('click', stop, true);
  return stop;
}

/**
 * Ref callback for an element inside a row's pop-up menu (see
 * raiseAboveOpenPanes on why not the menu itself): a row low on the screen
 * scrolls so the whole menu shows above the tab bar (give the menu a
 * scroll-margin-bottom), or the menu opens upward when the list ends there.
 * A module-level function, so React calls it once on mount, not on every render.
 */
export function revealMenu(probe: HTMLElement | null): void {
  const el = probe?.closest<HTMLElement>('[role="menu"]');
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollIntoView?.({ block: 'nearest' });
    // The last rows can't scroll any higher: open the menu upward instead.
    const clearance = Number.parseFloat(window.getComputedStyle(el).scrollMarginBottom) || 0;
    const r = el.getBoundingClientRect();
    if (r.bottom > window.innerHeight - clearance && r.top - r.height > 48) {
      el.style.top = 'auto';
      el.style.bottom = '100%';
      el.style.marginTop = '0';
      el.style.transformOrigin = 'bottom right';
    }
  });
}

/** The scroll margin that keeps a revealed menu clear of the floating tab bar. */
export const MENU_SCROLL_MARGIN = { scrollMarginBottom: 'calc(var(--safe-bottom, 0px) + 112px)' } as const;
