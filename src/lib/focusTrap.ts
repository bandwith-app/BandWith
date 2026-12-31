import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Keyboard focus for modal layers (BwSheet, the iPad composer): on open,
 * focus moves into the layer; Tab and Shift+Tab wrap inside it, so they never
 * reach the controls behind the scrim; on close, focus goes back to what
 * opened it (not into a text field: that would raise the on-screen keyboard).
 *
 * Only the top layer traps, and the order the layers opened in decides which
 * one that is, not where they sit in the page. A dialog, popover or menu that
 * opens while a trap is on (a portal on <body> such as the input-list editor,
 * a select's list) becomes the top layer by itself, but only if it is really
 * above: shown (not hidden, aria-hidden, inert or display:none), modal
 * (not aria-modal="false", like the band invite card), and not covered at its
 * centre by the layer on top (the scrim). A list that belongs to the top
 * layer (inside it, or controlled from it with aria-controls, like the venue
 * suggestions) is part of that layer. Focus moves into a new dialog (a
 * popover places its own), and when it goes, focus returns to what opened it
 * in the layer beneath. When the last layer of useFocusTrap closes, the trap
 * lets go of the page. Pointer input is left alone: on the iPhone Duo the
 * rail beside a sheet stays usable.
 */

interface Layer {
  el: HTMLElement;
  /** What had focus when the layer opened. */
  opener: HTMLElement | null;
  /** Found on the page (a layer that opened above), not registered by useFocusTrap. */
  auto: boolean;
  /** A popover or menu: it handles Tab and focus itself while it is on top. */
  ownFocus?: boolean;
  /** Its Tab cycle leaves out the Duo rail's actions (a layer with its own Close). */
  noRail?: boolean;
  /** A full page over another (lib/pageLayers): the bar and the player drawn over it are its own too. */
  page?: boolean;
  /** When its element appeared: the stack keeps layers in the order they opened. */
  seq: number;
}

/**
 * When each layer's element appeared on the page. A trap that turns on later
 * (the kit page becoming modal as the Duo folds) goes beneath the layers that
 * opened after its element (the kit editor above it), not on top of them.
 */
let seqCounter = 0;
const seqOf = new WeakMap<HTMLElement, number>();
const seqFor = (el: HTMLElement): number => {
  let n = seqOf.get(el);
  if (n === undefined) {
    n = ++seqCounter;
    seqOf.set(el, n);
  }
  return n;
};
/** Puts a layer on the stack in opening order (a newer one on top). */
const insert = (layer: Layer) => {
  let i = stack.length;
  while (i > 0 && stack[i - 1].seq > layer.seq) i--;
  stack.splice(i, 0, layer);
};

const stack: Layer[] = [];
/**
 * The layer on top: the newest one still in play. A layer found above that
 * is hidden or leaving (its exit fade lets touches through) is skipped
 * while it is still on the page.
 */
const topLayer = (): Layer | undefined => {
  for (let i = stack.length - 1; i >= 0; i--) {
    const l = stack[i];
    if ((!l.auto && !l.page) || inPlay(l.el)) return l;
  }
  return undefined;
};
/** The layer that traps, if the top one leaves focus to the trap. */
const top = (): HTMLElement | undefined => {
  const l = topLayer();
  return l && !l.ownFocus ? l.el : undefined;
};
const entryOf = (el: HTMLElement) => stack.find((l) => l.el === el);

const TABBABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'audio[controls]',
  'video[controls]',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(',');

/** Dialogs: a new one above the top layer takes the focus over. */
const DIALOG = '[role="dialog"],[role="alertdialog"],[aria-modal="true"]';
/** Popovers and menus, which handle their own focus. */
const POPOVER = '[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]';

const visible = (el: HTMLElement): boolean => {
  if (el.closest('[hidden],[inert]')) return false;
  const check = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
  if (typeof check === 'function') return check.call(el, { visibilityProperty: true });
  // No layout at all (tests): count it as visible.
  if (!document.documentElement.getClientRects().length) return true;
  return el.getClientRects().length > 0;
};

/** A field that raises the on-screen keyboard when focused. */
const TEXT_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const isTextField = (el: Element | null | undefined): boolean => !!el?.matches?.(TEXT_FIELD);

/**
 * Lists a layer owns without containing them: popovers on <body> that a
 * control inside it points at with aria-controls / aria-owns.
 */
const ownedPopups = (root: HTMLElement): HTMLElement[] => {
  const out: HTMLElement[] = [];
  root.querySelectorAll('[aria-controls],[aria-owns]').forEach((c) => {
    const ids = `${c.getAttribute('aria-controls') ?? ''} ${c.getAttribute('aria-owns') ?? ''}`.split(/\s+/);
    for (const id of ids) {
      const el = id ? document.getElementById(id) : null;
      if (el && !root.contains(el) && el.matches(POPOVER)) out.push(el);
    }
  });
  return out;
};
/**
 * Chrome outside every layer that serves the top one: the Duo rail's actions
 * toolbar, where a layer's Close and Back move (marked data-bw-trap-include).
 */
const INCLUDED = '[data-bw-trap-include]';
const includedFor = (root: HTMLElement): HTMLElement[] => {
  const layer = entryOf(root);
  if (layer?.noRail) return [];
  const of = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => !root.contains(el) && !el.contains(root));
  return layer?.page ? [...of(BESIDE).filter(drawnOnTop), ...of(INCLUDED), ...of(OVER_PAGES).filter(drawnOnTop)] : of(INCLUDED);
};
/** By where it is laid out: a page still sliding in fills it too. */
export const fillsWindow = (el: HTMLElement): boolean => el.offsetLeft <= 1 && el.offsetTop <= 1 && el.offsetWidth >= window.innerWidth - 2 && el.offsetHeight >= window.innerHeight - 2;
export const heightOf = (el: HTMLElement): number => Number.parseInt(getComputedStyle(el).zIndex, 10) || 0;
/** By the order they are drawn in: their z-index, then the later one. (Both stand on <body>.) */
export const drawnOver = (o: HTMLElement, el: HTMLElement): boolean => {
  const [a, b] = [heightOf(o), heightOf(el)];
  return a !== b ? a > b : !!(el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING);
};
/** A page open in a full page's other half (tablet, computer): a contract's gigs beside the contracts. */
const BESIDE = '.bw-pane-detail';
/** The stage manager's full screen, and the two halves of the Duo as a laptop: they stand over Live's page. */
const OVER_LIVE = '[data-regia-full],.bw-fold-split--stage';
/** What a page can have over it: the menu (tablet, computer), the player, a message with its Undo. */
const OVER_PAGES = '.bw-nav-bar,.bw-mini-player,.bw-toast';
/** The page shows it, not something over it, at one of its controls. */
export const drawnOnTop = (el: HTMLElement): boolean => {
  if (!shown(el) || typeof (document as { elementFromPoint?: unknown }).elementFromPoint !== 'function') return false;
  return tabbables(el).some((c) => {
    const r = c.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && c.contains(hit);
  });
};

