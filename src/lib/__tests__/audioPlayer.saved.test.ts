import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Partner, 12-11: offline the player said "This recording's link isn't
// valid." without looking at the copy saved on the device.
const m = vi.hoisted(() => ({ saved: null as string | null, resolve: vi.fn(async () => 'https://files.example/a.mp3' as string | null) }));
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => m.saved }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: m.resolve, playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));

import { renderHook } from '@testing-library/react';
import { playTrack, stopPlayer, usePlayer } from '../audioPlayer';

const track = { id: 's1', title: 'Harlem Nocturne' };
let src: string[] = [];
let online = true;
beforeEach(() => {
  src = [];
  online = true;
  m.saved = null;
  m.resolve.mockClear();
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

  it('lets go of a saved copy read from the browser storage when it stops', async () => {
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { revokeObjectURL: revoke }));
    m.saved = 'blob:abc';
    await playTrack(track, 'x');
    stopPlayer();
    expect(revoke).toHaveBeenCalledWith('blob:abc');
  });
});
