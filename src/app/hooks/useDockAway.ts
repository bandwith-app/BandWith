import { useEffect } from 'react';

/**
 * Takes the floating dock away while a form in the page is open (band
 * details). On a phone on its side, and on the Deck in Laptop pose, the form
 * is taller than the room above the dock, so a field always waited under it
 * ("Home base city", 12-06). Same as while typing, where the dock is away
 * too. The rule is in index.css (`data-bw-form-open`).
 */
let holders = 0;

export function useDockAway(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    holders += 1;
    document.documentElement.setAttribute('data-bw-form-open', '');
    return () => {
      holders = Math.max(0, holders - 1);
      if (holders === 0) document.documentElement.removeAttribute('data-bw-form-open');
    };
  }, [active]);
}