/** `node` is in the layer, in a list the layer owns, or in the rail's actions. */
const inLayer = (root: HTMLElement, node: Node | null): boolean =>
  !!node &&
  (root.contains(node) ||
    ownedPopups(root).some((p) => p.contains(node)) ||
    includedFor(root).some((c) => c.contains(node)));

/** The layer's Tab stops, then the rail's actions (the last stops of the cycle). */
const stopsOf = (root: HTMLElement): HTMLElement[] => [...tabbables(root), ...includedFor(root).flatMap(tabbables)];

export const tabbables = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) => el.tabIndex >= 0 && visible(el));

/**
 * Focus the first of `list` that takes it (some can't, e.g. hidden by CSS),
 * and bring it into view: wrapping can land on a control far below.
 */
const focusFirstOf = (list: HTMLElement[]): boolean =>
  list.some((el) => {
    el.focus({ preventScroll: true });
    if (document.activeElement !== el) return false;
    el.scrollIntoView?.({ block: 'nearest' });
    return true;
  });

const wrapInto = (root: HTMLElement, backwards: boolean) => {
  const items = stopsOf(root);
  if (!focusFirstOf(backwards ? [...items].reverse() : items)) root.focus({ preventScroll: true });
};

/**
 * Layers that appeared, with what had focus then: checked on the next frame,
 * once laid out, or at the next Tab if that comes first.
 */
