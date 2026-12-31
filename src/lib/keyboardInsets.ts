import { getPosture } from './posture';
import { setStatusBarTone, toneForForeground } from './systemBars';

/** Window event fired as the keyboard shows or hides: detail `{ open: boolean }`. */
export const KEYBOARD_EVENT = 'bwkeyboard';

/** Window event that asks for the field being typed in to be placed again. */
export const REVEAL_FIELD_EVENT = 'bwrevealfield';

/**
 * The field being typed in grew (a message appeared under it): place it
 * again, the way the keyboard placed it, so the whole box stays in sight.
 */
export function requestFieldReveal(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(REVEAL_FIELD_EVENT));
}

/** True while the software keyboard is up (native builds only). */
export function isKeyboardOpen(): boolean {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-keyboard') === 'open';
}

/** The keys on the screen are up, by the last word of the Keyboard plugin (a keyboard of its own only has a low bar). */
let screenKeys = false;

/**
 * True while there are keys on the screen, in the app and in a browser. With a keyboard of its own (an
 * iPad's) iOS shows at most a low bar. Its Return key says exactly what the one on the screen says, so
 * this is the only way to tell them apart.
 */
export function onScreenKeysUp(): boolean {
  if (screenKeys) return true;
  const vv = typeof window === 'undefined' ? null : window.visualViewport;
  return !!vv && window.innerHeight - vv.height * vv.scale > KEYS_TALL;
}

/**
 * Enter pressed on a keyboard of its own: it sends. On the keys of the screen it adds a line. Android
 * leaves `code` empty for the keys on the screen, whatever their height.
 */
export function enterSends(e: { code?: string }): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return true;
  return (e.code === 'Enter' || e.code === 'NumpadEnter') && !onScreenKeysUp();
}

/** A vertical span in viewport px. */
export interface Span {
  top: number;
  bottom: number;
}

/** Room kept between the field being typed in and the fold, the keyboard or an edge. */
const GAP = 8;
/** The highest a field may rest on the Display (clear of the clock block). */
const DISPLAY_TOP = 64;

/**
 * Laptop pose (iPhone Duo half folded) with the keyboard up: how far to
 * scroll so the field being typed in rests where it can be read.
 *
 * The web view ends at the keyboard but the fold stays where it is on the
 * screen, so only a strip of the Deck is left between the fold band and the
 * keys. The field goes there, just above the keyboard, like typing on a
 * laptop; if it does not fit, it rests on the Display just above the fold.
 * Never on the fold band, and never outside `clip`: the part of its scroller
 * that shows, below any header pinned at its top.
 *
 * Returns the scroll delta (positive: the content moves up), 0 when the field
 * already rests in its place, or null when it fits nowhere.
 */
export function laptopRevealDelta(
  field: Span,
  clip: Span,
  bands: { displayH: number; deckTop: number },
  viewH: number,
  /** How far the content can still move down (the scroller's scrollTop). */
  maxDown = Infinity,
): number | null {
  const height = field.bottom - field.top;
  const zone = (top: number, bottom: number): Span | null => {
    const z = { top: Math.max(top, clip.top), bottom: Math.min(bottom, clip.bottom) };
    if (z.bottom - z.top < height) return null;
    if (inside(z)) return z;
    // Content already at its top cannot move down to it.
    return field.bottom - z.bottom < -maxDown - 0.5 ? null : z;
  };
  const inside = (z: Span) => field.top >= z.top - 0.5 && field.bottom <= z.bottom + 0.5;
  const place = zone(bands.deckTop + GAP, viewH - GAP) ?? zone(DISPLAY_TOP, bands.displayH - GAP);
  if (!place) return null;
  return inside(place) ? 0 : field.bottom - place.bottom;
}

const FIELD = 'input, textarea, select';
/** Less than this off the view's height is not a keyboard (an accessory bar, rounding). */
const KEYBOARD_MIN = 80;
/** Higher than any bar of a keyboard of its own (69 on an iPad), lower than any keys on the screen. */
const KEYS_TALL = 140;
/** A strip of the Deck lower than this has no room for a field: one line and the space around it. */
const FIELD_MIN = 80;
/** A page in a frame needs at least this much of the Deck to be typed in. */
const FRAME_MIN = 160;

