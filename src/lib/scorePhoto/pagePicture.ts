/**
 * The browser's part of a page photo: opening the file, turning it upright,
 * and the JPEG that is sent. The arithmetic is in pagePhoto.ts.
 */
import { findPage, lookAtPage, pageSize, straighten, turned, type PageLook, type Pixels, type Quad } from './pagePhoto';

/** Longer sides than this are more than a page needs, and more than a phone likes to hold. */
const WORK_LONG_SIDE = 3200;
const MAX_FILE_BYTES = 60 * 1024 * 1024;
const JPEG_QUALITY = 0.85;

export type OpenPhoto = Pixels & { data: Uint8ClampedArray };

/** A straight page, ready to be sent and to be shown beside the notes. */
export interface PreparedPage {
  jpeg: Blob;
  width: number;
  height: number;
  look: PageLook;
}

const canvasOf = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/** iPhone keeps a canvas's memory until it is emptied. */
const letGo = (canvas: HTMLCanvasElement) => {
  canvas.width = 0;
  canvas.height = 0;
};

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('This device cannot read the picture'));
    img.src = url;
  });

/** The photo's pixels, upright as the camera meant it. Throws for a file that is no picture here. */
export async function openPhoto(file: Blob): Promise<OpenPhoto> {
  if (file.size > MAX_FILE_BYTES) throw new Error('Too large');
  const url = URL.createObjectURL(file);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await loadImage(url);
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (long < 1) throw new Error('Empty picture');
    const k = Math.min(1, WORK_LONG_SIDE / long);
    canvas = canvasOf(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No canvas');
    // A see-through picture (an exported score) stands on white paper.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return { data, width, height };
  } finally {
    URL.revokeObjectURL(url);
    if (canvas) letGo(canvas);
  }
}

export const turnPhoto = (photo: OpenPhoto): OpenPhoto => turned(photo);
export const cornersOf = (photo: OpenPhoto) => findPage(photo);

export async function toJpeg(px: Pixels, quality = JPEG_QUALITY): Promise<Blob> {
  const canvas = canvasOf(px.width, px.height);
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    const image = ctx.createImageData(px.width, px.height);
    image.data.set(px.data);
    ctx.putImageData(image, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob?.type !== 'image/jpeg') throw new Error('No JPEG');
    return blob;
  } finally {
    letGo(canvas);
  }
}

/** The page inside these corners: straight, at the size the reading works with, and how good it is. */
export async function preparePage(photo: OpenPhoto, quad: Quad): Promise<PreparedPage> {
  const { width, height } = pageSize(quad);
  const page = straighten(photo, quad, width, height);
  return { jpeg: await toJpeg(page), width, height, look: lookAtPage(page) };
}

/** Without the "data:…," in front, as the server wants it. */
export const base64Of = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('Could not read the picture'));
    reader.readAsDataURL(blob);
  });
