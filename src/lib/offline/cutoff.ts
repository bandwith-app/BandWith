/** How long a save waits for the server before it is kept on the phone. */
export const SEND_CUTOFF_MS = 4000;

/** `p`'s answer if it comes before `at` (ms since epoch); otherwise { done: false }. */
export function beforeCutoff<T>(p: Promise<T>, at: number): Promise<{ done: true; value: T } | { done: false }> {
  const wait = Math.max(0, at - Date.now());
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ done: false }), wait);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve({ done: true, value });
      },
      (error) => {
        clearTimeout(timer);
        resolve({ done: true, value: { data: null, error } as unknown as T });
      },
    );
  });
}
