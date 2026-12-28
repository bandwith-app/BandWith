// @vitest-environment node
/**
 * The real engine, in this process: a stand-in worker runs the worker's own
 * side (serve.ts) and copies the arrays as a transfer would. All sound here is
 * generated.
 */
import { KeyChangeError, canChangeKey, pitched, type KeyWorker } from '..';
import { serve } from '../serve';

const RATE = 44100;
const BEAT = RATE / 2;

function recording(channels: Float32Array[]): AudioBuffer {
  return {
    length: channels[0].length,
    numberOfChannels: channels.length,
    sampleRate: RATE,
    getChannelData: (i: number) => channels[i],
  } as unknown as AudioBuffer;
}

/** A short click every half second, a low note under it. */
function side(seconds: number, gain = 1): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const beat = (i % BEAT) / RATE;
    const click = beat < 0.03 ? 0.5 * Math.sin(2 * Math.PI * 1800 * beat) * Math.exp(-beat * 200) : 0;
    return gain * (click + 0.2 * Math.sin((2 * Math.PI * 55 * i) / RATE));
  });
}

const tone = (hz: number, seconds: number) =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE));

function here(): KeyWorker & { stopped: boolean } {
  const worker = {
    stopped: false,
    onmessage: null as KeyWorker['onmessage'],
    onerror: null as KeyWorker['onerror'],
    postMessage(message: any) {
      setTimeout(() => !worker.stopped && void handle(structuredClone(message)));
    },
    terminate() {
      worker.stopped = true;
    },
  };
  const handle = serve((message) => {
    const data = structuredClone(message);
    setTimeout(() => worker.onmessage?.({ data }));
  });
  return worker;
}

const change = (b: AudioBuffer, semitones: number, only?: number, more = {}) =>
  pitched(b, semitones, only, { spawn: here, ...more });

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
const apart = (a: Float32Array, b: Float32Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

/** How far, in ms, each click's attack is from its beat: the steepest rise of the sharp part near it. */
function attacks(x: Float32Array): number[] {
  const sharp = (from: number) => {
    let sum = 0;
    for (let i = from; i < from + 32; i++) sum += (x[i] - 2 * x[i - 1] + x[i - 2]) ** 2;
    return sum;
  };
  const found: number[] = [];
  for (let at = BEAT; at + 3000 < x.length; at += BEAT) {
    let best = 0;
    let where = at - 2000;
    for (let i = at - 2000; i < at + 2000; i += 8) {
      const rise = sharp(i) - sharp(i - 32);
      if (rise > best) [best, where] = [rise, i];
    }
    found.push(((where - at) / RATE) * 1000);
  }
  return found;
}

/** Cycles per second of a steady tone, from its upward crossings of zero. */
function hertz(x: Float32Array): number {
  const at: number[] = [];
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) at.push(i - x[i] / (x[i] - x[i - 1]));
  return ((at.length - 1) * RATE) / (at[at.length - 1] - at[0]);
}

