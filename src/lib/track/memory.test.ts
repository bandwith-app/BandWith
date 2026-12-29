// @vitest-environment node
/**
 * A track in another key is written to its WAV as it is made: never the whole song in the new key, nor the whole file,
 * in one array (on an Android phone that is what gets the app closed). The sound is the same, sample for sample, as
 * made in one go. All sound here is generated; the engine is the real one, run in this process.
 */
import { pitched, type KeyWorker } from '@/lib/keyChange';
import { serve } from '@/lib/keyChange/serve';
import { clickTrack, mixOf } from './mix';
import type { Playing } from './playing';
import type { TrackSound } from './sound';

const RATE = 44100;
const meter = { time: '4/4', num: 4, den: 4, beats: 4 } as unknown as Playing['meter'];
const plan = { track: 0.9, click: 0.7, ok: { grid: true }, bpm: 130, bar1: 250, segments: [{ at: 250, bpm: 130 }] } as unknown as Playing['plan'];

function here(): KeyWorker {
  let stopped = false;
  const worker: KeyWorker = {
    onmessage: null,
    onerror: null,
    postMessage(message) {
      setTimeout(() => !stopped && void handle(structuredClone(message)));
    },
    terminate() {
      stopped = true;
    },
  };
  const handle = serve((message) => {
    const data = structuredClone(message);
    setTimeout(() => worker.onmessage?.({ data }));
  });
  return worker;
}

const side = (hz: number) => Float32Array.from({ length: 6 * RATE + 77 }, (_, i) => 0.6 * Math.sin((2 * Math.PI * hz * i) / RATE) * (1 - ((i % 11025) / 11025) * 0.8));

function sound(click: 'left' | 'right' | null, channels = 2): TrackSound {
  const data = [side(110), side(277)].slice(0, channels);
  const buffer = { length: data[0].length, numberOfChannels: channels, sampleRate: RATE, getChannelData: (i: number) => data[i] } as unknown as AudioBuffer;
  return { buffer, ms: (buffer.length / RATE) * 1000, stereo: channels > 1, click: click && { side: click, at: [], levels: [] }, peaks: new Float32Array(0) };
}

/** The file made with everything whole in memory, as it was before. */
async function inOneGo(s: TrackSound, how: Playing): Promise<Int16Array> {
  const only = s.click ? (s.click.side === 'left' ? 1 : 0) : undefined;
  const music = await pitched(s.buffer, how.shift, only, { spawn: here, pieceSeconds: 1000 });
  const level = how.plan?.track ?? 1;
  let both: [Float32Array, Float32Array];
  let levels: [number, number] = [level, level];
  if (s.click) {
    const its = s.buffer.getChannelData(s.click.side === 'left' ? 0 : 1);
    both = how.split || s.click.side === 'right' ? [music[0], its] : [its, music[0]];
    levels = how.split ? [level, how.plan?.click ?? 1] : s.click.side === 'left' ? [1, level] : [level, 1];
  } else if (how.split) {
    const left = music[1] ? music[0].map((v, i) => (v + music[1][i]) / 2) : music[0];
    both = [left, clickTrack(how.plan!, how.meter, s.ms, RATE)];
    levels = [level, how.plan?.click ?? 1];
  } else both = [music[0], music[1] ?? music[0]];
  const out = new Int16Array(s.buffer.length * 2);
  const clip = (v: number) => Math.max(-1, Math.min(1, v)) * 32767;
  for (let i = 0; i < s.buffer.length; i++) for (const c of [0, 1]) out[i * 2 + c] = clip(both[c][i] * levels[c]);
  return out;
}

const differs = (a: Int16Array, b: Int16Array) => a.length !== b.length || a.some((v, i) => v !== b[i]);

describe('the made file, written as it comes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['both sides, click on the right', null, 2, 2, true],
    ['both sides, as they are heard', null, 2, -3, false],
    ['a mono file', null, 1, 2, true],
    ['its own click on the right', 'right', 2, 2, true],
    ['its own click on the left, stereo out', 'left', 2, 2, false],
    ['no other key, only the click added', null, 2, 0, true],
  ] as const)('%s: the same samples, never held whole', async (_, click, channels, shift, split) => {
    const s = sound(click, channels);
    const how: Playing = { plan, shift, meter, split };
    const want = await inOneGo(s, how);

    let largest = 0;
    const Real = Float32Array;
    const Short = Int16Array;
    const note = (n: unknown) => typeof n === 'number' && (largest = Math.max(largest, n));
    vi.stubGlobal('Float32Array', class extends Real { constructor(...a: any[]) { super(...(a as [number])); note(a[0]); } });
    vi.stubGlobal('Int16Array', class extends Short { constructor(...a: any[]) { super(...(a as [number])); note(a[0]); } });
    const blob = await mixOf(s, how, { spawn: here, pieceSeconds: 1 });
    vi.unstubAllGlobals();

    expect(largest).toBeLessThan(s.buffer.length);
    const bytes = await blob.arrayBuffer();
    expect(blob.type).toBe('audio/wav');
    const head = new DataView(bytes, 0, 44);
    expect([head.getUint32(4, true), head.getUint32(24, true), head.getUint32(40, true)]).toEqual([36 + want.byteLength, RATE, want.byteLength]);
    expect(differs(new Short(bytes, 44), want)).toBe(false);
  });
});
