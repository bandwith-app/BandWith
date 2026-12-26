/**
 * Something else's place depends on this element's size. Told on the next frame: changed inside the
 * observer itself, a neighbor watched too answers in the same pass, and the browser reports
 * "ResizeObserver loop completed with undelivered notifications" as an error of the app.
 */
export function watchSize(el: Element, then: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  let frame = 0;
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(then);
  });
  ro.observe(el);
  return () => {
    cancelAnimationFrame(frame);
    ro.disconnect();
  };
}
