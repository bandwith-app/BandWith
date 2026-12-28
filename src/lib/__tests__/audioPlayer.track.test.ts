import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Track: a file that has to be made (another key, or the click on the right) and can't be.
const m = vi.hoisted(() => ({ make: vi.fn(async (): Promise<string> => Promise.reject(new Error('no'))) }));
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async () => 'https://files.example/base.mp3', playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));
vi.mock('../track/mix', () => ({ mixedUrl: m.make }));
vi.mock('../tempoFinder/listen', () => ({ soundBytes: async () => new ArrayBuffer(0) }));

import { renderHook } from '@testing-library/react';
import { playTrack, stopPlayer, usePlayer } from '../audioPlayer';
import { setPlaying } from '../track/playing';

const REF = 'sb://song-files/base.mp3';
beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => true);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  setPlaying(REF, { shift: 2, split: false, meter: { time: '4/4' }, plan: { key: 'A', track: 1, click: 1 } } as never);
});
afterEach(() => {
  setPlaying(REF, null);
  stopPlayer();
  vi.restoreAllMocks();
});

describe('a file in another key that can’t be made', () => {
  it('never plays as it is by itself: it says so, and plays it only when asked', async () => {
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    const player = () => renderHook(() => usePlayer()).result.current;
    expect(player()).toMatchObject({ status: 'error', other: { label: 'Play in A' } });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    player().other!.play();
    await vi.waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(player().status).not.toBe('error');
  });
});
