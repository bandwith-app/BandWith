// The count on the click's side is heard on its beat, not an output delay after it.
import { afterEach, expect, it, vi } from 'vitest';
import { countRight } from '../countRight';

const at: number[] = [];
class Ctx {
  currentTime = 20;
  outputLatency = 0.2;
  destination = {};
  resume = () => Promise.resolve();
  createStereoPanner = () => ({ pan: { value: 0 }, connect: (x: unknown) => x });
  createGain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x: unknown) => x });
  createOscillator = () => ({ frequency: { value: 0 }, connect: (x: unknown) => x, start: (when: number) => at.push(when), stop() {} });
}

afterEach(() => vi.unstubAllGlobals());

it('hands each beat over early by the output’s delay', () => {
  vi.stubGlobal('AudioContext', Ctx);
  countRight([{ inMs: 1000, one: true }, { inMs: 1500, one: false }], 1);
  expect(at[0]).toBeCloseTo(20.8, 3);
  expect(at[1]).toBeCloseTo(21.3, 3);
});
