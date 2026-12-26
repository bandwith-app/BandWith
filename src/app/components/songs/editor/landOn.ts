/** How long a row that is still being read is waited for, and kept in view while what is above it arrives. */
const PATIENCE = 10_000;
/** How often its place is looked at. */
const LOOK = 60;

/**
 * Brings a step of the editor (`data-editor-step`) into view, its first control focused.
 * Some rows are disabled until what is saved has been read ("Lyrics timing", "Song parts on the
 * recording"), and a disabled button takes no focus: they get it as soon as they can be tapped,
 * unless the person has done something else meanwhile. Then it stays where it landed: the recording's picture
 * and its tempo come later, above it, and pushed it off the screen of a tablet. Returns what stops the wait.
 */
export function landOn(body: () => HTMLElement | null, step: string): () => void {
  let watch: MutationObserver | null = null;
  const timers: number[] = [];
  const stop = () => {
    timers.forEach((id) => window.clearTimeout(id));
    watch?.disconnect();
    watch = null;
    for (const e of ['pointerdown', 'wheel', 'keydown'] as const) window.removeEventListener(e, stop, true);
  };
  const find = () => {
    const el = body()?.querySelector<HTMLElement>(`[data-editor-step="${step}"]`) ?? null;
    // `contents` boxes have no place of their own: what is in them does.
    return { el, place: el && getComputedStyle(el).display === 'contents' ? (el.firstElementChild as HTMLElement | null) : el };
  };
  const bring = () => find().place?.scrollIntoView?.({ block: 'start' });
  /** Moved by what is above it, it comes back; moved by a scroll, the person has gone on. */
  const stay = () => {
    const at = () => ({ top: find().place?.getBoundingClientRect().top ?? null, scrolled: body()?.scrollTop ?? null });
    let was = at();
    const look = () => {
      const now = at();
      if (now.top !== null && was.top !== null && Math.abs(now.top - was.top) > 1) {
        if (now.scrolled !== was.scrolled) return stop();
        bring();
        was = at();
      } else was = now;
      timers.push(window.setTimeout(look, LOOK));
    };
    timers.push(window.setTimeout(look, LOOK));
  };
  const land = () => {
    const { el } = find();
    if (!el) return;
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
      land();
    }, 60),
    window.setTimeout(stop, PATIENCE),
  );
  return stop;
}
