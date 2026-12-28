// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { songMeter } from '@/lib/meter';
import { mustBeMade, type Playing } from './playing';
import { preparer, type Make, type MixJob } from './prepare';

const meter = songMeter({ timeSignature: '4/4', chart: null });
const job = (ref: string, how: Partial<Playing> = {}): MixJob => ({ ref, songId: ref, how: { plan: null, shift: -2, meter, split: false, ...how } });
/** Each one waits until the test says how it went. */
function making() {
  const asked: { ref: string; signal: AbortSignal; end: (s: 'ready' | 'failed') => void }[] = [];
  const make: Make = (j, signal) => new Promise((end) => asked.push({ ref: j.ref, signal, end }));
  return { asked, make };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('the setlist’s files are made before Play', () => {
  it('one at a time, the song in front first, and only those that need making', async () => {
    const { asked, make } = making();
    const its = preparer(() => {}, make);
    its.want([job('a'), job('plain', { shift: 0 }), job('b')]);
    expect(asked.map((x) => x.ref)).toEqual(['a']);
    expect(its.state(job('a'))).toBe('preparing');
    asked[0].end('ready');
    await tick();
    expect(asked.map((x) => x.ref)).toEqual(['a', 'b']);
    expect(its.state(job('a'))).toBe('ready');
  });
  it('gives up what it was making when another song comes in front', () => {
    const { asked, make } = making();
    const its = preparer(() => {}, make);
    its.want([job('a'), job('b')]);
    its.want([job('c'), job('d'), job('a')]);
    expect(asked[0].signal.aborted).toBe(true);
    expect(asked[1].ref).toBe('c');
  });
  it('lets it finish when it is the one up next', () => {
    const { asked, make } = making();
    const its = preparer(() => {}, make);
    its.want([job('b')]);
    its.want([job('a'), job('b')]);
    expect(asked[0].signal.aborted).toBe(false);
  });
  it('a failure is kept and said, and tried again when asked', async () => {
    const { asked, make } = making();
    const its = preparer(() => {}, make);
    its.want([job('a')]);
    asked[0].end('failed');
    await tick();
    expect(its.state(job('a'))).toBe('failed');
    its.retry(job('a'));
    expect(asked).toHaveLength(2);
  });
  it('the file as it is never stands in for another key or the click', () => {
    expect(mustBeMade(job('a').how)).toBe(true);
    expect(mustBeMade(job('a', { shift: 0, split: true }).how)).toBe(true);
    expect(mustBeMade(job('a', { shift: 0 }).how)).toBe(false);
  });
});
