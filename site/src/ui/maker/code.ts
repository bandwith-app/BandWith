/**
 * Words and numbers that come from a link, from storage or from a paste: cut to
 * size here, and packed in a link's alphabet (base64url of UTF-8 JSON).
 */
// Control characters and the marks that turn text around: never part of a name.
export const ODD = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;
/** One line of at most `max` characters; '' when it is no text. */
export const line = (v: unknown, max: number) => (typeof v === 'string' ? [...v.slice(0, max * 4).replace(ODD, '').replace(/\n/g, ' ')].slice(0, max).join('') : '');
export const num = (v: unknown, lo: number, hi: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function pack(v: unknown): string {
  let bin = '';
  for (const b of new TextEncoder().encode(JSON.stringify(v))) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** What a code holds, unchecked; undefined when it holds nothing readable. */
export function unpack(code: unknown, max: number): unknown {
  if (typeof code !== 'string' || !code || code.length > max || !/^[\w-]+$/.test(code)) return undefined;
  try {
    const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch { return undefined; }
}
/** The page's address with the work after the "#", which browsers keep to themselves. */
export const linkTo = (page: string, hash: string, code: string) => page.replace(/[?#].*$/, '') + hash + code;