describe('the other key of a track', () => {
  const song = () => recording([side(4), side(4, 0.7)]);

  it.each([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5])(
    'at %i semitones: same length, attacks on time, same level, the right pitch',
    async (semitones) => {
      const b = song();
      const out = await change(b, semitones);
      expect(out.map((c) => c.length)).toEqual([b.length, b.length]);
      const input = attacks(b.getChannelData(0));
      for (const [i, ms] of attacks(out[0]).entries()) expect(Math.abs(ms - input[i])).toBeLessThan(5);
      for (const c of [0, 1]) expect(Math.abs(20 * Math.log10(rms(out[c]) / rms(b.getChannelData(c))))).toBeLessThan(1);
      const [t] = await change(recording([tone(440, 3)]), semitones);
      const cents = 1200 * Math.log2(hertz(t.subarray(RATE, 2 * RATE)) / (440 * 2 ** (semitones / 12)));
      expect(Math.abs(cents)).toBeLessThan(10);
    },
  );

  it('in pieces is, sample for sample, the render in one go', async () => {
    const b = song();
    const whole = await change(b, 2, undefined, { pieceSeconds: 100 });
    const parts: number[] = [];
    const cut = await change(b, 2, undefined, { pieceSeconds: 0.37, onProgress: (p: number) => parts.push(p) });
    expect(apart(whole[0], cut[0])).toBe(0);
    expect(apart(whole[1], cut[1])).toBe(0);
    expect(parts.length).toBeGreaterThan(9);
    expect([...parts].sort((x, y) => x - y)).toEqual(parts);
    expect(parts[parts.length - 1]).toBe(1);
  });

  it('keeps silence silent, a mono file mono, and a file shorter than one block', async () => {
    for (const c of await change(recording([new Float32Array(RATE), new Float32Array(RATE)]), 3)) expect(peak(c)).toBe(0);
    const mono = await change(recording([side(1)]), -2);
    expect(mono.map((c) => c.length)).toEqual([RATE]);
    expect(peak(mono[0])).toBeGreaterThan(0.1);
    expect((await change(recording([side(1).slice(0, 50)]), 2))[0]).toHaveLength(50);
  });

  it('changes one side only when asked, and writes nothing into the recording', async () => {
    const b = song();
    const before = [b.getChannelData(0).slice(), b.getChannelData(1).slice()];
    const out = await change(b, 2, 1);
    expect(out).toHaveLength(1);
    expect(apart(out[0], (await change(recording([before[1]]), 2))[0])).toBe(0);
    expect(apart(b.getChannelData(0), before[0])).toBe(0);
    expect(apart(b.getChannelData(1), before[1])).toBe(0);
  });

  it('gives the recording itself for no change, without starting anything', async () => {
    const b = song();
    const spawn = vi.fn();
    const out = await pitched(b, 0, undefined, { spawn });
    expect(out[0]).toBe(b.getChannelData(0));
    expect(out[1]).toBe(b.getChannelData(1));
    expect(spawn).not.toHaveBeenCalled();
  });

  it('can be cancelled, and stops the engine', async () => {
    const stop = new AbortController();
    const worker = here();
    const job = change(song(), 2, undefined, { spawn: () => worker, signal: stop.signal, pieceSeconds: 0.2, onProgress: () => stop.abort() });
    await expect(job).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.stopped).toBe(true);
    await expect(change(song(), 2, undefined, { signal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('when the key can’t be changed, it says so', () => {
  const b = () => recording([side(1)]);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('needs no AudioWorklet', async () => {
    expect(typeof (globalThis as any).AudioWorkletNode).toBe('undefined');
    expect((await change(b(), 1))[0]).toHaveLength(RATE);
  });

  it('without WebAssembly', async () => {
    vi.stubGlobal('WebAssembly', undefined);
    expect(canChangeKey()).toBe(false);
    await expect(change(b(), 1)).rejects.toMatchObject({ name: 'KeyChangeError', reason: 'unsupported' });
  });

  it('without workers', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(canChangeKey()).toBe(false);
    await expect(pitched(b(), 1)).rejects.toMatchObject({ reason: 'unsupported' });
  });

  it('when the engine fails, can’t be loaded or never starts: never the old key', async () => {
    const broken = (act: (w: KeyWorker) => void) => {
      const w: KeyWorker = { onmessage: null, onerror: null, terminate: vi.fn(), postMessage: () => queueMicrotask(() => act(w)) };
      return w;
    };
    const failed = { name: 'KeyChangeError', reason: 'failed' };
    const said = broken((w) => w.onmessage?.({ data: { type: 'error', message: 'out of memory' } }));
    await expect(change(b(), 1, undefined, { spawn: () => said })).rejects.toMatchObject({ ...failed, message: 'out of memory' });
    expect(said.terminate).toHaveBeenCalled();
    await expect(change(b(), 1, undefined, { spawn: () => broken((w) => w.onerror?.({})) })).rejects.toMatchObject(failed);
    const blocked = () => {
      throw new Error('blocked');
    };
    await expect(change(b(), 1, undefined, { spawn: blocked })).rejects.toBeInstanceOf(KeyChangeError);
    vi.useFakeTimers();
    const silent = broken(() => {});
    const job = expect(change(b(), 1, undefined, { spawn: () => silent })).rejects.toMatchObject(failed);
    await vi.advanceTimersByTimeAsync(21_000);
    await job;
    await expect(change(b(), Number.NaN)).rejects.toMatchObject(failed);
  });
});
