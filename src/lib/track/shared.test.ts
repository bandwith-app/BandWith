/**
 * One made file, wanted by more than one (Play, the setlist's next ones, the Regia): a job given up on is never handed to
 * somebody new, one wanted by two goes on while one still wants it, and never two renders at once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({ runs: [] as { done: () => void; signal?: AbortSignal }[], at: 0, most: 0 }));
vi.mock('@/lib/keyChange', () => ({
  KeyChangeError: class extends Error {},
  pitched: (_b: unknown, _s: number, _o: unknown, { signal }: { signal?: AbortSignal }) =>
    new Promise<Float32Array[]>((resolve, reject) => {
      engine.most = Math.max(engine.most, ++engine.at);
      const end = (go: () => void) => {
        engine.at--;
        go();
      };
      if (signal?.aborted) return end(() => reject(new DOMException('cancelled', 'AbortError')));
      signal?.addEventListener('abort', () => end(() => reject(new DOMException('cancelled', 'AbortError'))));
      engine.runs.push({ signal, done: () => end(() => resolve([new Float32Array(10)])) });
    }),
}));
vi.mock('./sound', () => ({
  decodeTrack: async () => ({ ms: 1000, click: null, buffer: { length: 10, sampleRate: 44100, numberOfChannels: 1, getChannelData: () => new Float32Array(10) } }),
  forgetTrack: () => {},
  musicSide: () => undefined,
}));
vi.mock('./store', () => ({ keptFile: async () => null, keepRoomFor: () => {}, keepFile: async () => {} }));
vi.mock('@/lib/audioLength', () => ({ secondsOf: async () => 1 }));

import { mixed, whyNot } from './mix';
import { preparer, type MixJob } from './prepare';
import type { Playing } from './playing';

const how = { plan: null, shift: 2, meter: { time: '4/4' }, split: false } as unknown as Playing;
const bytes = async () => new ArrayBuffer(8);
const started = (n: number) => vi.waitFor(() => expect(engine.runs).toHaveLength(n));
let file = 0;
let ref = '';
beforeEach(() => {
  ref = `sb://song-files/${++file}.mp3`;
  Object.assign(engine, { runs: [], at: 0, most: 0 });
});

describe('a made file wanted again, or by two', () => {
  it('given up on, then wanted again before it ended: made anew', async () => {
    const first = new AbortController();
    const a = mixed(ref, bytes, how, first.signal);
    await started(1);
    first.abort();
    const b = mixed(ref, bytes, how, new AbortController().signal);
    await started(2);
    engine.runs[1].done();
    expect(await a).toBeNull();
    expect(await b).toBeInstanceOf(Blob);
    expect(whyNot(ref, how)).toBeNull();
    expect(engine.most).toBe(1);
  });

  it.each(['the first', 'the second'])('wanted by two, %s gives up: it goes on for the other, one render', async (who) => {
    const [one, two] = [new AbortController(), new AbortController()];
    const a = mixed(ref, bytes, how, one.signal);
    await started(1);
    const b = mixed(ref, bytes, how, two.signal);
    (who === 'the first' ? one : two).abort();
    engine.runs[0].done();
    expect(await (who === 'the first' ? b : a)).toBeInstanceOf(Blob);
    expect(await (who === 'the first' ? a : b)).toBeNull();
    expect(engine.runs).toHaveLength(1);
  });

  it('somebody with no way to give up keeps it going', async () => {
    const one = new AbortController();
    void mixed(ref, bytes, how, one.signal);
    await started(1);
    const regia = mixed(ref, bytes, how);
    one.abort();
    engine.runs[0].done();
    expect(await regia).toBeInstanceOf(Blob);
  });

  it('wanted by nobody: stopped, nothing said to have failed', async () => {
    const [one, two] = [new AbortController(), new AbortController()];
    const a = mixed(ref, bytes, how, one.signal);
    await started(1);
    const b = mixed(ref, bytes, how, two.signal);
    one.abort();
    two.abort();
    expect(engine.runs[0].signal?.aborted).toBe(true);
    expect([await a, await b]).toEqual([null, null]);
    expect(whyNot(ref, how)).toBeNull();
    expect(await mixed(ref, bytes, how, one.signal)).toBeNull();
    expect(engine.runs).toHaveLength(1);
  });

  it('the setlist’s preparer drops a file and wants it again: ready, not failed', async () => {
    const made = preparer(() => {}, async (job, signal) => ((await mixed(job.ref, bytes, job.how, signal)) ? 'ready' : 'failed'));
    const job = (name: string): MixJob => ({ ref: `${ref}-${name}`, songId: null, how });
    const a = job('a');
    made.want([a]);
    await started(1);
    made.want([job('b'), job('c'), a]);
    made.want([a]);
    await started(2);
    engine.runs[1].done();
    await vi.waitFor(() => expect(made.state(a)).toBe('ready'));
    expect(engine.most).toBe(1);
  });
});
