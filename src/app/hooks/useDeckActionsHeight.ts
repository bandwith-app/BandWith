import { useCallback, useRef } from 'react';
import { watchSize } from '@/lib/watchSize';

/** The Deck's room for its pinned action bar (src/styles/index.css). */
export const DECK_ACTIONS_VAR = '--bw-deck-actions-h';

/**
 * Block 7 low (b): a ref for what a Deck form's pinned action bar
 * (`.bw-deck-actions`) holds. It writes the bar's real height, plus its 12px
 * above and 12px more, on the Deck, so `scroll-padding-bottom` keeps a focused
 * field clear of the whole bar, also when a notice sits above the buttons
 * (80px when nothing measured it: the 56px buttons alone).
 */
export function useDeckActionsHeight(): (el: HTMLElement | null) => void {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    cleanup.current?.();
    cleanup.current = null;
    const deck = el?.closest<HTMLElement>('.bw-fold-deck');
    if (!el || !deck) return;
    const stop = watchSize(el, () => deck.style.setProperty(DECK_ACTIONS_VAR, `${Math.ceil(el.getBoundingClientRect().height) + 24}px`));
    cleanup.current = () => {
      stop();
      deck.style.removeProperty(DECK_ACTIONS_VAR);
    };
  }, []);
}