/**
 * The box the person sees as the field: an input often sits in a styled
 * wrapper (icon, Show password) that has to show whole, not only the input.
 * Wrappers with text of their own (a label) are not part of it.
 */
function fieldBox(el: HTMLElement): HTMLElement {
  // A screen can name the box itself (the field with its message and button).
  const named = el.closest<HTMLElement>('[data-bw-field-box]');
  if (named) return named;
  let box = el;
  for (let i = 0, p = el.parentElement; i < 3 && p; i++, p = p.parentElement) {
    if (p.querySelectorAll(FIELD).length !== 1 || (p.textContent ?? '').trim() !== '') break;
    if (p.getBoundingClientRect().height > el.getBoundingClientRect().height + 48) break;
    box = p;
  }
  return box;
}

/** The box the field scrolls in: its nearest scrolling ancestor, or the page. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let s = el.parentElement; s && s !== document.body && s !== document.documentElement; s = s.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(s).overflowY)) return s;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

const isPage = (s: HTMLElement) => s === document.scrollingElement || s === document.documentElement;

/** A scroller's children as laid out: a `display: contents` wrapper (the song editor) gives its own. */
function laidOutChildren(parent: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const child of Array.from(parent.children) as HTMLElement[]) {
    if (getComputedStyle(child).display === 'contents') out.push(...laidOutChildren(child));
    else out.push(child);
  }
  return out;
}

/**
 * The part of a scroller that shows: below a header pinned at its top, above
 * a bar pinned at its foot (a sticky Save), and the pinned headers that cut it.
 */
function clipOf(scroller: HTMLElement, field: HTMLElement): Span & { heads: HTMLElement[] } {
  const r = isPage(scroller) ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
  let top = Math.max(0, r.top);
  let bottom = Math.min(window.innerHeight, r.bottom);
  const heads: HTMLElement[] = [];
  const pinned = laidOutChildren(scroller).filter((child) => !child.contains(field) && getComputedStyle(child).position === 'sticky');
  for (const child of pinned) {
    const c = child.getBoundingClientRect();
    // Only what comes before the field in the page: the button's bar at the foot, taller than the strip left
    // over the keyboard, starts above it too, and the to-do just typed went 73 px down when the keys closed.
    if (c.height > 0 && c.top <= top + 1 && child.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING) {
      top = Math.max(top, c.bottom);
      heads.push(child);
    }
  }
  for (const child of pinned) {
    if (heads.includes(child)) continue;
    const c = child.getBoundingClientRect();
    // A bar resting on the visible foot (Save above the keyboard) covers what scrolls under it.
    if (c.height > 0 && c.top > top && c.bottom >= bottom - 1) bottom = Math.min(bottom, c.top);
  }
  return { top, bottom, heads };
}

/**
 * Scrolls `el` clear of a bar pinned at the foot (`foot`: the chord picker over
 * Save) and of the pinned headers, by as little as it takes; nothing when it
 * already shows whole. For a tap that opens the bar over what was tapped.
 * `now`: without the glide, for a field that takes the focus at the same time
 * (on some screens Chromium then drops the smooth scroll, and nothing moves).
 */
export function showAboveFoot(el: HTMLElement, foot: HTMLElement, now = false): void {
  const scroller = scrollerOf(el);
  const clip = clipOf(scroller, el);
  const bottom = Math.min(clip.bottom, foot.getBoundingClientRect().top);
  const r = el.getBoundingClientRect();
  const gap = Math.max(0, Math.min(12, (bottom - clip.top - (r.bottom - r.top)) / 2));
  const delta = r.bottom + gap > bottom ? r.bottom + gap - bottom : r.top - gap < clip.top ? r.top - gap - clip.top : 0;
  if (Math.abs(delta) < 1) return;
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // To a place, not by a distance: a second scrollBy during the first one's smooth scroll adds to it and goes too far.
  scroller.scrollTo?.({ top: scroller.scrollTop + delta, behavior: calm || now ? 'auto' : 'smooth' });
}

