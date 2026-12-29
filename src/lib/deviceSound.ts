import { Capacitor } from '@capacitor/core';

/**
 * What iOS can't tell by itself. The recordings on the device have no extension (their names say nothing of the song),
 * and Capacitor hands iOS a file with none as a page: an MP3, a WAV or a FLAC is recognized from its first bytes all the
 * same, an M4A or an AAC is refused (Gianluca's iPad, 12-29: "Can't play this recording here.").
 */
export function untoldType(head: Uint8Array): string | null {
  if (String.fromCharCode(...head.slice(4, 8)) === 'ftyp') return 'audio/mp4';
  // ADTS: an MPEG sync with layer 0 (an MP3 frame has a layer).
  if (head[0] === 0xff && (head[1] & 0xf6) === 0xf0) return 'audio/aac';
  return null;
}

/**
 * A file on the device as an address a player can use. On iOS an M4A or an AAC comes with its type said, as an object
 * URL: whoever asks lets it go, as with the copies on the web.
 */
export async function deviceSoundUrl(uri: string): Promise<string> {
  const url = Capacitor.convertFileSrc(uri);
  if (Capacitor.getPlatform?.() !== 'ios') return url;
  try {
    const head = await fetch(url, { headers: { Range: 'bytes=0-15' } }).then((r) => r.arrayBuffer());
    const type = untoldType(new Uint8Array(head));
    if (!type) return url;
    const data = await fetch(url).then((r) => r.arrayBuffer());
    return URL.createObjectURL(new Blob([data], { type }));
  } catch {
    // Not readable from here: the player tries it as it is.
    return url;
  }
}
