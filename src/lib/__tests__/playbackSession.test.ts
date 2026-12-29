/** Eleventh walk: the count-in and click were muted by the iPhone's silent switch until a backing track had played; taking the sound stops other apps' music, so only a sound about to be heard does. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = { type: 'auto' };
const seen: string[] = [];
class FakeContext {
  state = 'suspended';
  resume() {
    seen.push(session.type);
    return Promise.resolve();
  }
}

describe('who takes the sound from the silent switch', () => {
  beforeEach(() => {
    session.type = 'auto';
    seen.length = 0;
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: session });
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
  });

  it('a setting or a tap that only gets ready leaves the other app playing', async () => {
    const { unlockAudio } = await import('@/lib/liveAudio');
    const { readyCount } = await import('@/lib/track/countRight');
    unlockAudio();
    readyCount();
    const { createRegiaPlayer } = await import('@/lib/regiaAudio');
    createRegiaPlayer();
    expect(session.type).toBe('auto');
  });

  it('a count-in or a click about to be heard', async () => {
    const { startAudioScheduler, __resetLiveAudio } = await import('@/lib/liveAudio');
    __resetLiveAudio();
    startAudioScheduler(() => [])();
    expect(session.type).toBe('playback');
  });

  it('the count on the right', async () => {
    const { countRight, stopCount } = await import('@/lib/track/countRight');
    try {
      countRight([{ inMs: 100, one: true }], 1);
    } catch {
      // The fake context makes no sound.
    }
    stopCount();
    expect(session.type).toBe('playback');
  });

  it('Play on a recording', async () => {
    const { createRegiaPlayer } = await import('@/lib/regiaAudio');
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    await createRegiaPlayer().play();
    expect(session.type).toBe('playback');
  });
});
