import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Codex 12-18 round 2 (#2): a song's recording replaced while the old one is
// still in the player, and the new one can't be loaded. Play must not bring
// the old file back (Practice would follow it as the new one).
const m = vi.hoisted(() => ({ resolve: vi.fn(async (_ref: string) => 'https://files.example/old.mp3' as string | null) }));
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: m.resolve, playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));

import { renderHook } from '@testing-library/react';
import { pausePlayer, playTrack, stopPlayer, togglePlay, usePlayer } from '../audioPlayer';

const track = { id: 's1', title: 'Ferry Lights' };
let play: ReturnType<typeof vi.spyOn>;
let paused = true;
beforeEach(() => {
  paused = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => true);
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {
    paused = false;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    paused = true;
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  stopPlayer();
  vi.restoreAllMocks();
});

describe('a recording replaced while the old one is loaded', () => {
  it('the new one failing: the player shows the error, the old file is gone, Play does nothing', async () => {
    await playTrack(track, 'sb://song-files/old.mp3');
    expect(renderHook(() => usePlayer()).result.current.ref).toBe('sb://song-files/old.mp3');
    m.resolve.mockResolvedValueOnce(null);
    await playTrack(track, 'sb://song-files/new.mp3');
    const p = renderHook(() => usePlayer()).result.current;
    expect(p).toMatchObject({ status: 'error', ref: 'sb://song-files/new.mp3' });
    const audio = (HTMLMediaElement.prototype.play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts[0];
    expect(audio.getAttribute('src')).toBeNull();
    play.mockClear();
    togglePlay();
    expect(play).not.toHaveBeenCalled();
  });
});

// Codex 12-18 round 3 (#5): Practice at a song's BPM, started while another song's recording plays.
describe('pausePlayer: another song starts at its own BPM', () => {
  it('a recording playing is paused, and stays in the mini player', async () => {
    await playTrack(track, 'sb://song-files/old.mp3');
    const audio = (HTMLMediaElement.prototype.play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts[0];
    audio.dispatchEvent(new Event('playing'));
    expect(renderHook(() => usePlayer()).result.current.status).toBe('playing');
    pausePlayer();
    expect(paused).toBe(true);
    expect(renderHook(() => usePlayer()).result.current).toMatchObject({ status: 'paused', track });
  });

  it('a recording still loading never starts', async () => {
    let done: (u: string) => void = () => {};
    m.resolve.mockImplementationOnce(() => new Promise<string>((r) => (done = r)));
    const loading = playTrack(track, 'sb://song-files/old.mp3');
    await Promise.resolve();
    expect(renderHook(() => usePlayer()).result.current.status).toBe('loading');
    pausePlayer();
    done('https://files.example/old.mp3');
    await loading;
    expect(play).not.toHaveBeenCalled();
    expect(renderHook(() => usePlayer()).result.current.status).not.toBe('playing');
  });

  it('nothing loaded: nothing happens', () => {
    pausePlayer();
    expect(renderHook(() => usePlayer()).result.current.status).toBe('idle');
  });
});

// Walk 11 M4: a recording that lasts no time played nothing and said nothing.
describe('a recording of 0 seconds', () => {
  it('Play says there is nothing to hear in it, and there is no link to open', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockImplementation(() => 0);
    await playTrack(track, 'sb://song-files/old.mp3');
    const audio = (HTMLMediaElement.prototype.play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts[0];
    audio.dispatchEvent(new Event('durationchange'));
    audio.dispatchEvent(new Event('ended'));
    expect(renderHook(() => usePlayer()).result.current).toMatchObject({ status: 'error', error: 'There is nothing to hear in this recording.', sourceUrl: null });
  });

  // Walk 11: "Open the link" was offered under an uploaded file, which has none.
  it('an uploaded file that cannot play offers no link; a link does', async () => {
    await playTrack(track, 'sb://song-files/old.mp3');
    expect(renderHook(() => usePlayer()).result.current.sourceUrl).toBeNull();
    await playTrack(track, 'https://files.example/theirs.mp3');
    expect(renderHook(() => usePlayer()).result.current.sourceUrl).toBe('https://files.example/old.mp3');
  });
});
