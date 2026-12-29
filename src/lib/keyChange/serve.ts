/**
 * The worker's side of the talk with index.ts. It asks for one piece of the
 * file at a time, so only one piece is ever copied and held here.
 */
import { createStretcher, type Stretcher } from './engine';
import { release } from './release';

export type ToWorker =
  | { type: 'start'; channels: number; length: number; sampleRate: number; semitones: number; piece: number }
  | { type: 'piece'; input: Float32Array[] };

export type FromWorker =
  /** Send `length` samples from `from` on. */
  | { type: 'need'; from: number; length: number }
  | { type: 'out'; at: number; output: Float32Array[] }
  | { type: 'done' }
  | { type: 'error'; message: string };

export function serve(post: (message: FromWorker, transfer?: ArrayBuffer[]) => void): (message: ToWorker) => Promise<void> {
  let stretcher: Stretcher;
  let length = 0;
  let piece = 0;
  let at = 0;
  const next = () => {
    if (at >= length) return post({ type: 'done' });
    post({ type: 'need', from: at, length: Math.min(length - at, piece + stretcher.window) });
  };
  return async (message) => {
    try {
      if (message.type === 'start') {
        ({ length, piece } = message);
        stretcher = await createStretcher(message.channels, message.sampleRate, message.semitones);
        next();
      } else {
        const frames = Math.min(piece, length - at);
        const output = stretcher.render(message.input, frames);
        release(...message.input);
        post({ type: 'out', at, output }, output.map((c) => c.buffer as ArrayBuffer));
        at += frames;
        next();
      }
    } catch (e) {
      post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };
}
