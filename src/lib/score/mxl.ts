/**
 * A score as compressed MusicXML (.mxl): the text is mostly tags, so it comes
 * to about a twentieth, and a player downloads it at a venue in a moment.
 * The zip is the plainest one: two entries, deflated, read back by musicxml.ts.
 */
const CONTAINER =
  '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>';

let table: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Response(bytes as BufferSource).body!.pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The score zipped, or null where this device can't (it is then kept as plain text). */
export async function zipScore(xml: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const enc = new TextEncoder();
  try {
    for (const [name, text] of [['META-INF/container.xml', CONTAINER], ['score.musicxml', xml]]) {
      const raw = enc.encode(text);
      const data = await deflate(raw);
      const file = enc.encode(name);
      // The fields the local and the central header share, from "version needed" to the name's length.
      const shared = new DataView(new ArrayBuffer(24));
      [20, 0x0800, 8, 0, 0x21].forEach((v, i) => shared.setUint16(i * 2, v, true));
      [crc32(raw), data.length, raw.length].forEach((v, i) => shared.setUint32(10 + i * 4, v, true));
      shared.setUint16(22, file.length, true);
      const fields = new Uint8Array(shared.buffer);
      const local = new Uint8Array(30);
      local.set([0x50, 0x4b, 3, 4]);
      local.set(fields, 4);
      const entry = new DataView(new ArrayBuffer(46));
      new Uint8Array(entry.buffer).set([0x50, 0x4b, 1, 2, 20, 0]);
      new Uint8Array(entry.buffer).set(fields, 6);
      entry.setUint32(42, offset, true);
      parts.push(local, file, data);
      central.push(new Uint8Array(entry.buffer), file);
      offset += local.length + file.length + data.length;
    }
  } catch {
    return null;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  new Uint8Array(end.buffer).set([0x50, 0x4b, 5, 6]);
  end.setUint16(8, 2, true);
  end.setUint16(10, 2, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
