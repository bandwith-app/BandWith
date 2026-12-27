import { focusByApp, watchTouches } from '@/lib/someoneHere';

/** How long a row that is still being read is waited for, and kept in view while what is above it arrives. */
const PATIENCE = 10_000;
/** How often its place is looked at. */
const LOOK = 60;

/**
 * Brings a step of the editor (`data-editor-step`) into view, its first control focused.
 * Some rows are disabled until what is saved has been read ("Lyrics timing", "Song parts on the
 * recording"), and a disabled button takes no focus: they get it as soon as they can be tapped. The
 * recording's picture and its tempo come later, above the row, and pushed it off the screen of a
 * tablet: it is brought back.
 *
 * Only the person ends it: a tap, a wheel, a key, or (a screen reader sends none of them) the focus or a
 * scroll elsewhere. What moves by itself doesn't: a sheet that hands the focus over as it closes, the editor's
 * own first focus, the scroll a browser moves along with a page that grows. Returns what stops the wait.
 */
export function landOn(body: () => HTMLElement | null, step: string): () => void {
  watchTouches(); // tells the app's own focus from a person's
  let watch: MutationObserver | null = null;
  let timers: number[] = [];
  const find = () => {
    const el = body()?.querySelector<HTMLElement>(`[data-editor-step="${step}"]`) ?? null;
    // `contents` boxes have no place of their own: what is in them does.
    return { el, place: el && getComputedStyle(el).display === 'contents' ? (el.firstElementChild as HTMLElement | null) : el };
  };
  const elsewhere = (e: FocusEvent) => {
    if (!(e.target instanceof Node) || find().el?.contains(e.target)) return;
    if (focusByApp()) taken = true;
    else stop();
  };
  const click = (e: MouseEvent) => {
    if (e.isTrusted) stop();
  };
  const HANDS = ['pointerdown', 'wheel', 'keydown'] as const;
  const stop = () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers = [];
    watch?.disconnect();
    watch = null;
    for (const e of HANDS) window.removeEventListener(e, stop, true);
    window.removeEventListener('click', click, true);
    window.removeEventListener('focusin', elsewhere, true);
  };

  /** Where the step is, and the boxes around it: the body scrolls on a phone, a column on the Duo as a laptop. */
  const at = () => {
    const { place } = find();
    if (!place) return null;
    const boxes = new Map<Element, { by: number; size: string }>();
    let scrolled = 0;
    for (let box = place.parentElement; box; box = box.parentElement) {
      boxes.set(box, { by: box.scrollTop, size: `${box.scrollHeight}/${box.clientHeight}` });
      scrolled += box.scrollTop;
    }
    const top = place.getBoundingClientRect().top;
    // `on`: its place on the page itself, wherever that is scrolled.
    return { top, on: top + scrolled, boxes };
  };
  let was: ReturnType<typeof at> = null;
  /**
   * What has moved the step since the last look. A page that is still arriving changes size and moves the step
   * on it, and browsers then move the scroll too, by as much as they like: that is the page. On a page that
   * is the same as before, a scroll is a person's.
   */
  const moved = (now: ReturnType<typeof at>): 'person' | 'page' | null => {
    if (!was || !now || Math.abs(now.top - was.top) <= 1) return null;
    if (Math.abs(now.on - was.on) > 1) return 'page';
    for (const [box, { size }] of now.boxes) if (was.boxes.get(box)?.size !== size) return 'page';
    return 'person';
  };
  const bring = () => {
    find().place?.scrollIntoView?.({ block: 'start' });
    was = at();
  };
  /** The control that got the focus. */
  let landed: HTMLElement | null = null;
  /** It lost it to the app, or was off or gone for a moment. Else a person let it go: the keyboard put away. */
  let taken = false;
  /** Its first control has the focus; nothing else that the app opened over the editor loses it. */
  const focus = () => {
    const { el } = find();
    const first = el?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement>('textarea, input, button');
    const now = document.activeElement;
    if (landed && (!landed.isConnected || landed.matches(':disabled'))) taken = true;
    if (!el || !first || first.disabled || el.contains(now)) return;
    const editor = el.closest('[data-testid="song-editor"]') ?? body();
    if (landed && (!taken || (now && !now.contains(el) && !editor?.contains(now)))) return;
    landed = first;
    taken = false;
    first.focus({ preventScroll: true });
  };
  const look = () => {
    const now = at();
    const why = moved(now);
    if (why === 'person') return stop();
    if (now && (why || !was)) bring();
    else was = now ?? was;
    focus();
  };
  const again = () => {
    look();
    // Not stopped by that look.
    if (timers.length) timers.push(window.setTimeout(again, LOOK));
  };
  for (const e of HANDS) window.addEventListener(e, stop, { capture: true, passive: true });
  window.addEventListener('click', click, { capture: true, passive: true });
  timers.push(
    window.setTimeout(() => {
      const root = body();
      if (root) {
        watch = new MutationObserver(look);
        watch.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
      }
      // From here, not before: the editor takes the focus itself as it opens.
      window.addEventListener('focusin', elsewhere, true);
      again();
    }, LOOK),
    window.setTimeout(stop, PATIENCE),
  );
  return stop;
}
