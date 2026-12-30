/**
 * While BandWith is locked, only what is allowed can be seen, touched or reached by keyboard and screen reader:
 * every other part of the page is made inert and unseen, whatever drew it and whenever it came (a notification's
 * page, a sheet already open under Live, the player, a toast). It fails closed: a new layer is out until it says
 * it belongs to Live.
 */

const ALWAYS = '#bw-splash';
const WALLED = 'data-bw-walled';

const skip = (el: Element) => el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK';

function set(el: Element, walled: boolean) {
  if (walled) {
    if (el.hasAttribute(WALLED)) return;
    // What was inert before stays so when the wall goes.
    el.setAttribute(WALLED, el.hasAttribute('inert') ? 'kept' : '');
    el.setAttribute('inert', '');
  } else {
    const was = el.getAttribute(WALLED);
    if (was === null) return;
    el.removeAttribute(WALLED);
    if (was !== 'kept') el.removeAttribute('inert');
  }
}

function walk(el: Element, allowed: string) {
  for (const child of Array.from(el.children)) {
    if (skip(child)) continue;
    if (child.matches(allowed)) set(child, false);
    else if (child.querySelector(allowed)) {
      set(child, false);
      walk(child, allowed);
    } else set(child, true);
  }
}

/** Puts up the wall around `allowed` (a selector) and keeps it up. Returns what takes it down. */
export function raiseWall(allowed: string, onChange?: () => void): () => void {
  const all = `${allowed}, ${ALWAYS}`;
  const apply = () => {
    walk(document.body, all);
    onChange?.();
  };
  apply();
  const watch = new MutationObserver(apply);
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-bw-lock-ok'] });
  return () => {
    watch.disconnect();
    document.querySelectorAll(`[${WALLED}]`).forEach((el) => set(el, false));
  };
}
