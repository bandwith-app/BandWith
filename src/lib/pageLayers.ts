import { useEffect } from 'react';
import { publishPages } from './stageSong';
import { drawnOnTop, drawnOver, fillsWindow, heightOf, isTextEntry, trapPage, trapsItself } from './focusTrap';

/**
 * Full pages that open over another (2.0): an event, New rehearsal, a hub, a song. They cover
 * the page beneath, but a keyboard or a screen reader still walked into it: on a phone 41
 * controls of Home were in the way behind every page. All of them are told apart by their
 * own classes, so one watcher sees to each, also to a page added tomorrow:
 *
 * - it is announced as a dialog, by the title on it;
 * - what is behind can't be reached (focusTrap); the menu or the player drawn over a page can;
 * - closed, the focus is back on what opened it.
 *
 * A page beside another (tablet, computer, Duo book) covers nothing: it takes the focus and
 * gives it back, and both can be reached (the page beside its own list, `data-bw-beside`, leaves the
 * focus on the row: restingPane.ts). A form opened over it in the same column (New contract, Edit, Add song)
 * covers it there: until it goes, what is under it can't be reached either (`inert`). A page that sees to itself (the inbox) is left alone.
 */
const PAGE = '.bw-pane-hub,.bw-pane-detail,.bw-hub-shell';
const BARS = '.bw-nav-bar,.bw-mini-player';
/** What a list shows beside itself at rest (bw/StartPage): under a page opened over it, out of reach. */
const RESTING = '.bw-pane-start';
const TITLE = 'h1,h2,[role="heading"]';

interface Held {
  opener: HTMLElement | null;
  release: ((closed: boolean) => void) | null;
  /** The attributes given here, to take back. */
  given: Set<string>;
}

let nameCounter = 0;

const covers = fillsWindow;
/** Made inert here, under another page of its column. */
const UNDER = 'data-bw-under';
const onScreen = (el: HTMLElement): boolean => el.offsetWidth > 0 && el.offsetHeight > 0 && !(el.hasAttribute(UNDER) ? el.parentElement?.closest('[hidden],[inert],[aria-hidden="true"]') : el.closest('[hidden],[inert],[aria-hidden="true"]'));
/** `o` takes all the place of `el` and stands over it; neither is the whole window (that one traps: focusTrap). */
const coversPage = (o: HTMLElement, el: HTMLElement): boolean =>
  !o.contains(el) &&
  !el.contains(o) &&
  !covers(o) &&
  getComputedStyle(o).visibility !== 'hidden' &&
  o.offsetLeft <= el.offsetLeft + 1 &&
  o.offsetTop <= el.offsetTop + 1 &&
  o.offsetLeft + o.offsetWidth >= el.offsetLeft + el.offsetWidth - 1 &&
  o.offsetTop + o.offsetHeight >= el.offsetTop + el.offsetHeight - 1 &&
  drawnOver(o, el);

