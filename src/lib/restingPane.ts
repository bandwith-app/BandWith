import { useCallback, useEffect, useRef } from 'react';
import { runGuarded } from '@/lib/unsavedGuard';
import type { LayerId } from '@/app/nav/navModel';
import { hubCovered, useNavOptional } from '@/app/nav/useNav';

/**
 * Two columns (tablet on its side, computer): the right one is never empty (owner, Dec 27). Until a row is
 * tapped it shows one by itself: the song being learned, the first person, the paper waiting for an answer.
 *
 * That one is only shown. It takes no focus, isn't a step of Back, marks nothing as read, starts nothing and
 * downloads nothing large. Touched, it is the one the person has open, as if they had tapped its row.
 */

/**
 * Which row that is, or null while `open` (the person's own) is there. It stays the same while the list is
 * read again, filtered or sorted, and after the open one is closed: only gone, or on another tab or in
 * another band (`scope`), it is `first` again. An `open` one the list doesn't have any more (another band's,
 * deleted elsewhere) has nothing to show: `first` is there too, so read this one before `open`. `keep`: the
 * open one stands without the list (still being read, or with something typed in it). `folds`: on one column they
 * are cards that open in place (Money): one folded away there is not the one being read any more.
 */
export function useRestingId({ on: asked, open, ids, first, scope, keep = false, folds = false }: { on: boolean; open: string | null; ids: readonly string[]; first: string | null | undefined; scope: string; keep?: boolean; folds?: boolean }): string | null {
  const on = !useHubInFront() && asked;
  const held = useRef<{ scope: string; id: string } | null>(null);
  if (open && ids.includes(open)) {
    held.current = { scope, id: open };
    return null;
  }
  if (folds && !asked && !open) held.current = null;
  if (!on || (open && keep)) return null;
  if (!held.current || held.current.scope !== scope || !ids.includes(held.current.id)) held.current = first ? { scope, id: first } : null;
  return held.current?.id ?? null;
}

/** `onTouch` as the page beside the list is touched, clicked or typed in, before what was touched hears it. */
export function useRestingTouch(resting: boolean, onTouch: () => void) {
  const ref = useRef(onTouch);
  ref.current = onTouch;
  useEffect(() => {
    if (!resting) return;
    const touched = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.key === 'Tab' || e.key === 'Escape')) return;
      const pane = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-bw-beside]') : null;
      if (!pane) return;
      const inside = pane.contains(document.activeElement);
      ref.current();
      if (inside) window.requestAnimationFrame(() => keepFocus(pane));
    };
    const kinds = ['pointerdown', 'click', 'keydown'] as const;
    kinds.forEach((k) => document.addEventListener(k, touched, true));
    return () => kinds.forEach((k) => document.removeEventListener(k, touched, true));
  }, [resting]);
}

/** What had the focus was only there at rest (Open the score) and went: the focus stays in the page, on what took its place. */
function keepFocus(pane: HTMLElement) {
  if (!pane.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
  const to = pane.querySelector<HTMLElement>('[data-took-place]') ?? pane;
  if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
  to.focus({ preventScroll: true });
}

/** Something opened since (a gig, a chat, from a notice or a link) stands over that column: what opens by itself waits for it to go. */
export function useHubInFront(): boolean {
  const nav = useNavOptional();
  return !!nav?.top.detail && !nav.top.detail.own;
}

/**
 * A row picked on two columns (`pick` puts it on the page beside): what is typed there is asked about first, and a
 * gig or a chat opened since over that column leaves it, so the page picked is the one seen.
 */
export function usePickBeside(): (pick: () => void) => void {
  const nav = useNavOptional();
  const latest = useRef(nav);
  latest.current = nav;
  return useCallback((pick: () => void) => {
    runGuarded(() => {
      const front = latest.current?.top.detail;
      if (front && !front.own) latest.current?.close(front.id);
      pick();
    });
  }, []);
}

/** A gig, a chat or a page opened since is in front of the page `hub`, and of what it has open (not Home's next gig, shown by itself). */
export function useHubWaits(hub: LayerId): boolean {
  const nav = useNavOptional();
  return !!nav && !(nav.top.detail?.own && !nav.top.over) && hubCovered(nav, nav.top, hub);
}

/**
 * On what a page has open, while something opened since is in front of it: upright on a tablet both slide over the
 * same place, and this one stood over the gig or the chat, so the tap on its notification looked dead (tablet.css).
 */
export const waitsUnder = (waits: boolean) => (waits ? { 'data-bw-waits': '' } : {});

/** How a detail comes in: beside its list it is simply there, and nothing moves when another row is tapped; over it, it slides. */
export const paneMotion = (beside: boolean) =>
  beside
    ? { initial: false as const, animate: { x: 0 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' }, transition: { type: 'tween' as const, duration: 0.3, ease: 'easeOut' as const } };

/**
 * On the detail of a list on two columns: it is beside it, so opening it leaves the focus on the row (pageLayers.ts).
 * `resting`: shown by itself, so under whatever was opened there, before it or after (tablet.css, raiseLayer.ts).
 */
export const besideList = (beside: boolean, resting = false) => (beside ? { 'data-bw-beside': resting ? 'resting' : '' } : {});
