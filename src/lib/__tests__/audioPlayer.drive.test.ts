import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Owner 12-02 (iPad): a Mirage medley's Google Drive recording, shared with
// "Anyone with the link", wouldn't play in the mini player. Drive answers 403
// to any <audio>/<video> request from another site (Sec-Fetch-Site:
// cross-site, no-cors), so no app page can stream it; fetch() is refused too
// (no CORS). Stage plays the same songs because it downloads them natively.
// The native app now does the same here: download, then play the copy.

const native = vi.hoisted(() => ({ on: true }));
// The player's own <audio> listeners, to fire its error event (Drive's 403).
const heard = vi.hoisted(() => {
  const h: Record<string, () => void> = {};
  const add = HTMLMediaElement.prototype.addEventListener;
  HTMLMediaElement.prototype.addEventListener = function (this: HTMLMediaElement, type: string, fn: unknown, o?: unknown) {
    if (typeof fn === 'function') h[type] = fn as () => void;
    return add.call(this, type, fn as EventListener, o as AddEventListenerOptions);
  } as typeof HTMLMediaElement.prototype.addEventListener;
  return h;
});
const ft = vi.hoisted(() => ({
  downloadFile: vi.fn(async (_o: { url: string; path: string }) => ({})),
}));
const files = vi.hoisted(() => ({ head: 'SUQzAwAAAAAARFRJVDIAAA==' /* "ID3…" */ }));
const fsm = vi.hoisted(() => ({
  mkdir: vi.fn(async () => ({})),
  getUri: vi.fn(async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` })),
  readFile: vi.fn(async () => ({ data: files.head })),
  deleteFile: vi.fn(async () => ({})),
  stat: vi.fn(async () => ({ size: 4_000_000 })),
  rename: vi.fn(async () => undefined),
  rmdir: vi.fn(async () => undefined),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.on,
    getPlatform: () => (native.on ? 'ios' : 'web'),
    convertFileSrc: (uri: string) => uri.replace('file://', 'capacitor://localhost/_capacitor_file_'),
  },
}));
vi.mock('@capacitor/file-transfer', () => ({ FileTransfer: ft }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: fsm, Directory: { Cache: 'CACHE' } }));
vi.mock('@/lib/services/songFiles', async (orig) => {
  const real = await orig<typeof import('@/lib/services/songFiles')>();
  return { ...real, resolveSongFileUrl: vi.fn(async (ref: string) => ref) };
});

import { playTrack, stopPlayer, usePlayer } from '../audioPlayer';
import { renderHook } from '@testing-library/react';

const DRIVE = 'https://drive.google.com/file/d/1uTwikmaGFomAQeIqU3HxPYYmIdU-o-9j/view';
const DIRECT = 'https://drive.usercontent.google.com/download?id=1uTwikmaGFomAQeIqU3HxPYYmIdU-o-9j&export=download';
const track = { id: 'eaf4fd9b', title: 'My First, My Last / Mandolay' };

let src: string[] = [];
beforeEach(() => {
  src = [];
  native.on = true;
  files.head = 'SUQzAwAAAAAARFRJVDIAAA==';
  vi.clearAllMocks();
  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    configurable: true,
    get() {
      return src[src.length - 1] ?? '';
    },
    set(v: string) {
      src.push(v);
    },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => stopPlayer());

describe('an M4A from Drive on an iPhone or iPad (Gianluca, 12-29)', () => {
  it('plays with its type said, and is let go with the song', async () => {
    const m4a = Uint8Array.from({ length: 32 }, (_, i) => 'ftypM4A '.charCodeAt(i - 4) || 0);
    files.head = btoa(String.fromCharCode(...m4a.slice(0, 16)));
    vi.stubGlobal('fetch', vi.fn(async () => ({ arrayBuffer: async () => m4a.slice().buffer })));
    const [make, drop] = [URL.createObjectURL, URL.revokeObjectURL];
    URL.createObjectURL = vi.fn(() => 'blob:m4a');
    const gone = (URL.revokeObjectURL = vi.fn());
    try {
      await playTrack(track, DRIVE);
      expect(src[src.length - 1]).toBe('blob:m4a');
      stopPlayer();
      expect(gone).toHaveBeenCalledWith('blob:m4a');
    } finally {
      Object.assign(URL, { createObjectURL: make, revokeObjectURL: drop });
      vi.unstubAllGlobals();
    }
  });
});

const state = () => renderHook(() => usePlayer()).result.current;

describe('mini player and Google Drive links', () => {
  it('native app: downloads the Drive file and plays the copy, never streams Drive', async () => {
    await playTrack(track, DRIVE);
    expect(ft.downloadFile).toHaveBeenCalledWith(expect.objectContaining({ url: DIRECT }));
    expect(src).toHaveLength(1);
    expect(src[0]).toMatch(/^capacitor:\/\/localhost\/_capacitor_file_\/cache\/bw-player\//);
    expect(src[0]).not.toContain('google.com');
    expect(state().sourceUrl).toBe(DRIVE);
  });

  it('the copy goes when the player stops, and when the next song starts', async () => {
    await playTrack(track, DRIVE);
    stopPlayer();
    await vi.waitFor(() => expect(fsm.deleteFile).toHaveBeenCalledTimes(1));
    await playTrack(track, DRIVE);
    await playTrack({ id: 'x', title: 'Other' }, 'https://drive.google.com/file/d/2abcdefghijklmnop/view');
    await vi.waitFor(() => expect(fsm.deleteFile).toHaveBeenCalledTimes(2));
  });

  it('a private or deleted Drive file (Drive answers 403/404) says how to share it', async () => {
    ft.downloadFile.mockRejectedValueOnce(Object.assign(new Error('HTTP 403'), { httpStatus: 403 }));
    await playTrack(track, DRIVE);
    expect(state().status).toBe('error');
    expect(state().error).toMatch(/Anyone with the link/);
    expect(src).toHaveLength(0);
  });

  it('gate 12-03: the plugin\'s real error (the status in data.httpStatus) also says how to share it', async () => {
    ft.downloadFile.mockRejectedValueOnce(Object.assign(new Error('HTTP error: 404'), { code: 'OS-PLUG-FLTR-0010', data: { httpStatus: 404 } }));
    await playTrack(track, DRIVE);
    expect(state().status).toBe('error');
    expect(state().error).toMatch(/Anyone with the link/);
  });

  it('a Drive page instead of audio (a folder, a doc) is an error, not a silent player', async () => {
    files.head = btoa('<!DOCTYPE html><h');
    await playTrack(track, DRIVE);
    expect(state().status).toBe('error');
    expect(src).toHaveLength(0);
  });

  it('band files and other links still stream as before', async () => {
    await playTrack(track, 'https://example.com/take.mp3');
    expect(ft.downloadFile).not.toHaveBeenCalled();
    expect(src).toEqual(['https://example.com/take.mp3']);
  });

  it('web: Drive refuses to stream to any site, and the message says so (no "share it" advice)', async () => {
    native.on = false;
    await playTrack(track, DRIVE);
    expect(ft.downloadFile).not.toHaveBeenCalled();
    heard.error();
    await vi.waitFor(() => expect(state().error).toMatch(/Google Drive doesn't let/));
    expect(state().error).not.toMatch(/Anyone with the link/);
  });

  it('review M6: a OneDrive link that does not play says how to share it, not a generic error', async () => {
    native.on = false;
    await playTrack(track, 'https://1drv.ms/u/s!AbCdEf');
    heard.error();
    await vi.waitFor(() => expect(state().error).toMatch(/OneDrive/));
    expect(state().error).toMatch(/Anyone with the link/);
  });
});
