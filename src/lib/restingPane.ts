import { useEffect, useRef } from 'react';
import { useNavOptional } from '@/app/nav/useNav';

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
 * another band (`scope`), it is `first` again.
 */
export function useRestingId({ on: asked, open, ids, first, scope }: { on: boolean; open: string | null; ids: readonly string[]; first: string | null | undefined; scope: string }): string | null {
  const on = !useHubInFront() && asked;
  const held = useRef<{ scope: string; id: string } | null>(null);
  if (open && ids.includes(open)) {
    held.current = { scope, id: open };
    return null;
  }
  if (!on || open) return null;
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
      if (e.target instanceof Element && e.target.closest('[data-bw-beside]')) ref.current();
    };
    const kinds = ['pointerdown', 'click', 'keydown'] as const;
    kinds.forEach((k) => document.addEventListener(k, touched, true));
    return () => kinds.forEach((k) => document.removeEventListener(k, touched, true));
  }, [resting]);
}

/** Something opened since (a gig, a chat, from a notice or a link) stands over that column: what opens by itself waits for it to go. */
export function useHubInFront(): boolean {
  const nav = useNavOptional();
  return !!nav?.top.detail && !nav.top.detail.own;
}

/** How a detail comes in: beside its list it is simply there, and nothing moves when another row is tapped; over it, it slides. */
export const paneMotion = (beside: boolean) =>
  beside
    ? { initial: false as const, animate: { x: 0 }, exit: { opacity: 0 }, transition: { duration: 0 } }
    : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' }, transition: { type: 'tween' as const, duration: 0.3, ease: 'easeOut' as const } };

/** On the detail of a list on two columns: it is beside it, so opening it leaves the focus on the row (pageLayers.ts). */
export const besideList = (beside: boolean) => (beside ? { 'data-bw-beside': '' } : {});
