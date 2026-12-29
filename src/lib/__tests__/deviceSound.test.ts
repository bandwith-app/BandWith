import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Gianluca's iPad, 12-29: Kettle On (.m4a), saved on the device, said "Can't play this recording here.": iOS gets a file
// with no extension as a page, and refuses an M4A or an AAC (tried on a simulated iPad; MP3, WAV and FLAC play).
const device = vi.hoisted(() => ({ platform: 'ios' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => device.platform, convertFileSrc: (u: string) => u.replace('file://', 'capacitor://localhost/_capacitor_file_') },
}));
import { deviceSoundUrl, untoldType } from '../deviceSound';

const bytes = (text: string, from = 0) => Uint8Array.from({ length: 32 }, (_, i) => text.charCodeAt(i - from) || 0);
const M4A = bytes('ftypM4A ', 4);
const AAC = Uint8Array.from([0xff, 0xf1, 0x50, 0x80, ...new Array(28).fill(0)]);
const MP3 = Uint8Array.from([0xff, 0xfb, 0x90, 0x00, ...new Array(28).fill(0)]);
const AT = 'capacitor://localhost/_capacitor_file_/a/e43712';

let file = M4A;
let made: Blob[] = [];
beforeEach(() => {
  device.platform = 'ios';
  made = [];
  vi.stubGlobal('fetch', vi.fn(async (_u: string, o?: { headers?: { Range?: string } }) => ({ arrayBuffer: async () => (o?.headers?.Range ? file.slice(0, 16) : file).slice().buffer })));
  URL.createObjectURL = vi.fn((b: Blob) => (made.push(b), 'blob:its-type'));
});
afterEach(() => vi.unstubAllGlobals());

describe('a recording on the device, for a player', () => {
  it.each([['an M4A', M4A, 'audio/mp4'], ['an AAC', AAC, 'audio/aac']])('iOS: %s comes with its type, whole', async (_n, data, type) => {
    file = data;
    expect(await deviceSoundUrl('file:///a/e43712')).toBe('blob:its-type');
    expect(made[0].type).toBe(type);
    expect(made[0].size).toBe(32);
  });

  it('iOS: an MP3 plays from its file, read a little at a time', async () => {
    file = MP3;
    expect(await deviceSoundUrl('file:///a/e43712')).toBe(AT);
    expect(made).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('Android tells an M4A by itself: nothing is read', async () => {
    device.platform = 'android';
    expect(await deviceSoundUrl('file:///a/e43712')).toBe(AT);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('a file that can’t be read here is left to the player', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no')));
    expect(await deviceSoundUrl('file:///a/e43712')).toBe(AT);
  });

  it('what iOS recognizes by itself has nothing to be told', () => {
    for (const head of [bytes('ID3'), bytes('RIFF'), bytes('fLaC'), bytes('OggS'), MP3]) expect(untoldType(head)).toBeNull();
  });
});