const pending = new Map<HTMLElement, HTMLElement | null>();
let pendingFrame = 0;
const flushPending = () => {
  if (pending.size) considerPending();
};

/** Direction of the Tab being handled, until the browser has moved focus. */
let tabbing: { backwards: boolean } | null = null;

const onKeyDown = (e: KeyboardEvent) => {
  if (e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  flushPending();
  const root = top();
  if (!root || !root.isConnected) return;
  const active = document.activeElement as HTMLElement | null;
  // Anything outside the top layer is beneath it (layers above it would be on top).
  const inside = inLayer(root, active);
  const items = stopsOf(root);
  if (!inside || !items.length) {
    // Focus behind the layer (or nothing to focus in it): bring it back in.
    e.preventDefault();
    wrapInto(root, e.shiftKey);
    return;
  }
  if (e.shiftKey ? active === items[0] || active === root : active === items[items.length - 1]) {
    e.preventDefault();
    wrapInto(root, e.shiftKey);
    return;
  }
  // The Duo rail's actions come after the layer's own stops in the cycle, but
  // sit elsewhere on the page: cross between them here, not in page order.
  // The same between a page, the one beside it, and the menu.
  const groups = [root, ...includedFor(root)].map((el) => ({ el, stops: tabbables(el) })).filter((g) => g.stops.length);
  const i = groups.findIndex((g) => g.el === active || g.stops.includes(active!));
  const here = groups[i];
  if (here && (e.shiftKey ? active === here.stops[0] || active === here.el : active === here.stops[here.stops.length - 1])) {
    const next = groups[(i + (e.shiftKey ? -1 : 1) + groups.length) % groups.length];
    if (next !== here && focusFirstOf(e.shiftKey ? [...next.stops].reverse() : next.stops)) {
      e.preventDefault();
      return;
    }
  }
  // Otherwise the browser moves focus. Its tab order can differ from ours
  // (Safari skips buttons unless the user turned that on): if focus lands
  // outside the layer, onFocusIn wraps it.
  tabbing = { backwards: e.shiftKey };
  window.setTimeout(() => {
    tabbing = null;
  }, 0);
};

const onFocusIn = (e: FocusEvent) => {
  const root = top();
  const target = e.target as Element | null;
  if (!tabbing || !root || !root.isConnected || !target || inLayer(root, target)) return;
  wrapInto(root, tabbing.backwards);
};

/**
 * Focusable edges of the page while a trap is on: Tab past the last control
 * of the page lands here (and comes back into the layer) instead of leaving
 * for the browser's toolbar. Focus never stays on one: it goes straight back
 * into the layer. (Not aria-hidden, like Radix's guards: a focusable element
 * must not be hidden from screen readers.)
 */
let guards: HTMLElement[] = [];
const makeGuard = (start: boolean) => {
  const g = document.createElement('span');
  g.tabIndex = 0;
  g.setAttribute('data-bw-focus-guard', '');
  g.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none;outline:none';
  g.addEventListener('focus', (e) => {
    const root = top();
    if (!root || !root.isConnected) return;
    const from = e.relatedTarget as HTMLElement | null;
    // From outside the page (the browser's toolbar): Tab enters at the
    // layer's first stop, Shift+Tab at its last.
    if (!from) return wrapInto(root, !start);
    // From the layer's own last stops, on to the Duo rail's actions (they come
    // after them in the cycle, but earlier on the page); back the other way.
    const rail = includedFor(root).flatMap(tabbables);
    if (!start && rail.length && root.contains(from) && focusFirstOf(rail)) return;
    if (start && rail.some((r) => r === from || r.contains(from)) && focusFirstOf([...tabbables(root)].reverse())) return;
    // Otherwise (Safari's Tab skipping buttons): past the end to the first
    // stop, before the start to the last one.
    wrapInto(root, start);
  });
  return g;
};

/** Scrolled out of the layer, or of a box that scrolls inside it (over its top, or below its foot). Nothing laid out: it isn't. */
const scrolledOut = (c: HTMLElement, layer: HTMLElement): boolean => {
  const r = c.getBoundingClientRect();
  if (!r.height) return false;
  for (let box: HTMLElement | null = c.parentElement; box && layer.contains(box); box = box.parentElement) {
    if (box !== layer && !/auto|scroll|hidden|clip/.test(getComputedStyle(box).overflowY)) continue;
    const b = box.getBoundingClientRect();
    if (b.height > 0 && (r.bottom <= Math.max(b.top, 0) || r.top >= Math.min(b.bottom, window.innerHeight))) return true;
  }
  return false;
};

/**
 * Focus into a layer that just opened, or that another one left (unless something in it took it
 * already): its first control that is not a text field, so the on-screen
 * keyboard stays down and Escape still reaches the layer; else the layer. The person didn't ask for
 * it with Tab, so nothing scrolls: a page they are back on stays where they had it.
 */
const focusInto = (el: HTMLElement) => {
  if (!el.isConnected || el.contains(document.activeElement)) return;
  const controls = el.hasAttribute('tabindex') ? [] : tabbables(el).filter((c) => !isTextField(c));
  for (const c of controls) {
    if (scrolledOut(c, el)) break;
    c.focus({ preventScroll: true });
    if (document.activeElement === c) return;
  }
  if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
  el.focus({ preventScroll: true });
};

const restore = (opener: HTMLElement | null) => {
  const typing = isTextField(opener);
  if (opener && opener.isConnected && opener !== document.body && !typing) opener.focus({ preventScroll: true });
};

/** A layer closed: focus back to what opened it, or else into the layer now on top. */
const backToTrap = (opener: HTMLElement | null, closing?: HTMLElement) => {
  // The user tapped into a text field outside the closing layer meanwhile (a
  // field on the other Duo page): focus and the keyboard stay there. A field
  // in the closing layer itself (Enter or Escape typed in it; a sheet stays on
  // the page for its exit) gives the focus back as usual.
  const a = document.activeElement;
  if (isTextEntry(a) && !closing?.contains(a)) return;
  restore(opener);
  const root = top();
  // A sheet over both halves closed: what opened it can be in the page beside, or on the stage manager's screen, over Live.
  const beside = !!root && !!entryOf(root)?.page && !!opener && document.activeElement === opener && !!opener.closest(`${BESIDE},${OVER_LIVE}`);
  if (root && root.isConnected && !beside && !root.contains(document.activeElement)) {
    const typing = isTextField(opener);
    // A text field that opened it keeps the on-screen keyboard down: leave focus be.
    if (!(typing && opener?.isConnected && root.contains(opener))) focusInto(root);
  }
};

/** Still in play: on the page, shown, and not leaving (touches pass through it then). */
function inPlay(el: HTMLElement): boolean {
  return el.isConnected && shown(el) && getComputedStyle(el).pointerEvents !== 'none';
}

/** Shown: not hidden, aria-hidden, inert, display:none or visibility:hidden. */
const shown = (el: HTMLElement): boolean => {
  if (el.closest('[hidden],[inert],[aria-hidden="true"]') || !visible(el)) return false;
  if (typeof (el as { checkVisibility?: unknown }).checkVisibility === 'function') return true;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return true;
};

/** z-index of the outermost ancestor that sets one (its place on the page), if any. */
const zOf = (el: HTMLElement): number | null => {
  let z: number | null = null;
  for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
    const v = Number.parseInt(getComputedStyle(n).zIndex, 10);
    if (Number.isFinite(v)) z = v;
  }
  return z;
};