function give(el: HTMLElement, held: Held, name: string, value: string | null) {
  if (value === null) {
    if (held.given.delete(name)) el.removeAttribute(name);
    return;
  }
  if (el.hasAttribute(name) && !held.given.has(name)) return;
  held.given.add(name);
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Its title: the page's first heading. None yet (loading): no role without a name. */
function describe(el: HTMLElement, held: Held, modal: boolean) {
  const own = el.hasAttribute('role') && !held.given.has('role');
  const named = (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) && !held.given.has('aria-labelledby');
  const title = named ? null : el.querySelector<HTMLElement>(TITLE);
  if (title && !title.id) title.id = `bw-page-title-${++nameCounter}`;
  if (title) give(el, held, 'aria-labelledby', title.id);
  if (!named && !title) return;
  // "added": what looks for sheets (useLayerOpen, the pedals) doesn't take a page for one.
  if (!own) {
    give(el, held, 'data-bw-page', 'added');
    give(el, held, 'role', 'dialog');
  } else give(el, held, 'data-bw-page', 'own');
  give(el, held, 'aria-modal', modal ? 'true' : null);
}

export function watchPages(root: HTMLElement = document.body): () => void {
  const pages = new Map<HTMLElement, Held>();
  const openers = new Map<HTMLElement, HTMLElement | null>();
  let frame = 0;
  let settled = 0;
  // Where the focus was before the page took it as it opened (a field with autofocus).
  let last: HTMLElement | null = null;
  let before: HTMLElement | null = null;
  const onFocus = (e: FocusEvent) => {
    if (!(e.target instanceof HTMLElement) || e.target === last) return;
    before = last;
    last = e.target;
  };
  const plan = () => {
    if (!frame) frame = window.requestAnimationFrame(scan);
  };
  // A page can be put in front without a new one coming (a song's, over its setlist): the other is then under it.
  const heights = new WeakMap<HTMLElement, number>();
  const numbers = new WeakMap<HTMLElement, number>();
  let seen = 0;
  const raised = new MutationObserver((records) => {
    if (records.some((r) => heights.get(r.target as HTMLElement) !== heightOf(r.target as HTMLElement))) plan();
  });
  const scan = () => {
    frame = 0;
    const list = Array.from(root.querySelectorAll<HTMLElement>(PAGE)).filter((el) => onScreen(el) && !trapsItself(el));
    // First what can be reached again: the focus goes back to a button of it.
    const under = [
      ...list.filter((el) => el.matches('.bw-pane-detail') && !covers(el) && list.some((o) => o.matches('.bw-pane-detail') && coversPage(o, el))),
      ...Array.from(root.querySelectorAll<HTMLElement>(RESTING)).filter((el) => onScreen(el) && list.some((o) => o.matches('.bw-pane-detail,.bw-pane-hub') && coversPage(o, el))),
    ];
    root.querySelectorAll(`[${UNDER}]`).forEach((el) => {
      if (under.includes(el as HTMLElement)) return;
      el.removeAttribute(UNDER);
      el.removeAttribute('inert');
    });
    for (const [el, held] of pages) {
      if (el.isConnected) continue;
      pages.delete(el);
      if (held.release) held.release(true);
      else if ((!document.activeElement || document.activeElement === document.body) && held.opener?.isConnected && !isTextEntry(held.opener)) held.opener.focus({ preventScroll: true });
    }
    for (const el of list) {
      if (!heights.has(el)) raised.observe(el, { attributes: true, attributeFilter: ['class', 'style', 'data-under-song', 'data-bw-waits'] });
      heights.set(el, heightOf(el));
    }
    // Another one is another page to read: the offline bar comes and goes with it. (On two columns the list stays where it is.)
    // (A date picker hides them from a screen reader while it is open: they are still the same pages.)
    const hidden = Array.from(root.querySelectorAll(PAGE)).some((el) => el.closest('[data-aria-hidden]'));
    if (!hidden) publishPages(
      (document.documentElement.hasAttribute('data-bw-two-pane') ? [] : list)
        .map((el) => numbers.get(el) ?? (numbers.set(el, ++seen), seen))
        .join(' '),
    );
    // One frame: the page inside another's (or drawn twice for its exit) comes after it.
    for (const el of list) {
      let held = pages.get(el);
      const isNew = !held;
      if (!held) {
        const at = openers.has(el) ? openers.get(el)! : (document.activeElement as HTMLElement | null);
        held = { opener: at && at !== document.body ? at : null, release: null, given: new Set() };
        pages.set(el, held);
        // Once more when it has come in: the menu may still be leaving.
        window.clearTimeout(settled);
        settled = window.setTimeout(plan, 600);
      }
      const full = covers(el);
      // In its other half (tablet, computer): both can be reached, so neither is modal.
      const beside = full && list.some((o) => o !== el && !el.contains(o) && !o.contains(el) && !covers(o) && drawnOnTop(o));
      const over = full ? Array.from(document.querySelectorAll<HTMLElement>(BARS)).filter((c) => !el.contains(c) && drawnOnTop(c)) : [];
      // On a phone, a page with the menu under it is one of the menu's own (Band): not one over another.
      const ofTheMenu = !document.documentElement.hasAttribute('data-bw-wide') && over.some((c) => c.matches('.bw-nav-bar'));
      if (ofTheMenu) held.given.forEach((name) => give(el, held!, name, null));
      else describe(el, held, full && !over.length && !beside);
      if (full && !held.release) held.release = trapPage(el, held.opener);
      else if (!full && held.release) {
        held.release(false);
        held.release = null;
      } else if (!full && isNew && !el.hasAttribute('data-bw-beside') && !isTextEntry(document.activeElement)) {
        const at = document.activeElement;
        // Not from a field or a sheet that opened with it.
        if (!at || at === document.body || at === held.opener) {
          if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
          el.focus({ preventScroll: true });
        }
      }
    }
    openers.clear();
    for (const el of under) {
      if (el.hasAttribute('inert')) continue;
      el.setAttribute(UNDER, '');
      el.setAttribute('inert', '');
    }
  };
  const observer = new MutationObserver((records) => {
    // Only what makes a difference: a live screen changes many times a second.
    const counts = `${PAGE},${BARS},${TITLE},${RESTING}`;
    let found = false;
    for (const r of records) {
      if (pages.size) for (const n of [...Array.from(r.addedNodes), ...Array.from(r.removedNodes)]) found = found || (n instanceof HTMLElement && (n.matches(counts) || !!n.querySelector(counts)));
      r.addedNodes.forEach((n) => {
        if (!(n instanceof HTMLElement)) return;
        for (const el of [...(n.matches(PAGE) ? [n] : []), ...Array.from(n.querySelectorAll<HTMLElement>(PAGE))]) {
          found = true;
          const at = document.activeElement as HTMLElement | null;
          if (!openers.has(el)) openers.set(el, at && el.contains(at) ? before : at);
        }
      });
    }
    if (found) plan();
  });
  observer.observe(root, { childList: true, subtree: true });
  // Folded, unfolded, turned: a page can start or stop covering the other.
  const posture = new MutationObserver(plan);
  posture.observe(document.documentElement, { attributes: true });
  // Whatever changed in between, the next tap finds each page as it stands.
  const onTap = () => {
    if (root.querySelector(`[${UNDER}]`)) plan();
  };
  document.addEventListener('focusin', onFocus, true);
  window.addEventListener('resize', plan);
  document.addEventListener('pointerdown', onTap, true);
  plan();
  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    window.clearTimeout(settled);
    observer.disconnect();
    posture.disconnect();
    raised.disconnect();
    document.removeEventListener('pointerdown', onTap, true);
    document.removeEventListener('focusin', onFocus, true);
    window.removeEventListener('resize', plan);
    root.querySelectorAll(`[${UNDER}]`).forEach((el) => {
      el.removeAttribute(UNDER);
      el.removeAttribute('inert');
    });
    for (const [el, held] of pages) {
      held.release?.(false);
      held.given.forEach((name) => el.removeAttribute(name));
    }
    pages.clear();
    publishPages('');
  };
}

/** Once, where the app's pages are. */
export function usePageLayers(): void {
  useEffect(() => (typeof MutationObserver === 'undefined' ? undefined : watchPages()), []);
}
