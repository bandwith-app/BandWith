import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Partner, 12-11: offline the player said "This recording's link isn't
// valid." without looking at the copy saved on the device.
const m = vi.hoisted(() => ({ saved: null as string | null, cut: null as string | null, earlier: null as string | null, newer: false, asked: [] as unknown[][], resolve: vi.fn(async () => 'https://files.example/a.mp3' as string | null) }));
vi.mock('../regiaAudio', () => ({
  // A cut one only when the link failed.
  savedAudioUrl: async (_ref: string, linkFailed?: boolean) => m.saved ?? (linkFailed ? m.cut : null),
  standInAudio: async (...a: unknown[]) => (m.asked.push(a), m.earlier ? { url: m.earlier, previous: !m.newer } : null),
}));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: m.resolve, playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));

import { renderHook } from '@testing-library/react';
import { holdPlayer, playTrack, retryPlayer, stopPlayer, togglePlay, usePlayer } from '../audioPlayer';

const track = { id: 's1', title: 'Harlem Nocturne' };
let src: string[] = [];
let online = true;
beforeEach(() => {
  src = [];
  online = true;
  Object.assign(m, { saved: null, cut: null, earlier: null, newer: false, asked: [] });
  m.resolve.mockReset().mockResolvedValue('https://files.example/a.mp3');
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  Object.defineProperty(HTMLMediaElement.prototype, 'src', { configurable: true, get: () => src[src.length - 1] ?? '', set: (v: string) => void src.push(v) });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  stopPlayer();
  vi.restoreAllMocks();
});

