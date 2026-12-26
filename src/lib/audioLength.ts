/**
 * How long a recording is, read from the file without decoding it, and how much of it this device may decode:
 * decoded, 54 minutes of MP3 are 500 MB to 1 GB, and a phone closes the app. The file is never changed: what is cut
 * is a copy in memory.
 */
import { decodeMono, type MonoSound } from './audioDecode';

/** Longer than this, a recording is not decoded whole, s. */
export const LONG_S = 15 * 60;
/** What of it is listened to instead, from its start, s. Bar 1 can't be set further in than this. */
export const START_S = 10 * 60;
/** With no way to say how long it is, no more than this is decoded. */
const UNKNOWN_MAX_BYTES = 10 * 1024 * 1024;

const word = (b: Uint8Array, at: number, n = 4) => String.fromCharCode(...b.subarray(at, at + n));

// ── MP3: one frame after another, each saying how long it is ──

/** kbps, layer 3: MPEG 1, then MPEG 2 and 2.5. */
const KBPS = [
  [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];
const HZ = [44100, 48000, 32000];

interface Frame {
  size: number;
  seconds: number;
  /** What every frame of one file has the same. */
  kind: number;
  /** Where the encoder's own header is, in the first one. */
  side: number;
}

function frameAt(b: Uint8Array, at: number): Frame | null {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1] & 0xe6) !== 0xe2) return null; // Sync, layer 3.
  const version = (b[at + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const rate = b[at + 2] >> 4;
  const hz = (b[at + 2] >> 2) & 3;
  if (version === 1 || rate === 0 || rate === 15 || hz === 3) return null;
  const one = version === 3;
  const sampleRate = HZ[hz] / (one ? 1 : version === 2 ? 2 : 4);
  const mono = b[at + 3] >> 6 === 3;
  return {
    size: Math.floor(((one ? 144_000 : 72_000) * KBPS[one ? 0 : 1][rate - 1]) / sampleRate) + ((b[at + 2] >> 1) & 1),
    seconds: (one ? 1152 : 576) / sampleRate,
    kind: (version << 2) | hz,
    side: 4 + (one ? (mono ? 17 : 32) : mono ? 9 : 17),
  };
}

/** Where its first frame is; null: not an MP3. */
function mp3Start(b: Uint8Array): number | null {
  if (['RIFF', 'OggS', 'fLaC', 'FORM'].includes(word(b, 0)) || word(b, 4) === 'ftyp') return null;
  let at = 0;
  while (word(b, at, 3) === 'ID3') at += 10 + ((b[at + 6] << 21) | (b[at + 7] << 14) | (b[at + 8] << 7) | b[at + 9]) + (b[at + 5] & 0x10 ? 10 : 0);
  for (const end = Math.min(b.length, at + 65_536); at < end; at++) if (inARow(b, at)) return at;
  return null;
}

/** Three frames of a kind one after the other (or up to the end): not something that only looks like one. */
function inARow(b: Uint8Array, from: number): Frame | null {
  const first = frameAt(b, from);
  let at = from;
  for (let i = 0; first && i < 3 && at < b.length; i++) {
    const f = frameAt(b, at);
    if (f?.kind !== first.kind) return null;
    at += f.size;
  }
  return first;
}

/** Walks its frames as far as `limit` seconds: how long that was, how many, and where it stopped. */
function walkMp3(b: Uint8Array, start: number, limit = Infinity): { seconds: number; frames: number; end: number } {
  const head = tagAt(b, start);
  let at = start;
  let seconds = 0;
  let frames = 0;
  let end = start;
  const kind = frameAt(b, start)?.kind;
  if (head) at = end = start + frameAt(b, start)!.size; // The encoder's own: no sound in it.
  while (at < b.length && seconds < limit) {
    const f = frameAt(b, at);
    if (f && f.kind === kind) {
      if (at + f.size > b.length) break;
      at = end = at + f.size;
      seconds += f.seconds;
      frames++;
    } else {
      // Something else in between (a tag, a splice): on to the next one.
      do at++;
      while (at < b.length && inARow(b, at)?.kind !== kind);
    }
  }
  return { seconds, frames, end };
}

const crc16 = (b: Uint8Array): number => {
  let c = 0;
  for (const x of b) {
    c ^= x;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1;
  }
  return c;
};

/** Where the first frame says how many frames and bytes there are. */
function tagAt(b: Uint8Array, start: number): { frames: number | null; bytes: number | null; crc?: number } | null {
  const xing = start + (frameAt(b, start)?.side ?? 0);
  if (['Xing', 'Info'].includes(word(b, xing))) {
    const has = b[xing + 7];
    return { frames: has & 1 ? xing + 8 : null, bytes: has & 2 ? xing + 8 + (has & 1 ? 4 : 0) : null, crc: xing + 154 };
  }
  return word(b, start + 36) === 'VBRI' ? { frames: start + 50, bytes: start + 46 } : null;
}

// ── WAV: its header says it ──

function wavOf(b: Uint8Array): { data: number; size: number; perSecond: number; block: number } | null {
  if (word(b, 0) !== 'RIFF' || word(b, 8) !== 'WAVE') return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let perSecond = 0;
  let block = 1;
  for (let at = 12; at + 8 <= b.length; ) {
    const size = v.getUint32(at + 4, true);
    if (word(b, at) === 'fmt ' && at + 22 <= b.length) {
      perSecond = v.getUint32(at + 16, true);
      block = v.getUint16(at + 20, true) || 1;
    }
    // Written as it was recorded, some say 0 or "as much as there is".
    if (word(b, at) === 'data') return perSecond ? { data: at + 8, size: Math.min(size || Infinity, b.length - at - 8), perSecond, block } : null;
    at += 8 + size + (size & 1);
  }
  return null;
}

// ── M4A: written in its movie header ──

function mp4Seconds(b: Uint8Array): number | null {
  if (word(b, 4) !== 'ftyp') return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const inside = (name: string, from: number, to: number): [number, number] | null => {
    for (let at = from; at + 8 <= to; ) {
      let size = v.getUint32(at);
      let head = 8;
      if (size === 1 && at + 16 <= to) {
        size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12);
        head = 16;
      }
      if (size === 0) size = to - at;
      if (size < head) return null;
      if (word(b, at + 4) === name) return [at + head, Math.min(to, at + size)];
      at += size;
    }
    return null;
  };
  const moov = inside('moov', 0, b.length);
  const mvhd = moov && inside('mvhd', ...moov);
  if (!mvhd || mvhd[0] + 32 > b.length) return null;
  const long = b[mvhd[0]] === 1;
  const scale = v.getUint32(mvhd[0] + (long ? 20 : 12));
  const length = long ? v.getUint32(mvhd[0] + 24) * 2 ** 32 + v.getUint32(mvhd[0] + 28) : v.getUint32(mvhd[0] + 16);
  return scale && length ? length / scale : null;
}

