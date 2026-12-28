/**
 * The other key of a recording, by Signalsmith Stretch: same length, no offset.
 *
 * The loop is the one of the library's own AudioWorklet node playing a whole
 * file at speed 1 with its default block, the render the owner chose by ear:
 * for every 128 samples out, the engine is given the input from that same
 * position on. One engine renders the whole file, so the pieces it is fed and
 * gives back have no joins: the state carries over from one to the next.
 *
 * No DOM here: it runs in the worker (worker.ts) and in the tests.
 */
import createStretchModule from '@/vendor/signalsmith-stretch/module.js';

/** The engine's step, the Web Audio render quantum. */
export const BLOCK = 128;
/** The library's limit for what counts as tone when the pitch moves, in Hz. */
const TONALITY_HZ = 8000;

export interface Stretcher {
  /** How far past a block's own start the input is read. A piece needs its length plus this. */
  window: number;
  /**
   * The next `frames` samples of the output. `input` is the file from the same
   * position on, one array per channel; where it ends, silence follows.
   * `frames` is a multiple of BLOCK except in the last piece.
   */
  render(input: Float32Array[], frames: number): Float32Array[];
}

export async function createStretcher(channels: number, sampleRate: number, semitones: number): Promise<Stretcher> {
  const m = await createStretchModule();
  m._main();
  m._presetDefault(channels, sampleRate);
  const window = m._inputLatency() + m._outputLatency();
  const at = m._setBuffers(channels, window);
  let ended = false;
  return {
    window,
    render(input, frames) {
      if (ended) throw new Error('the last piece was already rendered');
      if (frames % BLOCK) ended = true;
      const out = Array.from({ length: channels }, () => new Float32Array(frames));
      for (let from = 0; from < frames; from += BLOCK) {
        m._setTransposeSemitones(semitones, TONALITY_HZ / sampleRate);
        m._setFormantSemitones(0, false);
        m._setFormantBase(0);
        // Views are made again after every call into the engine: its memory may grow.
        for (let c = 0; c < channels; c++) {
          const buffer = new Float32Array(m.HEAP8.buffer, at + c * window * 4, window);
          const part = input[c].subarray(from, from + window);
          buffer.set(part);
          buffer.fill(0, part.length);
        }
        m._seek(window, 1);
        m._process(0, BLOCK);
        const count = Math.min(BLOCK, frames - from);
        for (let c = 0; c < channels; c++) {
          out[c].set(new Float32Array(m.HEAP8.buffer, at + (channels + c) * window * 4, count), from);
        }
      }
      return out;
    },
  };
}
