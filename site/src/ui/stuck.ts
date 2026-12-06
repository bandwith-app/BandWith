/**
 * A sticky element that should look different once it is stuck (the pricing
 * switch over stacked cards: an Ink band under the nav). CSS can't tell
 * "stuck" in every browser yet, so this sets `.is-stuck` when the element's top
 * has reached its sticky offset.
 */

/** Sets `.is-stuck` on `el` when its top is at (or above) `offset()`. */
export function markStuck(el: HTMLElement, offset: () => number) {
  el.classList.toggle('is-stuck', el.getBoundingClientRect().top <= offset() + 0.5);
}

/** Keeps `.is-stuck` current while the page scrolls or resizes. */
export function watchStuck(el: HTMLElement | null) {
  if (!el) return;
  const offset = () => parseFloat(getComputedStyle(el).top) || 0;
  let queued = false;
  const update = () => {
    queued = false;
    if (getComputedStyle(el).position !== 'sticky') return el.classList.remove('is-stuck');
    markStuck(el, offset);
  };
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
}
