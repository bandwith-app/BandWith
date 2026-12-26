/** How long a row that is still being read is waited for. */
const PATIENCE = 10_000;

/**
 * Brings a step of the editor (`data-editor-step`) into view, its first control focused.
 * Some rows are disabled until what is saved has been read ("Lyrics timing", "Song parts on the
 * recording"), and a disabled button takes no focus: they get it as soon as they can be tapped,
 * unless the person has done something else meanwhile. Returns what stops the wait.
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
  const land = () => {
    const el = body()?.querySelector<HTMLElement>(`[data-editor-step="${step}"]`);
    if (!el) return;
    // `contents` boxes have no place of their own: what is in them does.
    const place = getComputedStyle(el).display === 'contents' ? (el.firstElementChild as HTMLElement | null) : el;
    place?.scrollIntoView?.({ block: 'start' });
    const first = el.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLButtonElement>('textarea, input, button');
    if (!first || first.disabled) return;
    stop();
    first.focus({ preventScroll: true });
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