/**
 * `el` is above the layer on top: at its centre (or its first controls') the
 * page shows `el`, not the scrim or the layer. Without a hit test (off
 * screen, or no layout) the z-index decides when both set one.
 */
const above = (el: HTMLElement, below: HTMLElement): boolean => {
  const hitTest = (document as { elementFromPoint?: unknown }).elementFromPoint;
  const r = el.getBoundingClientRect();
  if (typeof hitTest === 'function' && r.width > 0 && r.height > 0) {
    const points = [r, ...tabbables(el).slice(0, 3).map((c) => c.getBoundingClientRect())].map((q) => [
      q.left + q.width / 2,
      q.top + q.height / 2,
    ]);
    let covered = false;
    for (const [x, y] of points) {
      if (!(x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight)) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit) continue;
      if (el.contains(hit)) return true;
      covered = true;
    }
    if (covered) return false;
  }
  // A layer with no z-index of its own opened later: trust the order.
  const [mine, theirs] = [zOf(el), zOf(below)];
  return mine === null || theirs === null || mine >= theirs;
};


const consider = (el: HTMLElement, opener: HTMLElement | null) => {
  const below = topLayer();
  if (!below || !el.isConnected || entryOf(el)) return;
  // Not modal (the band invite card), or part of a layer already there.
  if (el.matches('[aria-modal="false"]') || el.contains(below.el) || stack.some((l) => l.el.contains(el))) return;
  const dialog = el.matches(DIALOG);
  if (!dialog && stack.some((l) => ownedPopups(l.el).includes(el))) return;
  // Waiting hidden (a popup that yields to the sheet), or under the scrim.
  if (!shown(el) || !above(el, below.el)) return;
  insert({ el, opener, auto: true, ownFocus: !dialog, seq: seqFor(el) });
  if (dialog) focusInto(el);
};

