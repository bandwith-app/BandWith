/** How long a row that is still being read is waited for, and kept in view while what is above it arrives. */
const PATIENCE = 10_000;
/** How often its place is looked at. */
const LOOK = 60;

/**
 * Brings a step of the editor (`data-editor-step`) into view, its first control focused.
 * Some rows are disabled until what is saved has been read ("Lyrics timing", "Song parts on the
 * recording"), and a disabled button takes no focus: they get it as soon as they can be tapped,
 * unless the person has done something else meanwhile: a tap, a wheel, a key, or (a screen reader sends
 * none of them) the focus or a scroll elsewhere. Then it stays where it landed: the recording's picture
 * and its tempo come later, above it, and pushed it off the screen of a tablet. Returns what stops the wait.
 */
export function landOn(body: () => HTMLElement | null, step: string): () => void {
  let watch: MutationObserver | null = null;
  const timers: number[] = [];
  const find = () => {
    const el = body()?.querySelector<HTMLElement>(`[data-editor-step="${step}"]`) ?? null;
    // `contents` boxes have no place of their own: what is in them does.
    return { el, place: el && getComputedStyle(el).display === 'contents' ? (el.firstElementChild as HTMLElement | null) : el };
  };
  const elsewhere = (e: FocusEvent) => {
    if (e.target instanceof Node && !find().el?.contains(e.target)) stop();
  };
  const stop = () => {
    timers.forEach((id) => window.clearTimeout(id));
    watch?.disconnect();
    watch = null;
    for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.removeEventListener(e, stop, true);
    window.removeEventListener('focusin', elsewhere, true);
  };
  /** Where the step is, and how far each box around it is scrolled: the body on a phone, a column on the Duo as a laptop. */
  const at = () => {
    const { place } = find();
    const boxes = new Map<Element, number>();
    for (let box = place?.parentElement; box; box = box.parentElement) boxes.set(box, box.scrollTop);
    return { top: place?.getBoundingClientRect().top ?? null, boxes };
  };
  let was: ReturnType<typeof at> | null = null;
  /** What has moved the step since it was brought into view: a scroll (the person has gone on), what is above it, or nothing. */
  const moved = (now: ReturnType<typeof at>): 'scroll' | 'above' | null => {
    if (!was || was.top === null || now.top === null || Math.abs(now.top - was.top) <= 1) return null;
    let scrolled = 0;
    for (const [box, to] of now.boxes) {
      const by = to - (was.boxes.get(box) ?? to);
      // A page that got shorter is scrolled back to its new end by the browser, not by the person.
      if (by < 0 && Math.abs(to - Math.max(0, box.scrollHeight - box.clientHeight)) <= 1) continue;
      scrolled += by;
    }
    // Shorter by a hair and then longer, between two looks: that scroll is not what moved the step.
    if (Math.abs(scrolled) * 2 >= Math.abs(now.top - was.top)) return 'scroll';
    return 'above';
  };
  const bring = () => {
    find().place?.scrollIntoView?.({ block: 'start' });
    was = at();
  };
  /** Moved by what is above it, it comes back; moved by a scroll, the person has gone on. */
  const stay = () => {
    const look = () => {
      const now = at();
      const why = moved(now);
      if (why === 'scroll') return stop();
      if (why) bring();
      else was = now;
      timers.push(window.setTimeout(look, LOOK));
    };
    timers.push(window.setTimeout(look, LOOK));
  };
  const land = () => {
    const { el } = find();
    if (!el) return;
    if (moved(at()) === 'scroll') return stop();
    bring();
    const first = el.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement>('textarea, input, button');
    if (!first || first.disabled) return;
    watch?.disconnect();
    watch = null;
    first.focus({ preventScroll: true });
    stay();
  };
  for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.addEventListener(e, stop, { capture: true, passive: true });
  timers.push(
    window.setTimeout(() => {
      const root = body();
      if (root) {
        watch = new MutationObserver(land);
        watch.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
      }
      // From here, not before: the editor takes the focus itself as it opens.
      window.addEventListener('focusin', elsewhere, true);
      land();
    }, 60),
    window.setTimeout(stop, PATIENCE),
  );
  return stop;
}
