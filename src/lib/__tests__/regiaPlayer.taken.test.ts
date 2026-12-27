import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRegiaPlayer } from '../regiaAudio';

/** An <audio> as the browser has it: a pause is told after it happens, whoever asked for it. */
class FakeAudio extends EventTarget {
  static last: FakeAudio;
  paused = true;
  ended = false;
  currentTime = 0;
  seeking = false;
  readyState = 4;
  duration = 180;
  volume = 1;
  preload = '';
  src = '';
  constructor() {
    super();
    FakeAudio.last = this;
  }
  setAttribute() {}
  removeAttribute() {}
  load() {
    if (this.src) queueMicrotask(() => this.dispatchEvent(new Event('canplay')));
  }
  async play() {
    this.paused = false;
    this.dispatchEvent(new Event('playing'));
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    queueMicrotask(() => this.dispatchEvent(new Event('pause')));
  }
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('the stage manager’s player: who paused it', () => {
  beforeEach(() => vi.stubGlobal('Audio', FakeAudio));
  afterEach(() => vi.unstubAllGlobals());
  const playing = async () => {
    const player = createRegiaPlayer();
    await player.load('file:///a.mp3');
    await player.play();
    return player;
  };

  it('the system: taken, until it plays again', async () => {
    const player = await playing();
    FakeAudio.last.pause();
    await tick();
    expect(player.snapshot()).toMatchObject({ status: 'paused', taken: true });
    await player.play();
    expect(player.snapshot().status).toBe('playing');
    expect(player.snapshot().taken).toBeUndefined();
  });

  it('the stage manager: a pause; also after a call before it', async () => {
    const player = await playing();
    player.pause();
    await tick();
    expect(player.snapshot()).toMatchObject({ status: 'paused' });
    expect(player.snapshot().taken).toBeUndefined();
    await player.play();
    FakeAudio.last.pause();
    await tick();
    expect(player.snapshot().taken).toBe(true);
  });

  it('taken, then paused here: the stage manager’s pause', async () => {
    const player = await playing();
    FakeAudio.last.pause();
    await tick();
    player.pause();
    await tick();
    expect(player.snapshot()).toMatchObject({ status: 'paused' });
    expect(player.snapshot().taken).toBeUndefined();
  });

  it('nothing to play yet, or moving to a place: waiting, and it says so as it changes', async () => {
    const player = await playing();
    const heard: unknown[] = [];
    player.subscribe(() => heard.push(player.snapshot().waiting));
    FakeAudio.last.readyState = 2;
    FakeAudio.last.dispatchEvent(new Event('waiting'));
    FakeAudio.last.readyState = 4;
    FakeAudio.last.dispatchEvent(new Event('playing'));
    FakeAudio.last.seeking = true;
    FakeAudio.last.dispatchEvent(new Event('seeking'));
    FakeAudio.last.seeking = false;
    FakeAudio.last.dispatchEvent(new Event('seeked'));
    expect(heard).toEqual([true, undefined, true, undefined]);
  });

  it('stopped, or at the end of the file: not taken', async () => {
    const player = await playing();
    await player.stop(0);
    await tick();
    expect(player.snapshot().taken).toBeUndefined();
    await player.play();
    FakeAudio.last.ended = true;
    FakeAudio.last.pause();
    await tick();
    expect(player.snapshot().taken).toBeUndefined();
    FakeAudio.last.dispatchEvent(new Event('ended'));
    expect(player.snapshot().status).toBe('ended');
  });
});
