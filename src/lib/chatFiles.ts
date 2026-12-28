/**
 * Files in the chat (feedback 12-20, cases 223, 224, 225).
 *
 * What the chat takes: Word, Excel, PowerPoint, plain text, PDF, pictures,
 * audio and video. The owner's limits: documents up to 5 MB, audio and video
 * up to 25 MB. The server keeps the same limits (migration 299: the bucket
 * refuses anything over 25 MB, the message trigger a document over 5 MB),
 * this module says so before anything is sent.
 *
 * Stored in the private bucket `chat-files` at <chat id>/<sender id>/<random>.<ext>
 * (the name the sender gave is in the message, never in the path).
 */
import { intlLocale } from '@/lib/i18n';

export const CHAT_FILES_BUCKET = 'chat-files';
export const DOCUMENT_LIMIT = 5 * 1024 * 1024;
export const MEDIA_LIMIT = 25 * 1024 * 1024;

export type ChatFileKind = 'pdf' | 'word' | 'excel' | 'powerpoint' | 'text' | 'audio' | 'video' | 'image';

/** Extension → kind and the type the server expects for it. */
const BY_EXT: Record<string, { kind: ChatFileKind; mime: string }> = {
  pdf: { kind: 'pdf', mime: 'application/pdf' },
  doc: { kind: 'word', mime: 'application/msword' },
  docx: { kind: 'word', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xls: { kind: 'excel', mime: 'application/vnd.ms-excel' },
  xlsx: { kind: 'excel', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  ppt: { kind: 'powerpoint', mime: 'application/vnd.ms-powerpoint' },
  pptx: { kind: 'powerpoint', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  txt: { kind: 'text', mime: 'text/plain' },
  mp3: { kind: 'audio', mime: 'audio/mpeg' },
  m4a: { kind: 'audio', mime: 'audio/mp4' },
  aac: { kind: 'audio', mime: 'audio/aac' },
  wav: { kind: 'audio', mime: 'audio/wav' },
  ogg: { kind: 'audio', mime: 'audio/ogg' },
  opus: { kind: 'audio', mime: 'audio/ogg' },
  flac: { kind: 'audio', mime: 'audio/flac' },
  aif: { kind: 'audio', mime: 'audio/aiff' },
  aiff: { kind: 'audio', mime: 'audio/aiff' },
  mp4: { kind: 'video', mime: 'video/mp4' },
  m4v: { kind: 'video', mime: 'video/x-m4v' },
  mov: { kind: 'video', mime: 'video/quicktime' },
  webm: { kind: 'video', mime: 'video/webm' },
  jpg: { kind: 'image', mime: 'image/jpeg' },
  jpeg: { kind: 'image', mime: 'image/jpeg' },
  png: { kind: 'image', mime: 'image/png' },
  heic: { kind: 'image', mime: 'image/heic' },
  webp: { kind: 'image', mime: 'image/webp' },
};

/** The types the bucket takes (migration 299's allowed_mime_types). */
const ALLOWED_MIME = new Set([
  ...Object.values(BY_EXT).map((x) => x.mime),
  'audio/mp3', 'audio/x-m4a', 'audio/m4a', 'audio/x-wav', 'audio/webm', 'audio/x-aiff',
]);

const kindOfMime = (mime: string): ChatFileKind | null => {
  if (mime === 'application/pdf') return 'pdf';
  if (mime === 'text/plain') return 'text';
  for (const { kind, mime: m } of Object.values(BY_EXT)) if (m === mime) return kind;
  if (/^audio\//.test(mime)) return 'audio';
  if (/^video\//.test(mime)) return 'video';
  if (/^image\//.test(mime)) return 'image';
  return null;
};

export const fileExtension = (name: string): string => {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
};

/**
 * The kind of a file, by its type, or by its name when the device gives no
 * type or another name for it (audio/wave, image/heif…). Null: the chat
 * doesn't take it.
 */
export function chatFileKind(mime: string | null | undefined, name: string): ChatFileKind | null {
  const type = (mime || '').toLowerCase().split(';')[0].trim();
  if (type && ALLOWED_MIME.has(type)) return kindOfMime(type);
  return BY_EXT[fileExtension(name)]?.kind ?? null;
}

/** The type to store it with: the device's, or the one its name says. */
export function chatFileMime(mime: string | null | undefined, name: string): string | null {
  const type = (mime || '').toLowerCase().split(';')[0].trim();
  if (type && ALLOWED_MIME.has(type)) return type;
  return BY_EXT[fileExtension(name)]?.mime ?? null;
}

/** The server keeps a file name to 200 characters: a longer one is cut, its extension kept. */
export const CHAT_FILE_NAME_MAX = 200;
export function chatFileName(name: string): string {
  const trimmed = name.trim() || 'file';
  const chars = Array.from(trimmed);
  if (chars.length <= CHAT_FILE_NAME_MAX) return trimmed;
  const ext = fileExtension(trimmed);
  const tail = ext ? `.${ext}` : '';
  return chars.slice(0, CHAT_FILE_NAME_MAX - tail.length - 1).join('') + '…' + tail;
}

/**
 * The name a received file is saved or opened under: the sender's name, with
 * an extension that matches what the file really is (its stored type), so
 * "Rider.exe" or "Setlist.html" can't come out of a PDF or a text file.
 */
export function chatFileSaveName(name: string, mime: string | null | undefined): string {
  const kind = chatFileKind(mime, name);
  const ext = fileExtension(name);
  const fits = !!kind && BY_EXT[ext]?.kind === kind && (!mime || chatFileKind(mime, `x.${ext}`) === kind);
  if (fits) return name;
  const own = mime ? Object.entries(BY_EXT).find(([, v]) => v.mime === mime)?.[0] : undefined;
  const base = ext ? name.slice(0, -(ext.length + 1)) : name;
  return own ? `${base || 'file'}.${own}` : `${base || 'file'}`;
}

export const isMediaKind = (kind: ChatFileKind | null | undefined) => kind === 'audio' || kind === 'video';

export const chatFileLimit = (kind: ChatFileKind) => (isMediaKind(kind) ? MEDIA_LIMIT : DOCUMENT_LIMIT);

export type ChatFileCheck =
  | { ok: true; kind: ChatFileKind; mime: string }
  | { ok: false; reason: 'too-big'; kind: ChatFileKind; limit: number; size: number }
  | { ok: false; reason: 'type' }
  | { ok: false; reason: 'empty' };

/** Before anything is sent (225): the kind, the size against its limit. */
export function checkChatFile(f: { name: string; size: number; type?: string }): ChatFileCheck {
  const kind = chatFileKind(f.type, f.name);
  const mime = chatFileMime(f.type, f.name);
  if (!kind || !mime) return { ok: false, reason: 'type' };
  if (!f.size) return { ok: false, reason: 'empty' };
  const limit = chatFileLimit(kind);
  if (f.size > limit) return { ok: false, reason: 'too-big', kind, limit, size: f.size };
  return { ok: true, kind, mime };
}

/** What the file picker offers: the same kinds. */
export const CHAT_FILE_ACCEPT = [
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt',
  'application/pdf', 'text/plain',
  'audio/*', 'video/*', 'image/jpeg', 'image/png', 'image/heic', 'image/webp',
].join(',');

const randomId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** <chat id>/<sender id>/<random>.<ext>: the bucket's upload policy wants the sender's own folder of the chat. */
export function chatFilePath(chatId: string, userId: string, name: string, id: string = randomId()): string {
  const ext = fileExtension(name);
  return `${chatId}/${userId}/${id}${ext ? `.${ext}` : ''}`;
}

/** "8 MB", "1.2 MB", "640 KB", in the reader's numbers. */
export function formatFileSize(bytes: number, locale: string = intlLocale()): string {
  const MB = 1024 * 1024;
  if (bytes >= MB) {
    const v = bytes / MB;
    const n = new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 10 ? 0 : 1 }).format(Math.round(v * 10) / 10);
    return `${n} MB`;
  }
  return `${new Intl.NumberFormat(locale).format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

/**
 * A size over a limit, said so it reads over it: 5,242,881 bytes is "5.1 MB",
 * never "5 MB" next to "The limit is 5 MB" (rounded up, one decimal).
 */
export function formatOverLimit(bytes: number, limit: number, locale: string = intlLocale()): string {
  const plain = formatFileSize(bytes, locale);
  if (bytes <= limit || plain !== formatFileSize(limit, locale)) return plain;
  const MB = 1024 * 1024;
  const n = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.ceil((bytes / MB) * 10) / 10);
  return `${n} MB`;
}

export type TextPart = { text: string; href?: string };

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Trims what ends a sentence and a closing parenthesis that wraps the link, not one that belongs to it. */
function trimLink(raw: string): string {
  let url = raw;
  for (;;) {
    const last = url.slice(-1);
    if (/[.,;:!?'"]/.test(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const open = (url.match(/\(/g) || []).length;
      const close = (url.match(/\)/g) || []).length;
      if (close > open) {
        url = url.slice(0, -1);
        continue;
      }
    }
    return url;
  }
}

/** Somebody's words with their web links (https, http, www.) as links (223). Nothing else becomes a link. */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    const url = trimLink(m[0]);
    const bare = /^www\./i.test(url);
    // "me@www.example.com" is an address, not a link.
    if (bare ? url.length <= 'www.'.length || text[start - 1] === '@' : url.length <= 'https://'.length) continue;
    if (start > at) parts.push({ text: text.slice(at, start) });
    parts.push({ text: url, href: bare ? `https://${url}` : url });
    at = start + url.length;
  }
  if (at < text.length || parts.length === 0) parts.push({ text: text.slice(at) });
  return parts;
}
