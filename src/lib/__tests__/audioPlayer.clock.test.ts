import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Practice follows the recording with playerClock(). It used to call the recording "stalled"
 * whenever the audio's readyState was under HAVE_FUTURE_DATA; after a seek, some browsers keep
 * it there while the recording plays on (CI's Chrome on Linux: the time ran 0:30 → 0:40 and
 * nothing was lit). Stalled is the recording not moving: seeking, or waiting for data, until it
 * plays again.
 */
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({
  resolveSongFileUrl: async () => 'https://files.example/ferry.wav',
  playableAudioUrl: (u: string) => u,
  googleDriveFileId: () => null,
}));

import { playTrack, playerClock, playerState, stopPlayer } from '../audioPlayer';

let paused = true;
let readyState = 4;
let seeking = false;
let time = 0;
let audio: HTMLMediaElement;
beforeEach(async () => {
  paused = true;
  readyState = 4;
  seeking = false;
  time = 0;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => true);
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {
    paused = false;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    paused = true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockImplementation(() => readyState);
  vi.spyOn(HTMLMediaElement.prototype, 'seeking', 'get').mockImplementation(() => seeking);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => time);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation((v: number) => {
    time = v;
  });
  await playTrack({ id: 's1', title: 'Ferry Lights' }, 'sb://song-files/ferry.wav');
  audio = (play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts[0];
  audio.dispatchEvent(new Event('playing'));
});
afterEach(() => {
  stopPlayer();
  vi.restoreAllMocks();
});

/** The recording plays on to `s` (the audio's own timeupdate). */
const playTo = (s: number) => {
  time = s;
  audio.dispatchEvent(new Event('timeupdate'));
};

describe('playerClock: stalled is the recording not moving', () => {
  it('after a seek, readyState under HAVE_FUTURE_DATA while the time runs on: not stalled', () => {
    seeking = true;
    time = 30;
    audio.dispatchEvent(new Event('seeking'));
    expect(playerClock()).toMatchObject({ position: 30, playing: true, stalled: true });
    seeking = false;
    readyState = 2;
    audio.dispatchEvent(new Event('seeked'));
    playTo(30.25);
    expect(playerClock()).toMatchObject({ position: 30.25, playing: true, stalled: false });
    playTo(31);
    expect(playerClock()?.stalled).toBe(false);
  });

  it('waiting for data: stalled until it plays again', () => {
    playTo(12);
    readyState = 2;
    audio.dispatchEvent(new Event('waiting'));
    expect(playerClock()?.stalled).toBe(true);
    // A timeupdate that doesn't move (the browser's own, while it waits) changes nothing.
    playTo(12);
    expect(playerClock()?.stalled).toBe(true);
    readyState = 4;
    audio.dispatchEvent(new Event('playing'));
    expect(playerClock()?.stalled).toBe(false);
  });

  it('waiting, then the time moves on before any playing event: not stalled', () => {
    playTo(12);
    audio.dispatchEvent(new Event('waiting'));
    expect(playerClock()?.stalled).toBe(true);
    playTo(12.25);
    expect(playerClock()?.stalled).toBe(false);
  });

  it('a new recording starts not stalled', async () => {
    audio.dispatchEvent(new Event('waiting'));
    await playTrack({ id: 's2', title: 'Harbor Lights' }, 'sb://song-files/harbor.wav');
    audio.dispatchEvent(new Event('playing'));
    expect(playerClock()?.stalled).toBe(false);
  });
});

describe('playTrack at a second (Resume)', () => {
  it('starts there, and says so before the recording has loaded', async () => {
    const starting = playTrack({ id: 's2', title: 'Valerie' }, 'sb://song-files/valerie.wav', 42);
    expect(playerState().position).toBe(42);
    await starting;
    expect(time).toBe(42);
  });

  it('a browser that starts the file over is moved there once it knows the length', async () => {
    await playTrack({ id: 's2', title: 'Valerie' }, 'sb://song-files/valerie.wav', 42);
    time = 0;
    audio.dispatchEvent(new Event('loadedmetadata'));
    expect(time).toBe(42);
  });

  it('another song by then keeps its own start', async () => {
    await playTrack({ id: 's2', title: 'Valerie' }, 'sb://song-files/valerie.wav', 42);
    await playTrack({ id: 's3', title: 'Hudson Line' }, 'sb://song-files/hudson.wav');
    time = 0;
    audio.dispatchEvent(new Event('loadedmetadata'));
    expect(time).toBe(0);
  });
});