/**
 * Android: how long the WebView gets to start scrolling a hidden field into
 * view itself after keyboardDidShow (it starts 20-100 ms after it on a Pixel
 * 7), how long a scroll of it may pause between frames on a busy device, and
 * the frame or so after its scrollend.
 */
const WEBVIEW_SCROLL_WAIT = 250;
const WEBVIEW_SCROLL_QUIET = 400;
const WEBVIEW_SCROLL_SETTLE = 50;

let fixedProbe: HTMLElement | null = null;

/**
 * True while fixed layers are still laid out for the web view's previous
 * size. Right after the web view shrinks to the keyboard (native resize),
 * WKWebView reports the new height (innerHeight 609 on an iPhone 17 Pro Max)
 * a few frames before its fixed-position layout follows: a layer pinned to
 * the bottom still ends at the old bottom (956), so a field in a sheet reads
 * as under the keyboard although it lands well in sight. Scrolling on those
 * numbers put the gig title under its sheet's header.
 */
export function fixedLayoutStale(): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  if (!fixedProbe || !fixedProbe.isConnected) {
    fixedProbe = document.createElement('div');
    fixedProbe.setAttribute('aria-hidden', 'true');
    fixedProbe.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:0;visibility:hidden;pointer-events:none';
    document.body.appendChild(fixedProbe);
  }
  const r = fixedProbe.getBoundingClientRect();
  // No layout at all (a test DOM): nothing to wait for.
  if (!r.width) return false;
  return Math.abs(r.bottom - document.documentElement.clientHeight) > 1;
}

/**
 * Marks <html data-keyboard="open"> while the software keyboard is up, and
 * keeps the field being typed in where it can be read.
 *
 * Keyboard resize is 'native' (capacitor.config.ts), so the web view already
 * ends at the top of the keyboard. The home-indicator / navigation-bar inset
 * in --safe-bottom then only adds dead space above the keyboard. On Android
 * the inset Capacitor injects stays put, and theme.css zeroes it while this
 * attribute is set. On iOS env(safe-area-inset-bottom) drops to 0 once the
 * web view ends above the home indicator, but not always in step with 100vh:
 * there theme.css zeroes it from `data-keyboard-covers` (below), set at the
 * first sign that the keyboard covers the view.
 *
 * It follows the window events the Keyboard plugin fires on iOS and Android
 * (`keyboardWillShow`, `keyboardDidShow`, `keyboardWillHide`,
 * `keyboardDidHide`); in a browser nothing fires them and it stays idle.
 */
