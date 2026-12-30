/**
 * What a file picker is told to offer: every `accept` in the app goes through here.
 *
 * Phones and tablets (the app and the browser alike) don't read `accept` the way a
 * computer does. Seen on iPhone and iPad: with "audio/*" alone every recording is
 * greyed out and only videos can be picked. Android drops an extension it has no
 * type for, so that file can't be picked at all. So:
 * - "audio/*" and "video/*" also name their extensions;
 * - a list holding a type the phone may not know is not sent: every file is
 *   offered, and whoever reads it says what it takes.
 */
import { Capacitor } from '@capacitor/core';

const WILDCARD_EXTS: Record<string, string[]> = {
  'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.aif', '.aiff', '.flac', '.ogg', '.opus'],
  'video/*': ['.mp4', '.mov', '.m4v'],
};

/** Extensions both iPhone and Android have a type for. */
const KNOWN = new Set([
  ...WILDCARD_EXTS['audio/*'], ...WILDCARD_EXTS['video/*'],
  '.pdf', '.png', '.jpg', '.jpeg', '.heic', '.webp',
  '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
]);

const agent = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent);

/** An iPhone or iPad, in the app or in its browser (an iPad's browser calls itself a Mac: the touch screen tells them apart). */
export const onApple = (): boolean =>
  Capacitor.getPlatform() === 'ios' || /iPhone|iPad|iPod/.test(agent()) || (/Macintosh/.test(agent()) && navigator.maxTouchPoints > 1);

const onPhone = (): boolean => onApple() || Capacitor.getPlatform() === 'android' || /Android/.test(agent());

export function pickerAccept(accept: string): string | undefined {
  const types = accept.split(',').map((s) => s.trim()).filter(Boolean);
  const all = [...new Set([...types, ...types.flatMap((type) => WILDCARD_EXTS[type] ?? [])])];
  if (onPhone() && all.some((type) => (type.startsWith('.') ? !KNOWN.has(type.toLowerCase()) : type === 'application/octet-stream' || type.startsWith('application/vnd.recordare')))) return undefined;
  return all.join(',');
}

/** Is this decoded file words, and not a PDF, a picture, a recording or an office file read as text? */
export const looksLikeText = (text: string): boolean => !/^(%PDF|PK\x03\x04)/.test(text) && !/[\x00-\x08\x0e-\x1a\x1c-\x1f]/.test(text.slice(0, 8000));