const considerPending = () => {
  if (pendingFrame) window.cancelAnimationFrame(pendingFrame);
  pendingFrame = 0;
  const list = [...pending];
  pending.clear();
  for (const [el, opener] of list) consider(el, opener);
};

/** No layer of useFocusTrap left: the layers found above it go too, and the trap stops. */
const stopIfUnowned = () => {
  if (stack.some((l) => !l.auto)) return;
  stack.length = 0;
  stop();
};

/**
 * While a layer is trapped, dialogs, popovers and menus that appear (portals
 * on <body>) join the stack on top on their own if they are above it, and
 * leave it when they go.
 */
const onMutations = (records: MutationRecord[]) => {
  // Layers added later go after the end guard: keep it last on the page.
  const end = guards[1];
  if (end && document.body.lastElementChild !== end && document.activeElement !== end) document.body.append(end);
  const LAYERS = `${DIALOG},${POPOVER}`;
  for (const r of records) {
    r.addedNodes.forEach((n) => {
      if (!(n instanceof HTMLElement)) return;
      const found = [...(n.matches(LAYERS) ? [n] : []), ...Array.from(n.querySelectorAll<HTMLElement>(LAYERS))];
      for (const el of found) if (!pending.has(el)) pending.set(el, document.activeElement as HTMLElement | null);
    });
  }
  if (pending.size && !pendingFrame) pendingFrame = window.requestAnimationFrame(considerPending);
  // A dialog that went: back to what opened it, if focus went with it.
  for (let i = stack.length - 1; i >= 0; i--) {
    const l = stack[i];
    if (!l.auto || l.el.isConnected) continue;
    stack.splice(i, 1);
    const active = document.activeElement;
    // Only when focus went with it (body, or a node gone with it): `l.el` is
    // passed for symmetry, it can't hold a text field that still has focus.
    if (!active || active === document.body || !active.isConnected) backToTrap(l.opener, l.el);
  }
  stopIfUnowned();
};

let observer: MutationObserver | null = null;
let listening = false;
const start = () => {
  if (listening) return;
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('focusin', onFocusIn, true);
  guards = [makeGuard(true), makeGuard(false)];
  document.body.prepend(guards[0]);
  document.body.append(guards[1]);
  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { childList: true, subtree: true });
  }
  listening = true;
};
const stop = () => {
  if (!listening) return;
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('focusin', onFocusIn, true);
  observer?.disconnect();
  observer = null;
  if (pendingFrame) window.cancelAnimationFrame(pendingFrame);
  pendingFrame = 0;
  pending.clear();
  guards.forEach((g) => g.remove());
  guards = [];
  tabbing = null;
  listening = false;
};

