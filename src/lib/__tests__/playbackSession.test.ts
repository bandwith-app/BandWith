/** Eleventh walk: the count-in and click were muted by the iPhone's silent switch until a backing track had played. */
import { beforeEach, describe, expect, it } from 'vitest';

const session = { type: 'auto' };
const seen: string[] = [];
class FakeContext {
  state = 'suspended';
  resume() {
    seen.push(session.type);
    return Promise.resolve();
  }
}

describe('sound made ready plays with the silent switch on', () => {
  beforeEach(() => {
    session.type = 'auto';
    seen.length = 0;
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
  });

  it('the tap on Play (count-in and click)', async () => {
    const { unlockAudio } = await import('@/lib/liveAudio');
    unlockAudio();
    expect(session.type).toBe('playback');
  });

  it('the count on the right', async () => {
    const { readyCount } = await import('@/lib/track/countRight');
    readyCount();
    expect(seen).toEqual(['playback']);
  });
});
