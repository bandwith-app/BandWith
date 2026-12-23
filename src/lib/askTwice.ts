/** How long before the one automatic second try. */
export const ASK_AGAIN_MS = 1500;

/**
 * Asks, and once more after a moment when the answer is missing: a phone that
 * just came back online, or a store still waking up. The second answer counts,
 * unless it is missing too and the first said something.
 */
export async function askTwice<T>(ask: () => Promise<T>, missing: (v: T) => boolean, better: (first: T, second: T) => T = (_f, s) => s): Promise<T> {
  const first = await ask();
  if (!missing(first)) return first;
  await new Promise((r) => setTimeout(r, ASK_AGAIN_MS));
  return better(first, await ask());
}

/** A question with no answer by then counts as failed. */
export const ANSWER_MS = 10_000;

/** The answer, or `none` when it does not come in time. */
export async function answerWithin<T>(ask: Promise<T>, none: T, ms = ANSWER_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((r) => (timer = setTimeout(() => r(none), ms)));
  try {
    return await Promise.race([ask, late]);
  } finally {
    clearTimeout(timer);
  }
}
