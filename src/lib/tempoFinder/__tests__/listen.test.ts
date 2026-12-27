import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const files = vi.hoisted(() => ({ saved: null as string | null, cut: null as string | null, signed: 'https://files.test/a.mp3' as string | null }));
vi.mock('../../regiaAudio', () => ({ savedAudioUrl: async (_ref: string, linkFailed?: boolean) => files.saved ?? (linkFailed ? files.cut : null) }));
vi.mock('../../services/songFiles', () => ({ isStoredSongFile: (r: string) => r.startsWith('sb://'), resolveSongFileUrl: async () => files.signed }));

import { findIn, forListening, openSound, playableUrl, soundBytes, whyNot } from '../listen';
import { LISTEN_RATE } from '../hear';
import { Tape } from '../synth.testkit';
import { tempoLines } from '../../songClock';

const REF = 'sb://song-files/b/a.mp3';
const why = (p: Promise<unknown>) => p.then(() => 'opened', whyNot);
const line = (on: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  files.saved = null;
  files.cut = null;
  files.signed = 'https://files.test/a.mp3';
  line(true);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('opening a song’s recording', () => {
  it('a link can’t be listened to', async () => expect(await why(soundBytes('https://youtu.be/x'))).toBe('link'));

  it('the copy on this device is used, also offline', async () => {
    files.saved = 'capacitor://localhost/a.mp3';
    line(false);
    const get = vi.fn(async (_url: string) => new Response(new Uint8Array(3)));
    vi.stubGlobal('fetch', get);
    expect((await soundBytes(REF)).byteLength).toBe(3);
    expect(get).toHaveBeenCalledWith(files.saved);
  });

  it('offline with no copy: it says so, not "no beat"', async () => {
    line(false);
    expect(await why(soundBytes(REF))).toBe('offline');
  });

  it('a refused file is not taken for music', async () => {
    vi.stubGlobal('fetch', async () => new Response('denied', { status: 403 }));
    expect(await why(soundBytes(REF))).toBe('gone');
    files.signed = null;
    expect(await why(soundBytes(REF))).toBe('gone');
  });

  it('the link fails and the copy here is cut: what there is of it, not "gone"', async () => {
    files.cut = 'capacitor://localhost/half.mp3';
    vi.stubGlobal('fetch', async (url: string) => new Response(new Uint8Array(url === files.cut ? 3 : 5)));
    // The link answers: all of it.
    expect((await soundBytes(REF)).byteLength).toBe(5);
    expect(await playableUrl(REF)).toBe(files.signed);
    files.signed = null;
    expect((await soundBytes(REF)).byteLength).toBe(3);
    expect(await playableUrl(REF)).toBe(files.cut);
  });

  it('a kind of file this device can’t play', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(3)));
    vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = async () => Promise.reject(new Error('no')); });
    expect(await why(openSound(REF))).toBe('unreadable');
  });
});

describe('decoding for a phone', () => {
  it('asks the platform for a low rate at once, never the whole file at full rate', async () => {
    const rates: number[] = [];
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(3)));
    vi.stubGlobal('OfflineAudioContext', class {
      constructor(_c: number, _n: number, readonly rate: number) {
        rates.push(rate);
      }
      decodeAudioData = async () => ({ length: 2, numberOfChannels: 1, sampleRate: this.rate, getChannelData: () => new Float32Array(2) });
    });
    expect((await openSound(REF)).sampleRate).toBe(22050);
    expect(rates).toEqual([22050]);
  });
});

describe('finding without a worker', () => {
  it('goes a little at a time and can be stopped', async () => {
    const t = new Tape(40);
    t.play(0.2, { bpm: 120, bars: 19 });
    const parts: number[] = [];
    const found = await findIn({ samples: t.x, sampleRate: LISTEN_RATE }, { onPart: (p) => parts.push(p) });
    expect(Math.round(found!.bpm)).toBe(120);
    expect(parts.length).toBeGreaterThan(4);
    const stop = new AbortController();
    const again = findIn({ samples: t.x, sampleRate: LISTEN_RATE }, { signal: stop.signal });
    stop.abort();
    await expect(again).rejects.toThrow('Stopped');
  });

  it('a song that changes a little is called by the tempo it starts with, as its first line', async () => {
    const t = new Tape(175);
    t.play(t.play(0.2, { bpm: 104, bars: 20 }), { bpm: 107, bars: 56 });
    const found = (await findIn({ samples: t.x, sampleRate: LISTEN_RATE }))!;
    expect(tempoLines(found.segments, found.bar1.ms).map((l) => l.bpm)).toEqual([104, 107]);
    expect(Math.round(found.bpm)).toBe(104);
    // What the finder is asked with again: its own count.
    expect(Math.round(found.heard!)).toBe(107);
  }, 60_000);

  it('halves the rate by averaging', () => expect(Array.from(forListening({ samples: Float32Array.of(1, 3, 5, 7), sampleRate: 22050 }).samples)).toEqual([2, 6]));
});

describe('a recording too long to be listened to whole', () => {
  /** An M4A of an hour, by what it says of itself. */
  const hour = () => {
    const b = new Uint8Array(140);
    const v = new DataView(b.buffer);
    const put = (at: number, size: number, name: string) => (v.setUint32(at, size), [...name].forEach((c, i) => (b[at + 4 + i] = c.charCodeAt(0))));
    put(0, 16, 'ftypM4A ');
    put(16, 124, 'moov');
    put(24, 108, 'mvhd');
    v.setUint32(44, 1);
    v.setUint32(48, 3600);
    return b;
  };
  it('says so and is not decoded', async () => {
    const decode = vi.fn();
    vi.stubGlobal('fetch', async () => new Response(hour()));
    vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = decode; });
    expect(await why(openSound(REF))).toBe('long');
    expect(decode).not.toHaveBeenCalled();
  });
});

