/**
 * Voice notes from a chat are Opus sound in an Ogg file (.opus, .ogg). Apple's
 * devices before iOS 18.4 can't play that file, but they play the very same
 * sound in Apple's own wrapper (CAF, since iOS 11). So on those devices the
 * app rewraps the file as it plays it: no re-encoding, no server, the stored
 * file stays as it was picked (walk D1).
 */

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

/** The packets of the first Opus stream of an Ogg file, and the last sample position said. */
function oggPackets(b: Uint8Array): { packets: Uint8Array[]; granule: number } | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const packets: Uint8Array[] = [];
  let parts: Uint8Array[] = [];
  let serial: number | null = null;
  let granule = 0;
  let at = 0;
  while (at + 27 <= b.length && ascii(b, at, 4) === 'OggS') {
    const segments = b[at + 26];
    let data = at + 27 + segments;
    if (data > b.length) break;
    const stream = view.getUint32(at + 14, true);
    if (serial === null) serial = stream;
    const mine = stream === serial;
    // Sample position of the page's last finished packet; all ones: none ends here.
    const low = view.getUint32(at + 6, true);
    const high = view.getUint32(at + 10, true);
    if (mine && high !== 0xffffffff) granule = high * 2 ** 32 + low;
    for (let i = 0; i < segments; i++) {
      const n = b[at + 27 + i];
      if (data + n > b.length) return { packets, granule };
      if (mine) {
        parts.push(b.subarray(data, data + n));
        // A segment under 255 bytes ends its packet.
        if (n < 255) {
          packets.push(join(parts));
          parts = [];
        }
      }
      data += n;
    }
    at = data;
  }
  return serial === null ? null : { packets, granule };
}

function join(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** How many 48 kHz samples an Opus packet holds (RFC 6716, its first byte); 0: not a packet. */
function packetSamples(p: Uint8Array): number {
  if (!p.length) return 0;
  const config = p[0] >> 3;
  const size = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
  const code = p[0] & 3;
  const count = code === 0 ? 1 : code < 3 ? 2 : (p[1] ?? 0) & 0x3f;
  return size * count;
}

/** Is this file Ogg with Opus inside? Its first bytes are enough. */
export const isOggOpus = (head: Uint8Array): boolean => head.length >= 36 && ascii(head, 0, 4) === 'OggS' && ascii(head, 27 + head[26], 8) === 'OpusHead';

/** A variable-length number of CAF's packet table: seven bits a byte, the high bit says more. */
function varint(out: number[], n: number) {
  const bytes = [n & 0x7f];
  for (let rest = Math.floor(n / 128); rest > 0; rest = Math.floor(rest / 128)) bytes.unshift((rest & 0x7f) | 0x80);
  out.push(...bytes);
}

/** The same Opus sound in a CAF file; null when this isn't Ogg Opus in mono or stereo. */
export function oggOpusToCaf(input: Uint8Array): Uint8Array | null {
  if (!isOggOpus(input)) return null;
  const ogg = oggPackets(input);
  if (!ogg) return null;
  const [head, tags, ...sound] = ogg.packets;
  if (!head || head.length < 19 || !tags || head[18] !== 0) return null;
  const channels = head[9];
  if (channels !== 1 && channels !== 2) return null;
  const preSkip = head[10] | (head[11] << 8);
  const packets = sound.filter((p) => packetSamples(p) > 0);
  if (!packets.length) return null;
  const sizes = packets.map(packetSamples);
  // All packets as long as each other (every recorder): said once. Otherwise said packet by packet.
  const perPacket = sizes.every((s) => s === sizes[0]) ? sizes[0] : 0;
  const total = sizes.reduce((a, s) => a + s, 0);
  const valid = Math.max(0, Math.min(total, ogg.granule || total) - preSkip);

  const table: number[] = [];
  packets.forEach((p, i) => {
    varint(table, p.length);
    if (!perPacket) varint(table, sizes[i]);
  });
  const audio = packets.reduce((n, p) => n + p.length, 0);
  const length = 8 + (12 + 32) + (12 + 28) + (12 + 24 + table.length) + (12 + 4 + audio);
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  let at = 0;
  const text = (s: string) => {
    for (const c of s) out[at++] = c.charCodeAt(0);
  };
  const u16 = (n: number) => {
    view.setUint16(at, n);
    at += 2;
  };
  const u32 = (n: number) => {
    view.setUint32(at, n >>> 0);
    at += 4;
  };
  const i64 = (n: number) => {
    u32(Math.floor(n / 2 ** 32));
    u32(n % 2 ** 32);
  };
  const chunk = (name: string, size: number) => {
    text(name);
    i64(size);
  };

  text('caff');
  u16(1);
  u16(0);
  chunk('desc', 32);
  view.setFloat64(at, 48000);
  at += 8;
  text('opus');
  u32(0);
  u32(0);
  u32(perPacket);
  u32(channels);
  u32(0);
  // Apple's own description of the stream (as its converter writes it).
  chunk('kuki', 28);
  u32(0x800);
  u32(48000);
  u32(perPacket || sizes[0]);
  u32(0xfffffc18);
  u32(channels);
  u32(0);
  u32(0);
  chunk('pakt', 24 + table.length);
  i64(packets.length);
  i64(valid);
  u32(preSkip);
  u32(Math.max(0, total - preSkip - valid));
  out.set(table, at);
  at += table.length;
  chunk('data', 4 + audio);
  u32(0);
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** True on a device that can't play Ogg Opus as it is (only Apple's before iOS 18.4, which play it rewrapped). */
export function needsRewrap(): boolean {
  if (typeof document === 'undefined') return false;
  const audio = document.createElement('audio');
  if (typeof audio.canPlayType !== 'function') return false;
  return !audio.canPlayType('audio/ogg; codecs="opus"');
}

/** Whether a stored file or a link names a sound that may be Ogg Opus. */
export const mayBeOggOpus = (ref: string): boolean => /\.(opus|ogg|oga)(?:$|[?#])/i.test(ref);

/**
 * The address to give a player on this device: `url` itself, or (a voice note
 * on a device that can't play it) a copy of it rewrapped, as a blob: address
 * the caller releases; a blob: `url` it was made from is released here. Anything that goes wrong leaves `url`: the player then
 * says it can't play it.
 */
export async function playableSound(url: string, ref: string): Promise<string> {
  if (!mayBeOggOpus(ref) || !needsRewrap()) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const caf = oggOpusToCaf(new Uint8Array(await res.arrayBuffer()));
    if (!caf) return url;
    const made = URL.createObjectURL(new Blob([caf as BlobPart], { type: 'audio/x-caf' }));
    // The copy it was made from is done with.
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    return made;
  } catch {
    return url;
  }
}
