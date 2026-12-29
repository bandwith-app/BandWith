/**
 * The other key of a track, same length, no offset. It takes the place of the
 * track page's own `pitched()`: same arguments, same answer.
 *
 * It never gives back the original key in place of the one asked: when the new
 * key can't be made it throws KeyChangeError, and the caller says so.
 */
import { release } from './release';
import type { FromWorker, ToWorker } from './serve';

/** `unsupported`: this device can't change the key at all. `failed`: it went wrong this time. */
export class KeyChangeError extends Error {
  constructor(public readonly reason: 'unsupported' | 'failed', detail: string) {
    super(detail);
    this.name = 'KeyChangeError';
  }
}

/** The part of a Worker used here. */
export interface KeyWorker {
  postMessage(message: ToWorker, transfer: ArrayBuffer[]): void;
  terminate(): void;
  onmessage: ((event: { data: FromWorker }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}

export interface KeyChangeOptions {
  /** Cancel: the promise rejects with an AbortError and the worker is stopped. */
  signal?: AbortSignal;
  /** 0 to 1, after every piece. */
  onProgress?: (part: number) => void;
  /**
   * Takes each piece as it is made, in order, `at` being its first sample. The whole answer is then never held:
   * the promise gives no arrays. Not called for 0 semitones, which gives the recording's own. A piece is emptied
   * as soon as this returns: copy what is kept.
   */
  onPiece?: (piece: Float32Array[], at: number) => void;
  /** Seconds rendered at a time. */
  pieceSeconds?: number;
  /** For tests. */
  spawn?: () => KeyWorker;
}

const PIECE_SECONDS = 5;
/** A worker that has not asked for its first piece by now never will. */
const START_MS = 20_000;

/** Whether this device can change a key at all (old or locked down browsers can't). */
export function canChangeKey(): boolean {
  return typeof WebAssembly === 'object' && typeof Worker === 'function';
}

const spawnWorker = (): KeyWorker =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as KeyWorker;

/** `only`: one side of the recording, the other is left out of the answer and untouched in `b`. */
export async function pitched(
  b: AudioBuffer,
  semitones: number,
  only?: number,
  { signal, onProgress, onPiece, pieceSeconds = PIECE_SECONDS, spawn }: KeyChangeOptions = {},
): Promise<Float32Array[]> {
  const channels =
    only != null
      ? [b.getChannelData(only)]
      : Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));
  // Before the test for no change: NaN is falsy, and must not pass as "the same key".
  if (!Number.isFinite(semitones)) throw new KeyChangeError('failed', `not a number of semitones: ${semitones}`);
  if (semitones === 0) return channels;
  if (signal?.aborted) throw aborted();
  if (typeof WebAssembly !== 'object') throw new KeyChangeError('unsupported', 'this browser has no WebAssembly');
  if (!spawn && typeof Worker !== 'function') throw new KeyChangeError('unsupported', 'this browser has no workers');

  let out: Float32Array[];
  let worker: KeyWorker;
  try {
    out = onPiece ? [] : channels.map(() => new Float32Array(b.length));
    worker = (spawn ?? spawnWorker)();
  } catch (e) {
    throw new KeyChangeError('failed', e instanceof Error ? e.message : String(e));
  }

  let stop = () => {};
  return new Promise<Float32Array[]>((resolve, reject) => {
    const fail = (detail: string) => reject(new KeyChangeError('failed', detail));
    const starting = setTimeout(() => fail('the engine did not start'), START_MS);
    const cancel = () => reject(aborted());
    signal?.addEventListener('abort', cancel, { once: true });
    stop = () => {
      clearTimeout(starting);
      signal?.removeEventListener('abort', cancel);
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    };
    worker.onerror = (e) => fail(e.message || 'the engine could not be loaded');
    worker.onmessage = ({ data }) => {
      try {
        if (data.type === 'need') {
          clearTimeout(starting);
          const input = channels.map((c) => c.slice(data.from, data.from + data.length));
          worker.postMessage({ type: 'piece', input }, input.map((c) => c.buffer as ArrayBuffer));
        } else if (data.type === 'out') {
          if (onPiece) onPiece(data.output, data.at);
          else data.output.forEach((c, i) => out[i].set(c, data.at));
          const done = data.at + data.output[0].length;
          release(...data.output);
          onProgress?.(done / b.length);
        } else if (data.type === 'done') {
          resolve(out);
        } else {
          fail(data.message);
        }
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e));
      }
    };
    worker.postMessage(
      {
        type: 'start',
        channels: channels.length,
        length: b.length,
        sampleRate: b.sampleRate,
        semitones,
        // Whole blocks: only the file's last piece may end inside one.
        piece: Math.max(1, Math.round((pieceSeconds * b.sampleRate) / 128)) * 128,
      },
      [],
    );
  }).finally(() => stop());
}

function aborted(): DOMException {
  return new DOMException('the key change was cancelled', 'AbortError');
}
