import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Owner, 12-11: practising a song outside Stage, the screen must not go to
// sleep while its recording or backing track plays.
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({
  resolveSongFileUrl: async () => 'https://files.example/a.mp3',
  playableAudioUrl: (u: string) => u,
  googleDriveFileId: () => null,
}));

import { playTrack, stopPlayer, togglePlay } from '../audioPlayer';

const awake = () => document.documentElement.dataset.bwKeepAwake === '1';
let el: HTMLMediaElement | null = null;
beforeEach(() => {
  el = null;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    el = this;
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => true);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  stopPlayer();
  vi.restoreAllMocks();
});

const startPlaying = async () => {
  await playTrack({ id: 's1', title: 'Harlem Nocturne' }, 'https://files.example/a.mp3');
  el!.dispatchEvent(new Event('playing'));
};

describe('the screen while a recording plays', () => {
  it('stays on while it plays and may sleep again once paused', async () => {
    expect(awake()).toBe(false);
    await startPlaying();
    expect(awake()).toBe(true);
    el!.dispatchEvent(new Event('pause'));
    expect(awake()).toBe(false);
  });

  it('may sleep again when the song ends', async () => {
    await startPlaying();
    el!.dispatchEvent(new Event('ended'));
    expect(awake()).toBe(false);
  });

  it('may sleep again when the player stops, and holds once across pause and play', async () => {
    await startPlaying();
    el!.dispatchEvent(new Event('playing'));
    expect(awake()).toBe(true);
    togglePlay();
    el!.dispatchEvent(new Event('playing'));
    stopPlayer();
    expect(awake()).toBe(false);
  });
});