describe('the player and the recordings saved on this device', () => {
  it('plays the saved copy, without asking the network', async () => {
    online = false;
    m.saved = 'capacitor://localhost/_capacitor_file_/x';
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(src).toEqual([m.saved]);
    expect(m.resolve).not.toHaveBeenCalled();
    expect(renderHook(() => usePlayer()).result.current.status).not.toBe('error');
  });

  it('offline and not saved: says that, not that the link is wrong', async () => {
    online = false;
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(renderHook(() => usePlayer()).result.current.error).toMatch(/isn't saved on this device/);
  });

  it('online and not saved: streamed as before', async () => {
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(src).toEqual(['https://files.example/a.mp3']);
  });

  it('its copy here is cut and the link fails: what there is of it plays, not silence', async () => {
    m.cut = 'capacitor://localhost/_capacitor_file_/half';
    m.resolve.mockResolvedValueOnce(null);
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(src).toEqual([m.cut]);
    expect(renderHook(() => usePlayer()).result.current.status).not.toBe('error');
  });

  const player = () => renderHook(() => usePlayer()).result.current;
  const el = () => (HTMLMediaElement.prototype.play as unknown as { mock: { contexts: HTMLMediaElement[] } }).mock.contexts[0];
  it('a weak signal, no answer for the link: the recording before it plays, asked for by this song', async () => {
    m.earlier = 'capacitor://localhost/_capacitor_file_/before';
    m.resolve.mockResolvedValueOnce(null);
    await playTrack(track, 'sb://song-files/x.mp3', 12);
    expect(src).toEqual([m.earlier]);
    expect(m.asked[m.asked.length - 1]).toEqual(['sb://song-files/x.mp3', 's1']);
    expect(player()).toMatchObject({ status: 'loading', previous: 'refused' });
  });
  it('the link is there and nothing comes down from it: the same, once', async () => {
    m.earlier = 'capacitor://localhost/_capacitor_file_/before';
    await playTrack(track, 'sb://song-files/x.mp3', 12);
    el().dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(src).toEqual(['https://files.example/a.mp3', m.earlier]));
    expect(player()).toMatchObject({ error: null, previous: 'refused' });
    el().dispatchEvent(new Event('error')); // that one can't play either
    await vi.waitFor(() => expect(player()).toMatchObject({ status: 'error', previous: null }));
    expect(src).toHaveLength(2);
  });
  it('nothing comes down and there is none before it: the error, as always', async () => {
    await playTrack(track, 'sb://song-files/x.mp3');
    el().dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(player().error).toMatch(/Can't play this recording here/));
    expect(src).toHaveLength(1);
  });

  it('no internet: the one before it plays, and it says so', async () => {
    online = false;
    m.earlier = 'blob:before';
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(src).toEqual([m.earlier]);
    expect(player()).toMatchObject({ error: null, previous: 'offline' });
    m.earlier = null;
    await playTrack({ id: 's2', title: 'Slow Ferry' }, 'sb://song-files/y.mp3');
    expect(player().previous).toBeNull();
  });
  it('the one here is newer than the one asked for: it is the recording, nothing to say', async () => {
    online = false;
    Object.assign(m, { earlier: 'blob:after', newer: true });
    await playTrack(track, 'sb://song-files/x.mp3');
    expect(src).toEqual(['blob:after']);
    expect(player().previous).toBeNull();
  });

  // One bar of signal: no answer at all, not even an error.
  describe('a link that hangs', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => {
      stopPlayer();
      vi.useRealTimers();
    });
    const late = () => {
      let answer!: (v: string | null) => void;
      m.resolve.mockReturnValueOnce(new Promise<string | null>((r) => (answer = r)));
      return (v: string | null) => answer(v);
    };
    it('4 seconds in all, address and first sound: then the one before it, said why; the late answer changes nothing', async () => {
      m.earlier = 'blob:before';
      const answer = late();
      void playTrack(track, 'sb://song-files/x.mp3', 12);
      await vi.advanceTimersByTimeAsync(3900);
      expect(src).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(src).toEqual(['blob:before']);
      expect(player()).toMatchObject({ previous: 'slow', error: null, position: 12 });
      answer('https://files.example/a.mp3');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(src).toEqual(['blob:before']);
      expect(player()).toMatchObject({ previous: 'slow', error: null });
    });
    it('the address came, the sound did not: still 4 seconds in all', async () => {
      m.earlier = 'blob:before';
      const answer = late();
      void playTrack(track, 'sb://song-files/x.mp3');
      await vi.advanceTimersByTimeAsync(3000);
      answer('https://files.example/a.mp3');
      await vi.advanceTimersByTimeAsync(900);
      expect(src).toEqual(['https://files.example/a.mp3']);
      await vi.advanceTimersByTimeAsync(200);
      expect(src).toEqual(['https://files.example/a.mp3', 'blob:before']);
    });
    it('it can play in time: the new one goes on, however long it takes from there', async () => {
      m.earlier = 'blob:before';
      await playTrack(track, 'sb://song-files/x.mp3');
      await vi.advanceTimersByTimeAsync(2000);
      el().dispatchEvent(new Event('canplay'));
      await vi.advanceTimersByTimeAsync(30_000);
      expect(src).toEqual(['https://files.example/a.mp3']);
      expect(player()).toMatchObject({ previous: null, error: null });
    });
    it('none before it: after 10 seconds it says so, and Try again starts over', async () => {
      const answer = late();
      void playTrack(track, 'sb://song-files/x.mp3', 7);
      await vi.advanceTimersByTimeAsync(9900);
      expect(player().status).toBe('loading');
      await vi.advanceTimersByTimeAsync(200);
      expect(player()).toMatchObject({ status: 'error', error: expect.stringMatching(/isn’t loading/), retry: true, sourceUrl: null });
      answer('https://files.example/late.mp3');
      await vi.advanceTimersByTimeAsync(100);
      expect(src).toEqual([]);
      expect(player().status).toBe('error');
      retryPlayer();
      await vi.advanceTimersByTimeAsync(10);
      expect(player()).toMatchObject({ status: 'loading', retry: false, error: null, position: 7 });
      expect(src).toEqual(['https://files.example/a.mp3']);
    });
    it('slow but coming: not said to be stuck', async () => {
      await playTrack(track, 'sb://song-files/x.mp3');
      for (let i = 0; i < 4; i++) {
        await vi.advanceTimersByTimeAsync(6000);
        el().dispatchEvent(new Event('progress'));
      }
      expect(player().status).toBe('loading');
      await vi.advanceTimersByTimeAsync(10_100);
      expect(player().status).toBe('error');
    });
    it('held for its count-in: the one before it waits too, and plays when it is told to', async () => {
      m.earlier = 'blob:before';
      late();
      void playTrack(track, 'sb://song-files/x.mp3');
      holdPlayer();
      await vi.advanceTimersByTimeAsync(4100);
      expect(src).toEqual(['blob:before']);
      const play = HTMLMediaElement.prototype.play as unknown as { mock: { calls: unknown[] } };
      expect(play.mock.calls).toHaveLength(0);
      togglePlay();
      expect(play.mock.calls).toHaveLength(1);
    });
    it('told to play twice before its sound is here: it plays; once it plays, it pauses', async () => {
      let paused = true;
      vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
      vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => void (paused = false));
      const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => void (paused = true));
      const track1 = playTrack(track, 'sb://song-files/x.mp3');
      togglePlay(); // its link isn't even known
      holdPlayer();
      await track1;
      pause.mockClear();
      togglePlay();
      expect(player().status).toBe('loading');
      togglePlay();
      expect(pause).not.toHaveBeenCalled();
      expect(paused).toBe(false);
      el().dispatchEvent(new Event('playing'));
      togglePlay();
      expect(paused).toBe(true);
    });
    it('another song, or none, by then: nothing of the first one starts', async () => {
      m.earlier = 'blob:before';
      late();
      void playTrack(track, 'sb://song-files/x.mp3');
      stopPlayer();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(src).toEqual([]);
      expect(player().status).toBe('idle');
    });
  });

  it('lets go of a saved copy read from the browser storage when it stops', async () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { revokeObjectURL: revoke }));
    m.saved = 'blob:abc';
    await playTrack(track, 'x');
    stopPlayer();
    expect(revoke).toHaveBeenCalledWith('blob:abc');
  });
});
