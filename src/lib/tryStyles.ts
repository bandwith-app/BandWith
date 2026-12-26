/**
 * Tries styles on an element (a size, to see if its words fit) and puts back what it had. Transitions are
 * off meanwhile, and until the style put back has been taken: with Reduce Motion everything has a 0.01 ms
 * transition, so the size tried last stayed for one frame, the title jumped and its watcher ran in a loop.
 */
export function tryStyles(el: HTMLElement, attempt: () => void) {
  const saved = el.getAttribute('style');
  el.style.transitionProperty = 'none';
  try {
    attempt();
  } finally {
    el.setAttribute('style', `${saved ? `${saved.replace(/[;\s]*$/, '')}; ` : ''}transition-property: none`);
    void getComputedStyle(el).fontSize;
    if (saved === null) el.removeAttribute('style');
    else el.setAttribute('style', saved);
  }
}
