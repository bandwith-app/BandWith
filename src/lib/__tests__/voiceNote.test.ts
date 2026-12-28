import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifySongFile, prepareSongFile, songFileContentType, validateSongFile } from '../services/songFiles';
import { chatFileKind, chatFileMime } from '../chatFiles';
import { isOggOpus, mayBeOggOpus, needsRewrap, oggOpusToCaf } from '../oggOpus';

// Walk D1: a voice note from a chat (.opus: Opus in an Ogg file).

/** One Ogg page holding whole packets (no checksum: nothing here reads it). */
const page = (packets: number[][], granule: number): number[] => {
  const lacing = packets.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => Math.floor(n / 256 ** i) % 256);
  return [...'OggS'].map((c) => c.charCodeAt(0)).concat([0, 0], le(granule, 8), le(7, 4), le(0, 4), le(0, 4), [lacing.length], lacing, packets.flat());
};
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const HEAD = [...ascii('OpusHead'), 1, 1, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0];
/** 20 ms of Opus (config 9, one frame), 3 or 300 bytes. */
const packet = (n: number) => [9 << 3, ...Array(n - 1).fill(1)];
const note = new Uint8Array([...page([HEAD], 0), ...page([ascii('OpusTags')], 0), ...page([packet(3), packet(300)], 1920)]);
const file = (name: string, type: string, bytes: Uint8Array = note) => new File([bytes as BlobPart], name, { type });

describe('a voice note is taken like any recording', () => {
  it.each([
    ['PTT-20261227-WA0003.opus', 'audio/opus'],
    ['PTT-20261227-WA0003.opus', ''],
    ['PTT-20261227-WA0003.opus', 'application/octet-stream'],
    ['voice.ogg', 'application/ogg'],
  ])('%s typed "%s"', (name, type) => {
    const f = file(name, type);
    expect(classifySongFile(f)).toBe('audio');
    expect(songFileContentType(f)).toBe('audio/ogg');
    expect(validateSongFile(f)).toBeNull();
    expect(chatFileKind(type, name)).toBe('audio');
    expect(chatFileMime(type, name)).toBe('audio/ogg');
  });
  it('with no name to go by, its first bytes say what it is', async () => {
    const r = await prepareSongFile(file('document', ''));
    expect(r.error).toBeNull();
    expect(r.file?.name).toBe('document.ogg');
    expect(r.file?.type).toBe('audio/ogg');
  });
});

describe("on a device that can't play Ogg, the same sound is rewrapped", () => {
  afterEach(() => vi.restoreAllMocks());
  it('into CAF: every packet, its count and the length', () => {
    expect(isOggOpus(note)).toBe(true);
    const caf = oggOpusToCaf(note)!;
    const view = new DataView(caf.buffer);
    const text = String.fromCharCode(...caf);
    expect(text.startsWith('caff')).toBe(true);
    const at = (chunk: string) => text.indexOf(chunk) + 12;
    expect(view.getUint32(at('desc') + 20)).toBe(960);
    const pakt = at('pakt');
    expect(view.getUint32(pakt + 4)).toBe(2); // packets
    expect(view.getUint32(pakt + 12)).toBe(1920 - 312); // samples heard
    expect(view.getUint32(pakt + 16)).toBe(312);
    expect([...caf.subarray(pakt + 24, pakt + 27)]).toEqual([3, 0x82, 44]); // 3 and 300 bytes
    expect([...caf.subarray(at('data') + 4)]).toEqual([...packet(3), ...packet(300)]);
  });
  it('leaves anything else alone', () => {
    expect(oggOpusToCaf(new Uint8Array(64))).toBeNull();
    expect(mayBeOggOpus('sb://song-files/b/audio/x-note.opus')).toBe(true);
    expect(mayBeOggOpus('https://example.com/take.mp3')).toBe(false);
  });
  it('only where the device says it cannot play it', () => {
    const says = (answer: CanPlayTypeResult) => vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue(answer);
    says('probably');
    expect(needsRewrap()).toBe(false);
    says('');
    expect(needsRewrap()).toBe(true);
  });
});
