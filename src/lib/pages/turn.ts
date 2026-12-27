import { useEffect, type RefObject } from 'react';
import { isUnder, pedalStep, pedalTargetFree } from '@/lib/swipeNav';

/** At most this much of what is seen goes by at a turn: the last lines are still there, at the top. */
const TURN = 0.9;
/** A page that starts no nearer than this is where the turn stops: a whole page, from its top. */
const NEAR = 0.45;
const OWN_ARROWS = '[role="tablist"],[role="slider"],[role="menu"],[role="listbox"],[role="radiogroup"]';

/**
 * Where a turn goes, `null` when there is nothing more that way. Nothing is ever jumped over.
 * `tops`: where each page starts; `at`: how far down it is now; `view`: how tall what is seen is; `end`: the last place.
 */
export function turnTo(tops: readonly number[], at: number, view: number, end: number, d: 1 | -1): number | null {
  if (view <= 0 || (d > 0 ? at >= end - 2 : at <= 2)) return null;
  const far = at + d * view * TURN;
  const page = tops.filter((y) => (y - at) * d >= view * NEAR && (y - at) * d <= view * TURN);
  const to = page.length ? page[d > 0 ? page.length - 1 : 0] : far;
  return Math.round(Math.max(0, Math.min(end, to)));
}

/**
 * A page-turner pedal (← →, Page Up / Down; ↑ ↓ too, as some send) turns the pages of a score first, and only past
 * the last one goes on to the next song, as it did. Not while the music moves the pages by itself.
 */
export function usePageTurns(root: RefObject<HTMLElement | null>, shown: boolean, scrollerOf: (el: Element | null) => HTMLElement | null) {
  useEffect(() => {
    if (!shown) return;
    const key = (e: KeyboardEvent) => {
      const d = pedalStep(e) ?? (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ? null : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : null);
      const el = root.current;
      if (!d || !el || e.defaultPrevented) return;
      const on = e.target instanceof Element ? e.target : null;
      // A field, or a sheet on top of the pages: the keys are theirs. The screen the pages are in may be a dialog itself.
      if (on?.closest(OWN_ARROWS) || (!pedalTargetFree(on) && (/^(INPUT|TEXTAREA|SELECT)$/.test(on!.tagName) || (on as HTMLElement).isContentEditable || !on!.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"]')?.contains(el)))) return;
      if (!el.getClientRects().length || el.querySelector('[data-place][data-follow-now],[data-place][data-count-first]')) return;
      // Only the pages the person sees: the ones of a screen still open under it, or under a sheet, stay.
      if (isUnder(el)) return;
      const s = scrollerOf(el);
      if (!s) return;
      const zero = s.getBoundingClientRect().top - s.scrollTop;
      const tops = [...el.querySelectorAll('[data-page-box]')].map((p) => p.getBoundingClientRect().top - zero);
      const to = turnTo(tops, s.scrollTop, s.clientHeight, s.scrollHeight - s.clientHeight, d);
      if (to === null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      s.scrollTop = to;
    };
    // Before the screen's own keys, which go to another song.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [root, shown, scrollerOf]);
}