export function installKeyboardInsets(): void {
  if (typeof document === 'undefined') return;
  const w = window as Window & { __bwKeyboardInsets?: boolean };
  if (w.__bwKeyboardInsets) return;
  w.__bwKeyboardInsets = true;
  const root = document.documentElement;
  const tell = (open: boolean) => window.dispatchEvent(new CustomEvent(KEYBOARD_EVENT, { detail: { open } }));
  // A keyboard is up only for a field being typed in. iOS can report one
  // while rotating (the Duo between postures) with nothing focused: a flag
  // left on then would hide the Duo rail in the laptop pose for good.
  const typing = () => {
    const el = document.activeElement as HTMLElement | null;
    return !!el && (el.matches(FIELD) || el.isContentEditable);
  };
  // iOS: from the moment the keyboard covers the bottom of the view there is
  // no home indicator under the content, so its inset (--safe-bottom) is 0:
  // <html data-keyboard-covers> (theme.css). WKWebView moves 100vh, the web
  // view's height and env(safe-area-inset-bottom) to the keyboard in separate
  // steps, in no fixed order. When 100vh went first, layers pinned to it
  // (index.css) rose with the keyboard while env() still held the 34 px
  // inset, then dropped 34 px when it caught up: the chat's message box went
  // 862 → 515 → 549 (emulator check, 1 run in 15). The attribute follows the
  // first of those steps, through a ResizeObserver on a 100vh box (its
  // callback runs before that frame is painted) and the resize event, and
  // stays until the keyboard goes down; env() then reads 0 anyway.
  let freeW = window.innerWidth;
  let freeH = window.innerHeight;
  let vhBox: HTMLElement | null = null;
  const covers = () => {
    if (!vhBox || !vhBox.isConnected) {
      if (!document.body) return false;
      vhBox = document.createElement('div');
      vhBox.setAttribute('aria-hidden', 'true');
      vhBox.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
      document.body.appendChild(vhBox);
      try {
        new ResizeObserver(() => markCovered()).observe(vhBox);
      } catch {
        /* no ResizeObserver: the resize event and keyboardWillShow still mark it */
      }
    }
    const vh = vhBox.getBoundingClientRect().height;
    const h = window.innerHeight;
    return (vh > 0 && vh < h - KEYBOARD_MIN) || (window.innerWidth === freeW && h < freeH - KEYBOARD_MIN);
  };
  // The same mark is what every bar at the foot goes by, and the room kept for
  // it (tablet.css, index.css, song-editing.css): taken away at the first event
  // of the keys, the page grew and a field near its end dropped before it rose
  // (iPad, "Ask the band": 845 > 935 > 615).
  const markCovered = (sure = false) => {
    if (root.getAttribute('data-keyboard') !== 'open' || root.hasAttribute('data-keyboard-covers')) return;
    // Android's view has already shrunk by keyboardWillShow.
    if (sure || root.getAttribute('data-platform') === 'android' || covers()) holdStill(() => root.setAttribute('data-keyboard-covers', ''));
  };
  // With the bar and its room gone a page is taller at once, and on a busy iPad
  // the view shrinks some frames later: a page scrolled to its end was pulled
  // down in between (845 > 955 > 615). What it would lose stays under it as
  // room until the keys go down, and the field only rises.
  const holdStill = (change: () => void) => {
    const el = document.activeElement as HTMLElement | null;
    // Laptop pose lays its halves out again and places the field itself.
    const scroller = el && typing() && !laptopBands() ? scrollerOf(el) : null;
    const was = scroller?.scrollTop ?? 0;
    change();
    if (!scroller) return;
    const lost = Math.ceil(was - scroller.scrollTop);
    if (lost < 1) return;
    const box = isPage(scroller) ? document.body : scroller;
    // Reduce Motion gives everything a transition of 0.01 ms (index.css): the room would come a frame late.
    const { transition } = box.style;
    box.style.transition = 'none';
    pad(box, lost);
    scroller.scrollTop = was;
    box.style.transition = transition;
  };
  const open = () => {
    if (!typing()) return;
    root.setAttribute('data-keyboard', 'open');
    markCovered();
    tell(true);
    // Android has already shrunk the WebView by keyboardWillShow: a hidden
    // field moves now, with the keyboard, well before the WebView's own scroll.
    if (root.getAttribute('data-platform') === 'android') requestAnimationFrame(() => reveal(true));
  };
  // A scroll the WebView is animating (Android): last scroll event, until scrollend.
  let lastScroll = -Infinity;
  document.addEventListener('scroll', () => { lastScroll = performance.now(); }, { capture: true, passive: true });
  document.addEventListener('scrollend', () => { lastScroll = -Infinity; }, { capture: true, passive: true });
  const scrollInFlight = () => performance.now() - lastScroll < WEBVIEW_SCROLL_QUIET;
  // Room added under a scroller so its last field can rise above the keyboard.
  const padded = new Map<HTMLElement, string>();
  const pad = (box: HTMLElement, extra: number) => {
    if (!padded.has(box)) padded.set(box, box.style.paddingBottom);
    const base = parseFloat(getComputedStyle(box).paddingBottom) || 0;
    box.style.paddingBottom = `${base + extra}px`;
  };
  const unpad = () => {
    padded.forEach((value, scroller) => { scroller.style.paddingBottom = value; });
    padded.clear();
  };
  // Pinned headers let go of their scroller's top while the keyboard is up.
  // When it closes they pin again and the scroller goes back to where it was,
  // so the field is not left under its header.
  const unpinned = new Map<HTMLElement, string>();
  const scrolledFrom = new Map<HTMLElement, number>();
  const unpin = (head: HTMLElement, scroller: HTMLElement) => {
    if (!unpinned.has(head)) unpinned.set(head, head.style.position);
    if (!scrolledFrom.has(scroller)) scrolledFrom.set(scroller, scroller.scrollTop);
    head.style.position = 'relative';
  };
  const repin = () => {
    unpinned.forEach((value, head) => { head.style.position = value; });
    unpinned.clear();
    scrolledFrom.forEach((top, scroller) => { scroller.scrollTop = top; });
    scrolledFrom.clear();
  };
  // The song editor's head lets go by itself while typing (index.css) and takes
  // the Display again when the keyboard closes: the field comes down clear of
  // it. Only the field typed in last, and only if it showed until then: a page
  // scrolled away from it stays where it is.
  let typedIn: HTMLElement | null = null;
  const shownField = (): HTMLElement | null => {
    const el = typedIn;
    typedIn = null;
    if (!el?.isConnected || getPosture().posture !== 'tabletop') return null;
    const r = fieldBox(el).getBoundingClientRect();
    const clip = clipOf(scrollerOf(el), el);
    return r.bottom > clip.top && r.top < clip.bottom ? el : null;
  };
  const clearOfHead = (el: HTMLElement) => {
    const scroller = scrollerOf(el);
    const clip = clipOf(scroller, el);
    if (!clip.heads.length) return;
    const r = fieldBox(el).getBoundingClientRect();
    // The foot of the page as it will be: the view has its height back only after this.
    const bars = laidOutChildren(scroller).filter((c) => !clip.heads.includes(c) && !c.contains(el) && getComputedStyle(c).position === 'sticky');
    const foot = freeH - bars.reduce((h, c) => h + c.getBoundingClientRect().height, 0);
    // A box taller than the room left keeps its end in sight, where the person types.
    const down = Math.min(clip.top + GAP - r.top, Math.max(clip.top + GAP, foot - GAP) - r.bottom);
    if (down > 0) scroller.scrollTop -= down;
  };
  // Two halves (FoldSplit, and the gig page, which lays out its own), and no
  // room left on the one being typed in: it takes all the height above the
  // keyboard and the other steps aside (index.css, [data-typing]) until the
  // keyboard goes down. Only an attribute changes, so the field keeps its focus
  // and its text. The clock is then read on that half (the gig's lime cover is gone).
  let takenSplit: HTMLElement | null = null;
  let giveToneBack: (() => void) | null = null;
  const takeHalf = (el: HTMLElement, bands: { deckTop: number }, needs = FIELD_MIN): boolean => {
    if (window.innerHeight >= bands.deckTop + needs) return false;
    const split = el.closest<HTMLElement>('.bw-fold-split, .bw-event-detail');
    const onDeck = el.closest<HTMLElement>('.bw-fold-deck, .bw-ed-sheet');
    const typedIn = onDeck ?? el.closest<HTMLElement>('.bw-fold-display, .bw-ed-hero');
    const half = onDeck ? 'deck' : 'display';
    if (!split || !typedIn || split.getAttribute('data-typing') === half) return false;
    giveHalfBack();
    split.setAttribute('data-typing', half);
    takenSplit = split;
    giveToneBack = setStatusBarTone(toneForForeground(getComputedStyle(typedIn).color));
    return true;
  };
  const giveHalfBack = () => {
    takenSplit?.removeAttribute('data-typing');
    takenSplit = null;
    giveToneBack?.();
    giveToneBack = null;
  };
  /** The two halves of Laptop pose, null in any other. */
  const laptopBands = () => {
    const p = getPosture();
    return p.posture === 'tabletop' && p.fold?.orientation === 'horizontal' ? p.bands : null;
  };
  // The half is itself again, lower on the screen: once the web view has its
  // height back, the field that was typed in comes back into sight.
  const backOnItsHalf = (el: HTMLElement) =>
    setTimeout(() => {
      if (!el.isConnected || root.getAttribute('data-keyboard') === 'open') return;
      const r = fieldBox(el).getBoundingClientRect();
      const clip = clipOf(scrollerOf(el), el);
      if (r.top < clip.top || r.bottom > clip.bottom) el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    }, 320);
  // Typing in a page inside a frame (the guide's search): its field can't be
  // read from here and never opens the flag, so the half that holds the frame
  // gets the room. Asked again when the web view shrinks, after keyboardDidShow.
  let keyboardShown = false;
  let keysTall = false;
  const giveFrameRoom = () => {
    const el = document.activeElement;
    const bands = laptopBands();
    if (keyboardShown && el instanceof HTMLIFrameElement && bands) takeHalf(el, bands, FRAME_MIN);
  };
  const close = () => {
    screenKeys = false;
    keyboardShown = false;
    keysTall = false;
    webViewWait?.stop();
    const shown = shownField();
    const half = takenSplit;
    root.removeAttribute('data-keyboard');
    root.removeAttribute('data-keyboard-covers');
    unpad();
    repin();
    giveHalfBack();
    if (shown && half?.contains(shown)) backOnItsHalf(shown);
    else if (shown) clearOfHead(shown);
    tell(false);
  };
  // Laptop pose: the field rests on the strip of the Deck above the keyboard
  // (or on the Display), never on the fold band (laptopRevealDelta). A field
  // near the end of its scroller first gets room below it to rise into.
  // When the keyboard covers the whole Deck (the iPhone Duo's: the web view
  // ends at the fold) a hub's header, pinned over the Display, covers all of
  // the web view and leaves the field no place: that header lets go of the
  // top while the keyboard is up and scrolls away, and the field rests on
  // the Display just above the fold. A page in two halves gives that room to
  // the half being typed in (takeHalf).
  const revealInLaptopPose = (el: HTMLElement, bands: { displayH: number; deckTop: number }) => {
    const scroller = scrollerOf(el);
    const where = () => {
      const r = fieldBox(el).getBoundingClientRect();
      const clip = clipOf(scroller, el);
      return { clip, delta: laptopRevealDelta({ top: r.top, bottom: r.bottom }, clip, bands, window.innerHeight, scroller.scrollTop) };
    };
    let { clip, delta } = where();
    if (delta === null && takeHalf(el, bands)) ({ clip, delta } = where());
    if (delta === null && clip.heads.length) {
      clip.heads.forEach((head) => unpin(head, scroller));
      ({ delta } = where());
    }
    // Taller than all the room there is (a long text): as much of it as fits.
    if (delta === null && takenSplit?.contains(el)) el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (!delta) return;
    const short = Math.ceil(scroller.scrollTop + delta - (scroller.scrollHeight - scroller.clientHeight));
    // The page itself gets its room on <body>.
    if (delta > 0 && short > 0) pad(isPage(scroller) ? document.body : scroller, short);
    scroller.scrollTop += delta;
  };
  // The field being typed in stays in sight: on a short screen (a phone in
  // landscape: ~216 px left) it could sit under the keyboard or a pinned
  // footer, and the web view does not scroll it up by itself.
  // Frames waited for fixed layers to catch up with the web view's size.
  let staleFrames = 0;
  const reveal = (early = false) => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !(el.matches(FIELD) || el.isContentEditable)) return;
    typedIn = el;
    // Measure only once fixed layers sit where they will be painted
    // (fixedLayoutStale); the next frame usually has them.
    if (fixedLayoutStale()) {
      if (staleFrames++ < 30) requestAnimationFrame(() => reveal(early));
      return;
    }
    staleFrames = 0;
    const bands = laptopBands();
    if (bands) {
      revealInLaptopPose(el, bands);
      return;
    }
    const r = el.getBoundingClientRect();
    if (root.getAttribute('data-platform') === 'android' && (r.top < 0 || r.bottom > window.innerHeight) && (!early || scrollInFlight())) {
      awaitWebViewScroll(el);
      return;
    }
    bringIntoSight(el, r);
  };
  const bringIntoSight = (el: HTMLElement, r: DOMRect) => {
    // Already well inside the visible area (clear of a pinned footer): leave it.
    const limit = window.innerHeight - 96;
    if (r.top >= 64 && r.bottom <= limit) return;
    el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    // A field near the end of its scroller (a form's last fields) cannot
    // scroll any higher: give that scroller room below, then scroll again.
    requestAnimationFrame(() => {
      const after = el.getBoundingClientRect();
      if (after.bottom <= limit || document.activeElement !== el) return;
      let scroller = el.parentElement;
      while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) {
        scroller = scroller.parentElement;
      }
      if (!scroller) return;
      const extra = Math.ceil(after.bottom - limit) + 16;
      pad(scroller, extra);
      scroller.scrollTop += extra;
    });
  };
  // Android: the WebView usually scrolls a focused field it cannot show into
  // view by itself just after keyboardDidShow (centred, animated, on the
  // compositor: a scroll of ours while it runs is added to its own, and the
  // poll's Location field went past the top). Not always, though: then the
  // field stayed under the keyboard. A hidden field is moved at
  // keyboardWillShow (above), long before that scroll, which then finds it in
  // sight and does nothing. Later on (or while a scroll is running) wait until
  // the WebView has scrolled and come to rest (scrollend, or no scroll for a
  // while), or clearly is not going to, then move the field if still hidden.
  let webViewWait: { el: HTMLElement; stop: () => void } | null = null;
  const awaitWebViewScroll = (el: HTMLElement) => {
    if (webViewWait?.el === el) return;
    webViewWait?.stop();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(done, ms);
    };
    const onScroll = () => later(WEBVIEW_SCROLL_QUIET);
    const onScrollEnd = () => later(WEBVIEW_SCROLL_SETTLE);
    const stop = () => {
      clearTimeout(timer);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('scrollend', onScrollEnd, true);
      if (webViewWait === wait) webViewWait = null;
    };
    const done = () => {
      stop();
      if (document.activeElement !== el || root.getAttribute('data-keyboard') !== 'open') return;
      bringIntoSight(el, el.getBoundingClientRect());
    };
    const wait = { el, stop };
    webViewWait = wait;
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('scrollend', onScrollEnd, true);
    later(WEBVIEW_SCROLL_WAIT);
  };
  // The web view shrinks to the keyboard's top only after keyboardDidShow
  // on some devices, so reveal again once its size has settled.
  let settle: ReturnType<typeof setTimeout> | undefined;
  const revealSoon = () => {
    // Laptop pose: the page's halves become one in this same frame, and with Reduce Motion (index.css: 0.01 ms for
    // everything) that is drawn a frame later. Measured before it, the field stopped at 582 and went on to 380.
    requestAnimationFrame(() => (laptopBands() ? requestAnimationFrame(() => reveal()) : reveal()));
    clearTimeout(settle);
    settle = setTimeout(() => {
      // No step was seen (the screen turned with the keys up, and the size "without them" is already the small one),
      // and the keys are up: tall ones, not the bar of a keyboard of its own.
      if (keysTall) markCovered(true);
      reveal();
    }, 320);
  };
  const heightOf = (e: Event) => (e as Event & { keyboardHeight?: number }).keyboardHeight ?? 0;
  window.addEventListener('keyboardWillShow', (e) => {
    screenKeys = heightOf(e) > KEYS_TALL;
    open();
  });
  window.addEventListener('keyboardDidShow', (e) => {
    keyboardShown = true;
    keysTall = heightOf(e) > KEYS_TALL;
    screenKeys = keysTall;
    giveFrameRoom();
    revealSoon();
  });
  window.addEventListener(REVEAL_FIELD_EVENT, () => {
    if (isKeyboardOpen()) revealSoon();
  });
  window.addEventListener('keyboardWillHide', close);
  window.addEventListener('keyboardDidHide', () => {
    if (root.getAttribute('data-keyboard') === 'open') close();
  });
  // The flag never outlives the field: after a rotation or a blur with no
  // hide event, drop it once nothing is being typed in.
  const dropIfIdle = () => {
    if (root.getAttribute('data-keyboard') === 'open' && !typing()) close();
  };
  window.addEventListener('resize', () => {
    if (root.getAttribute('data-keyboard') !== 'open') {
      // The view's size with the keyboard down (rotation, Split View…).
      freeW = window.innerWidth;
      freeH = window.innerHeight;
      giveFrameRoom();
      return;
    }
    markCovered();
    if (!typing()) return close();
    revealSoon();
  });
  document.addEventListener('focusout', () => setTimeout(dropIfIdle, 400));
  // Moving to another field while the keyboard stays up.
  document.addEventListener('focusin', () => {
    if (root.getAttribute('data-keyboard') === 'open') setTimeout(revealSoon, 50);
  });
}
