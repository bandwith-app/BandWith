/**
 * A photo sent in the chat is made smaller on the device before it goes up:
 * its long side at most 2048 px (a panorama's more), as a JPEG. A phone photo of 2 to 4 MB
 * becomes a few hundred KB and still reads well full screen. Drawing it anew
 * also leaves behind what the camera hid in it (the place, the phone).
 *
 * It never stands in the way of a send: whatever can't be read, wouldn't get
 * smaller or would lose something goes as it was picked.
 */
import { chatFileMime, fileExtension } from '@/lib/chatFiles';

const LONG_SIDE = 2048;
const JPEG_QUALITY = 0.8;
/**
 * Squeezed to 2048, a longer shape (a scrolled screenshot, a panorama) can't be
 * read any more: its short side is brought to 1080 instead, up to 8192 long
 * (what every phone can still draw).
 */
const LONG_SHAPE = 2.7;
const LONG_SHAPE_SHORT_SIDE = 1080;
const LONG_SHAPE_LONG_SIDE = 8192;
/** Decoded, a picture takes 4 bytes a pixel: above this a phone may run out of memory. */
const MAX_PIXELS = 64_000_000;
/** A phone needs a second or two for its largest photos. */
const GIVE_UP_MS = 15_000;

/** The size to draw it at (never larger than it is), or null: leave it as it is. */
export function chatPhotoSize(width: number, height: number): { width: number; height: number } | null {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (short < 1 || width * height > MAX_PIXELS) return null;
  if (long <= LONG_SIDE) return { width, height };
  const scale = long / short > LONG_SHAPE ? Math.min(1, LONG_SHAPE_SHORT_SIDE / short) : LONG_SIDE / long;
  if (long * scale > LONG_SHAPE_LONG_SIDE) return null;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** IMG_2041.HEIC → IMG_2041.jpg; a name that already says JPEG stays. */
export function chatPhotoName(name: string): string {
  const ext = fileExtension(name);
  if (/^jpe?g$/.test(ext)) return name;
  const base = /^(png|webp|heic|heif)$/.test(ext) ? name.trim().slice(0, -(ext.length + 1)) : name.trim();
  return `${base || 'photo'}.jpg`;
}

/**
 * Solid enough. Scaling a photo, some graphics chips round a solid pixel from
 * 255 to 254 (WebKit on Linux: thousands of them in every photo).
 */
const SOLID = 250;

/** Any see-through pixel (a logo), which a JPEG would paint black. Also what is left where a broken file drew nothing. */
export function hasClearPixels(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < SOLID) return true;
  return false;
}

/**
 * Drawn by a computer (a screenshot, a clean sheet of music) rather than
 * photographed: most pixels are exactly like the one beside them. A camera's
 * hardly ever are. JPEG would smudge the small text of the first kind.
 */
export function looksDrawn(rgba: Uint8ClampedArray, width: number): boolean {
  let same = 0;
  let seen = 0;
  for (let p = 0; p + 1 < rgba.length / 4; p++) {
    if ((p + 1) % width === 0) continue;
    const i = p * 4;
    seen++;
    if (rgba[i] === rgba[i + 4] && rgba[i + 1] === rgba[i + 5] && rgba[i + 2] === rgba[i + 6]) same++;
  }
  return seen > 0 && same / seen > 0.4;
}

/** A moving WebP or PNG, by the start of its file: a JPEG would keep one frame. */
export function isAnimatedPicture(head: Uint8Array): boolean {
  const text = (at: number, n: number) => String.fromCharCode(...head.subarray(at, at + n));
  if (text(0, 4) === 'RIFF' && text(8, 8) === 'WEBPVP8X') return (head[20] & 0x02) !== 0;
  if (text(1, 3) !== 'PNG') return false;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  for (let at = 8; at + 8 <= head.length; at += 12 + view.getUint32(at)) {
    const type = text(at + 4, 4);
    if (type === 'acTL') return true;
    if (type === 'IDAT') return false;
  }
  return false;
}

const readHead = (file: Blob, bytes: number) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error('Could not read the picture'));
    reader.readAsArrayBuffer(file.slice(0, bytes));
  });

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This device cannot read the picture'));
    img.src = url;
  });

/**
 * Sixteen pieces from all over the picture, pixel for pixel. Made smaller, the
 * edges of a page of text blur (WebKit's more than Chromium's) and it would
 * pass for a photo.
 */
function samplePieces(img: HTMLImageElement): { data: Uint8ClampedArray; width: number } | null {
  const w = Math.min(128, Math.floor(img.naturalWidth / 4));
  const h = Math.min(128, Math.floor(img.naturalHeight / 4));
  if (w < 2 || h < 1) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w * 4;
  canvas.height = h * 4;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = Math.round(((img.naturalWidth - w) * col) / 3);
      const y = Math.round(((img.naturalHeight - h) * row) / 3);
      ctx.drawImage(img, x, y, w, h, col * w, row * h, w, h);
    }
  }
  const pieces = { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width };
  canvas.width = 0;
  canvas.height = 0;
  return pieces;
}

/** Some browsers garble what a canvas gives back, against fingerprinting: the photo would go out as noise. */
function canvasTellsTheTruth(ctx: CanvasRenderingContext2D): boolean {
  const colour = [12, 200, 90];
  ctx.fillStyle = `rgb(${colour.join(',')})`;
  ctx.fillRect(0, 0, 4, 4);
  const { data } = ctx.getImageData(0, 0, 4, 4);
  ctx.clearRect(0, 0, 4, 4);
  return data.every((v, i) => i % 4 === 3 || Math.abs(v - colour[i % 4]) <= 8);
}

/** The smaller JPEG, or null: send the original. */
async function shrink(file: File): Promise<File | null> {
  const mime = chatFileMime(file.type, file.name);
  if (!mime?.startsWith('image/')) return null;
  if (mime !== 'image/jpeg' && isAnimatedPicture(await readHead(file, 256 * 1024))) return null;

  // Under the type the chat goes by: the device may give none.
  const url = URL.createObjectURL(file.slice(0, file.size, mime));
  const canvas = document.createElement('canvas');
  try {
    // An <img> stands upright as the camera meant it, and so does its drawing.
    const img = await loadImage(url);
    const size = chatPhotoSize(img.naturalWidth, img.naturalHeight);
    if (!size) return null;
    if (mime === 'image/png') {
      const pieces = samplePieces(img);
      if (!pieces || looksDrawn(pieces.data, pieces.width)) return null;
    }
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvasTellsTheTruth(ctx)) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, size.width, size.height);
    const { data } = ctx.getImageData(0, 0, size.width, size.height);
    if (hasClearPixels(data)) return null;
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (jpeg?.type !== 'image/jpeg') return null;
    return new File([jpeg], chatPhotoName(file.name), { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
    // iPhone keeps a canvas's memory until it is emptied.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** The file to send for a picked picture: smaller when that works out, otherwise the very same one. */
export async function prepareChatPhoto(file: File): Promise<File> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const tooLong = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), GIVE_UP_MS);
    });
    const smaller = await Promise.race([shrink(file), tooLong]);
    return smaller && smaller.size > 0 && smaller.size < file.size ? smaller : file;
  } catch {
    return file;
  } finally {
    clearTimeout(timer);
  }
}
