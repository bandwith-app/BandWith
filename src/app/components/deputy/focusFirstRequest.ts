/** The deputy tour's last button: the first request's answers in view, the first one focused (not the note: no keyboard). */
export function focusFirstRequest() {
  const el = document.querySelector<HTMLElement>('[data-tour="deputy-requests"]');
  if (!el) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  (el.querySelector<HTMLElement>('[data-deputy-answers] button') ?? el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
}
