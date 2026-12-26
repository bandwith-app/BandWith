/**
 * "Ask the client about the change", tapped away from the quote (its contract, its PDF): the quote opens, then the
 * question is ready in its conversation, for the admin to read and send. Nothing is sent from here.
 */
const ASK = 'bw:ask-about-change';
/** A quote that didn't open meanwhile never opens later with a question in it. */
const WAITS_MS = 30_000;
let waiting: { quoteId: string; since: number } | null = null;

export const askWhenOpen = (quoteId: string): void => {
  waiting = { quoteId, since: performance.now() };
  window.dispatchEvent(new Event(ASK));
};

/** True once, for the quote that was asked about. */
export const takeAsk = (quoteId: string): boolean => {
  if (!waiting || waiting.quoteId !== quoteId) return false;
  const inTime = performance.now() - waiting.since < WAITS_MS;
  waiting = null;
  return inTime;
};

export const onAsk = (run: () => void): (() => void) => {
  window.addEventListener(ASK, run);
  return () => window.removeEventListener(ASK, run);
};