/**
 * A layer of useFocusTrap that closed, whose focus goes back to its opener
 * once React has run this commit's effects: if another layer opens in the
 * same commit (the inbox going from two pages to one as the Duo folds), that
 * layer takes the opener over and focus moves into it, never to the opener
 * behind it on the way.
 */
let handover: { opener: HTMLElement | null } | null = null;
const handBack = (opener: HTMLElement | null, closing: HTMLElement) => {
  const mine = { opener };
  handover = mine;
  queueMicrotask(() => {
    if (handover !== mine) return;
    handover = null;
    backToTrap(opener, closing);
  });
};

/** A layer registered by useFocusTrap (it may already be on the stack, found as it opened). */
const push = (el: HTMLElement, opener: HTMLElement | null, noRail = false): Layer => {
  const handed = handover;
  if (handed) {
    opener = handed.opener;
    handover = null;
  }
  const found = entryOf(el);
  if (found) {
    found.auto = false;
    found.noRail = noRail;
    if (handed) found.opener = handed.opener;
    return found;
  }
  const layer: Layer = { el, opener, auto: false, noRail, seq: seqFor(el) };
  insert(layer);
  start();
  return layer;
};
const remove = (layer: Layer) => {
  const i = stack.indexOf(layer);
  if (i >= 0) stack.splice(i, 1);
  // Layers opened from inside it (found above it) can't go back there once it
  // is gone: they go back to what opened it instead.
  for (const l of stack) if (l.opener && layer.el.contains(l.opener)) l.opener = layer.opener;
  // Layers that opened above it and are still around stay on the stack while
  // another layer of useFocusTrap is open. Looked at once this commit's
  // effects have run: a layer found above it may turn its own trap on now.
  queueMicrotask(stopIfUnowned);
};

/**
 * Traps keyboard focus in `ref` while `active`. The element needs
 * tabIndex={-1} so it can take focus itself when it has no control.
 * `rail: false` leaves the Duo rail's actions out of its Tab cycle (a layer
 * that has its own Close, above a sheet whose Close is in the rail).
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean, opts?: { rail?: boolean; stays?: RefObject<boolean> }): void {
  const noRail = opts?.rail === false;
  // True when the trap turns off with its layer still open (unfolded, it is a page beside the list):
  // the focus stays in it, and the keyboard up.
  const stays = opts?.stays;
  // ...and what opened it still gets the focus back when the trap turns on again (folded) and closes.
  const openedBy = useRef<HTMLElement | null>(null);
  // Note when the layer's element appeared (every commit: a new element is
  // dated by the commit that mounted it, before any trap turns on).
  useLayoutEffect(() => {
    if (ref.current) seqFor(ref.current);
    // Closed as a page beside the list: the next one has its own opener.
    if (!active && !stays?.current) openedBy.current = null;
  });
  useEffect(() => {
    if (!active) return;
    const opener = openedBy.current ?? (document.activeElement as HTMLElement | null);
    openedBy.current = null;
    // Registered at once (above the layer that opened it); focus moves on the
    // next frame, once the layer is on screen.
    let layer: Layer | null = ref.current ? push(ref.current, opener, noRail) : null;
    const id = window.requestAnimationFrame(() => {
      if (!layer && ref.current) layer = push(ref.current, opener, noRail);
      const el = layer?.el;
      // Only on top: a trap that turned on beneath a newer layer leaves its focus be.
      if (el && topLayer() === layer && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(id);
      if (!layer) return;
      // Closing beneath another layer: focus stays where it is, up there.
      const wasTop = topLayer() === layer;
      const active = document.activeElement;
      const heldFocus = !active || active === document.body || !active.isConnected || layer.el.contains(active);
      remove(layer);
      if (stays?.current && layer.el.isConnected && layer.el.contains(active)) {
        openedBy.current = layer.opener;
        return;
      }
      if (wasTop || heldFocus) handBack(layer.opener, layer.el);
    };
  }, [active, ref, noRail, stays]);
}

/**
 * Traps the focus in a full page that covers what it opened over (lib/pageLayers). Unlike
 * useFocusTrap it may be told late, when a sheet is over the page already: it goes under it.
 * Returns what to call when the page is gone (`closed`) or beside another now.
 */
