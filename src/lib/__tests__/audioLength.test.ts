/** How long a recording is, read without decoding it; and its first minutes cut from it (synthetic files only). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cutStart, decodeWithin, endsEarly, LONG_S, secondsOf, START_S } from '../audioLength';

const text = (at: Uint8Array, i: number, s: string) => [...s].forEach((c, k) => (at[i + k] = c.charCodeAt(0)));

/** MP3 frames, silent: MPEG 1 layer 3 at 44.1 kHz (26.1 ms each); with the header players read the length from when `told`. */
function mp3(seconds: number, { kbps = 128, told = null as number | null, id3 = 0, junk = 0 } = {}): ArrayBuffer {
  const row = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320].indexOf(kbps) + 1;
  const len = Math.floor((144 * kbps * 1000) / 44100);
  const n = Math.round((seconds * 44100) / 1152) + (told == null ? 0 : 1);
  const out = new Uint8Array(id3 + n * len + junk);
  if (id3) {
    text(out, 0, 'ID3');
    const size = id3 - 10;
    out.set([4, 0, 0, (size >> 21) & 127, (size >> 14) & 127, (size >> 7) & 127, size & 127], 3);
    out.fill(0xff, 10, id3); // A picture in it, full of what looks like a frame.
  }
  for (let i = 0; i < n; i++) out.set([0xff, 0xfb, row << 4, 0x00], id3 + i * len);
  if (told != null) {
    text(out, id3 + 36, 'Xing');
    new DataView(out.buffer).setUint32(id3 + 40, 3);
    new DataView(out.buffer).setUint32(id3 + 44, told);
    new DataView(out.buffer).setUint32(id3 + 48, n * len);
  }
  return out.buffer;
}
function wav(seconds: number, rate = 8000): ArrayBuffer {
  const size = seconds * rate * 2;
  const out = new Uint8Array(44 + size);
  const v = new DataView(out.buffer);
  text(out, 0, 'RIFF');
  v.setUint32(4, 36 + size, true);
  text(out, 8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(out, 36, 'data');
  v.setUint32(40, size, true);
  return out.buffer;
}
/** An M4A with its length written where it is (`mvhd`), after the sound, as a phone's voice memo has it. */
function m4a(seconds: number, sound = 1000): ArrayBuffer {
  const out = new Uint8Array(16 + 8 + sound + 8 + 108);
  const v = new DataView(out.buffer);
  v.setUint32(0, 16);
  text(out, 4, 'ftypM4A ');
  v.setUint32(16, 8 + sound);
  text(out, 20, 'mdat');
  const moov = 24 + sound;
  v.setUint32(moov, 116);
  text(out, moov + 4, 'moov');
  v.setUint32(moov + 8, 108);
  text(out, moov + 12, 'mvhd');
  v.setUint32(moov + 28, 1000);
  v.setUint32(moov + 32, seconds * 1000);
  return out.buffer;
}

afterEach(() => void vi.unstubAllGlobals());

describe('how long it is', () => {
  it('an MP3, by its frames, whatever comes before them and whatever its header says', async () => {
    expect(await secondsOf(mp3(200))).toBeCloseTo(200, 0);
    expect(await secondsOf(mp3(54 * 60, { id3: 5000, kbps: 32 }))).toBeCloseTo(3240, 0);
    expect(await secondsOf(mp3(200, { told: 7, junk: 300 }))).toBeCloseTo(200, 0);
  });
  it('a WAV and an M4A, by what they say', async () => {
    expect(await secondsOf(wav(20))).toBe(20);
    expect(await secondsOf(m4a(3240))).toBe(3240);
  });
  it('anything else: not known', async () => {
    expect(await secondsOf(new ArrayBuffer(3))).toBeNull();
    expect(await secondsOf(new Uint8Array(5000).buffer)).toBeNull();
  });
});

describe('its first minutes', () => {
  it('an MP3 cut between two frames, and its header says how many are left', async () => {
    const cut = cutStart(mp3(1200, { told: 45_938, id3: 5000, kbps: 32 }), 600)!;
    expect(await secondsOf(cut)).toBeCloseTo(600, 0);
    const len = Math.floor((144 * 32000) / 44100);
    expect((cut.byteLength - 5000) % len).toBe(0);
    expect(new DataView(cut).getUint32(5000 + 44)).toBe((cut.byteLength - 5000) / len - 1);
    expect(new DataView(cut).getUint32(5000 + 48)).toBe(cut.byteLength - 5000);
  });
  it('its checksum is right again, or Safari ignores the header and the sound comes 13 ms late', () => {
    const crc = (b: Uint8Array) => b.reduce((c, x) => Array.from({ length: 8 }).reduce((k: number) => (k & 1 ? (k >> 1) ^ 0xa001 : k >> 1), c ^ x) as number, 0);
    const file = mp3(1200, { told: 45_938 });
    new DataView(file).setUint16(190, crc(new Uint8Array(file, 0, 190)));
    const cut = cutStart(file, 60)!;
    expect(new DataView(cut).getUint16(190)).toBe(crc(new Uint8Array(cut, 0, 190)));
    expect(new DataView(cut).getUint16(190)).not.toBe(new DataView(file).getUint16(190));
  });
  it('a WAV that says how long it is now', async () => {
    const cut = cutStart(wav(60), 10)!;
    expect(cut.byteLength).toBe(44 + 160_000);
    expect(await secondsOf(cut)).toBe(10);
  });
  it('an M4A can’t be cut', () => expect(cutStart(m4a(3240), 600)).toBeNull());
});

describe('decoding no more than a phone can hold', () => {
  const decoded: number[] = [];
  const phone = () => {
    decoded.length = 0;
    vi.stubGlobal('OfflineAudioContext', class {
      constructor(_c: number, _n: number, readonly rate: number) {}
      decodeAudioData = async (data: ArrayBuffer) => (decoded.push(data.byteLength), { length: 2, numberOfChannels: 1, sampleRate: this.rate, getChannelData: () => new Float32Array(2) });
    });
  };
  it('a song: whole', async () => {
    phone();
    const file = mp3(LONG_S - 60, { kbps: 32 });
    expect(await decodeWithin(file, 22050)).toMatchObject({ long: false, sound: { sampleRate: 22050 } });
    expect(decoded).toEqual([file.byteLength]);
  });
  it('a rehearsal of 54 minutes: only its start, and nothing at all when only the whole is wanted', async () => {
    phone();
    const file = mp3(54 * 60, { kbps: 32 });
    expect(await decodeWithin(file, 22050, { whole: true })).toEqual({ sound: null, long: true, startOnly: true });
    expect(decoded).toEqual([]);
    expect(await decodeWithin(file, 22050)).toMatchObject({ long: true, sound: { sampleRate: 22050 } });
    expect(decoded).toHaveLength(1);
    expect(decoded[0] / file.byteLength).toBeCloseTo(START_S / 3240, 2);
  });
  it('an M4A of 54 minutes, or a big file nobody here can say the length of: never', async () => {
    phone();
    expect(await decodeWithin(m4a(3240), 22050)).toEqual({ sound: null, long: true, startOnly: false });
    vi.stubGlobal('URL', { createObjectURL: undefined }); // No player here to ask.
    expect(await decodeWithin(new ArrayBuffer(12 * 1024 * 1024), 22050)).toEqual({ sound: null, long: false, startOnly: false });
    expect(decoded).toEqual([]);
  });
});

describe('a file that was cut says more than it holds', () => {
  const cut = (d: ArrayBuffer) => d.slice(0, d.byteLength / 2);
  it('a WAV, an MP3 with the encoder’s header, an M4A', () => {
    for (const whole of [wav(20), mp3(20, { told: 766 }), m4a(20)]) {
      expect(endsEarly(whole)).toBe(false);
      expect(endsEarly(cut(whole))).toBe(true);
    }
  });
  it('a file that says nothing of it, or is no recording: not known, so no', () => {
    expect(endsEarly(new ArrayBuffer(0))).toBe(false);
    expect(endsEarly(new Uint8Array(500).fill(7).buffer)).toBe(false);
  });
});
