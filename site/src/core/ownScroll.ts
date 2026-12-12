/**
 * Has the reader scrolled by hand yet (wheel, finger, keys)?
 * The header steps aside only for that. A scroll the page makes itself
 * (arriving at /get/#web or /features/stage/#try, a layout that settles late)
 * used to hide the menu on arrival, or not, depending on which came first.
 */
let own = false;
if (typeof addEventListener === 'function') {
  for (const e of ['wheel', 'touchmove', 'keydown']) addEventListener(e, () => { own = true; }, { passive: true, capture: true, once: true });
}
export const ownScroll = (): boolean => own;
