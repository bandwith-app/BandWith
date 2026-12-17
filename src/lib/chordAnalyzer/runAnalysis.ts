import { RATE, LIMIT_SECONDS, type Candidate, type TriadInput } from './triads';

/** One Vite module worker per attempt. The caller owns the original AudioBuffer.
 * Send a copy of only the chosen excerpt. Times are relative to that excerpt.
 */
export async function runAnalysis(
  input: TriadInput,
  signal: AbortSignal,
): Promise<Candidate[]> {
  const cancelled = () => new DOMException('Cancelled', 'AbortError');
  if (signal.aborted) throw cancelled();
  if (input.sampleRate !== RATE || !(input.samples instanceof Float32Array) ||
      !input.samples.length || input.samples.length > RATE * LIMIT_SECONDS ||
      !Array.isArray(input.edgesMs) || input.edgesMs.length > 241) {
    throw new RangeError('invalid_input');
  }
  const samples = input.samples.slice();
  const jobId = 'local-preview'; // one private channel per worker
  const worker = new Worker(new URL('./triads.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Candidate[]>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.terminate();
    };
    const fail = (error: Error) => { stop(); reject(error); };
    const abort = () => fail(cancelled());
    const timer = setTimeout(() => fail(new Error('analysis_timeout')), 30000);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => fail(new Error('worker_error'));
    worker.onmessageerror = () => fail(new Error('bad_message'));
    worker.onmessage = ({ data }) => {
      if (data?.jobId !== jobId || !Array.isArray(data.result) ||
          data.result.length !== input.edgesMs.length - 1) {
        fail(new Error(data?.error ?? 'invalid_response'));
        return;
      }
      stop();
      resolve(data.result);
    };
    try {
      worker.postMessage({ jobId, samples, sampleRate: RATE, edgesMs: input.edgesMs }, [samples.buffer]);
    } catch {
      fail(new Error('worker_unavailable'));
    }
  });
}
