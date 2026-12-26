/** Finds a recording's tempo off the screen's thread (listen.ts starts it). */
import { finding, type Known } from './find';

const ctx = self as unknown as { postMessage: (message: unknown) => void; onmessage: ((e: MessageEvent<{ samples: Float32Array; rate: number; known: Known }>) => void) | null };

ctx.onmessage = ({ data }) => {
  const steps = finding(data.samples, data.rate, data.known);
  let step = steps.next();
  let said = 0;
  while (!step.done) {
    if (step.value > said + 0.05) ctx.postMessage({ part: (said = step.value) });
    step = steps.next();
  }
  ctx.postMessage({ found: step.value });
};