export function trapPage(el: HTMLElement, opener: HTMLElement | null): (closed: boolean) => void {
  const found = entryOf(el);
  // It has a trap of its own.
  if (found && !found.auto) return () => {};
  if (found) stack.splice(stack.indexOf(found), 1);
  const layer: Layer = { el, opener: found?.opener ?? opener, auto: false, page: true, seq: seqFor(el) };
  let i = stack.length;
  // Drawn under it by its z-index: under it too while that one is still coming up (a sheet, as the Duo is folded).
  const under = (other: HTMLElement) => {
    const [mine, theirs] = [zOf(el), zOf(other)];
    return mine !== null && theirs !== null && mine < theirs;
  };
  while (i > 0 && (el.contains(stack[i - 1].el) || under(stack[i - 1].el) || !above(el, stack[i - 1].el))) i--;
  stack.splice(i, 0, layer);
  start();
  // In the page beside it (a song open over its setlist, as the tablet turns): the focus is where it should be.
  // One as large as the window and drawn under `el` is what `el` opened over, still in sight while `el` slides in;
  // one drawn over it was beside it until now (the Duo folded, a window made narrow), its field still typed in.
  const isBeside = Array.from(document.querySelectorAll<HTMLElement>(BESIDE)).some((p) => !p.contains(el) && p.contains(document.activeElement) && (!fillsWindow(p) || drawnOver(p, el)) && drawnOnTop(p));
  if (topLayer() === layer && !el.contains(document.activeElement) && !isBeside) {
    if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
    el.focus({ preventScroll: true });
  }
  return (closed) => {
    const active = document.activeElement;
    const lost = !active || active === document.body || !active.isConnected || el.contains(active);
    remove(layer);
    if (closed && lost) handBack(layer.opener, el);
  };
}
/** Has a trap of its own (useFocusTrap): nothing to add. */
export const trapsItself = (el: HTMLElement): boolean => {
  const l = entryOf(el);
  return !!l && !l.auto && !l.page;
};

/** Input types that type no text (no on-screen keyboard). */
const NO_TEXT = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
/** A field taking typed text now: the on-screen keyboard is up for it. */
export const isTextEntry = (el: Element | null): boolean => {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return !NO_TEXT.has(el.type) && !el.readOnly && !el.disabled;
  return el instanceof HTMLElement && el.isContentEditable === true;
};

/** The focus is in an open picker, menu or popover (a Radix one, a listbox). */
const inPopover = (el: Element | null): boolean => !!el?.closest?.(POPOVER);
/** The user is busy where the focus is: typing, or choosing in an open picker. */
const focusBusy = (): boolean => isTextEntry(document.activeElement) || inPopover(document.activeElement);

/**
 * True while the focus is busy: a text field has it (the keyboard is up), or
 * an open picker or popover does. A layer that opens by itself (the urgent
 * pop-up) waits for it, instead of taking the focus away mid-word or fighting
 * the popover for it; it shows once the field or the popover lets go.
 */
export function useTypingFocus(): boolean {
  const [typing, setTyping] = useState(() => typeof document !== 'undefined' && focusBusy());
  useEffect(() => {
    // A popover can close by leaving the page with the focus in it, with no
    // focus event: while busy, a change on the page looks again.
    let observer: MutationObserver | null = null;
    const check = () => {
      const busy = focusBusy();
      setTyping(busy);
      if (busy && !observer && typeof MutationObserver !== 'undefined') {
        observer = new MutationObserver(() => {
          if (!focusBusy()) check();
        });
        observer.observe(document.body, { childList: true, subtree: true });
      } else if (!busy && observer) {
        observer.disconnect();
        observer = null;
      }
    };
    // On focusout the next field has not taken the focus yet: look once it has.
    let id = 0;
    const later = () => {
      window.clearTimeout(id);
      id = window.setTimeout(check, 0);
    };
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', later);
    check();
    return () => {
      window.clearTimeout(id);
      observer?.disconnect();
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', later);
    };
  }, []);
  return typing;
}