/**
 * The length an <audio> element reads from the recording's header, without
 * decoding it. It gets a blob: URL of bytes already read in memory, never the
 * picked File itself, and only ever a blob: URL.
 */
export function probeDuration(audio: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return resolve(null);
    const url = URL.createObjectURL(audio);
    if (!url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      return resolve(null);
    }
    const el = document.createElement('audio');
    let timer = 0;
    const done = (v: number | null) => {
      window.clearTimeout(timer);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      resolve(v);
    };
    timer = window.setTimeout(() => done(null), 8000);
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** How long it is; null: nobody here can say. */
export async function secondsOf(data: ArrayBuffer): Promise<number | null> {
  const b = new Uint8Array(data);
  const wav = wavOf(b);
  if (wav) return wav.size / wav.perSecond;
  const start = mp3Start(b);
  if (start != null) return walkMp3(b, start).seconds;
  // Under a megabyte nothing is long: not worth asking the player.
  return mp4Seconds(b) ?? (data.byteLength < 1024 * 1024 ? null : probeDuration(new Blob([data])));
}

/** The file says it is longer than it is: it was cut (a download that broke off). False too when it says nothing. */
export function endsEarly(data: ArrayBuffer): boolean {
  const b = new Uint8Array(data);
  const v = new DataView(data);
  // What it says is a little off in files some programs write.
  const more = (says: number) => says * 0.98 > b.length;
  if (word(b, 0) === 'RIFF' && b.length > 12) {
    const size = v.getUint32(4, true);
    return size < 0xffffff00 && more(size);
  }
  if (word(b, 4) === 'ftyp') {
    for (let at = 0; at + 8 <= b.length; ) {
      let size = v.getUint32(at);
      if (size === 1 && at + 16 <= b.length) size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12);
      if (size < 8) return false; // 0: as much as there is
      at += size;
      if (more(at)) return true;
    }
    return false;
  }
  const start = mp3Start(b);
  const said = start == null ? null : tagAt(b, start)?.bytes;
  return said != null && said + 4 <= b.length && more(start! + v.getUint32(said));
}

/** A copy of its first `seconds`, a file of its own. Null: a kind that can't be cut without decoding it (only MP3 and WAV can). */
export function cutStart(data: ArrayBuffer, seconds: number): ArrayBuffer | null {
  const b = new Uint8Array(data);
  const wav = wavOf(b);
  if (wav) {
    const size = Math.min(wav.size, Math.floor((seconds * wav.perSecond) / wav.block) * wav.block);
    const out = data.slice(0, wav.data + size);
    const v = new DataView(out);
    v.setUint32(4, out.byteLength - 8, true);
    v.setUint32(wav.data - 4, size, true);
    return out;
  }
  const start = mp3Start(b);
  if (start == null) return null;
  const { end, frames } = walkMp3(b, start, seconds);
  const out = data.slice(0, end);
  // Its header stays (it says where the sound starts, which players skip to), with the length it has now.
  const tag = tagAt(b, start);
  if (tag?.frames != null) new DataView(out).setUint32(tag.frames, frames);
  if (tag?.bytes != null) new DataView(out).setUint32(tag.bytes, end - start);
  const crc = tag?.crc;
  // Safari believes that header only while its checksum is right: without it the sound comes 13 ms late.
  if (crc && crc + 2 <= out.byteLength && crc16(b.subarray(start, crc)) === ((b[crc] << 8) | b[crc + 1])) new DataView(out).setUint16(crc, crc16(new Uint8Array(out, start, crc - start)));
  return out;
}

export interface Decoded {
  /** Null: this device can't decode it, or it is too long (`long`). */
  sound: MonoSound | null;
  long: boolean;
  /** `sound` is only its start; with no sound, its start can be asked for. */
  startOnly: boolean;
}

/** Decodes a recording as far as a phone can hold it: whole up to LONG_S, then only its first minutes (`whole`: nothing). */
export async function decodeWithin(data: ArrayBuffer, rate: number, { whole = false } = {}): Promise<Decoded> {
  const seconds = await secondsOf(data);
  if (seconds == null && data.byteLength > UNKNOWN_MAX_BYTES) return { sound: null, long: false, startOnly: false };
  if (seconds == null || seconds <= LONG_S) return { sound: await decodeMono(data, rate), long: false, startOnly: false };
  const cut = cutStart(data, whole ? 1 : START_S);
  return { sound: cut && !whole ? await decodeMono(cut, rate) : null, long: true, startOnly: !!cut };
}
