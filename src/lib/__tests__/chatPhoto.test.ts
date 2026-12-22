import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatPhotoName, chatPhotoSize, hasClearPixels, isAnimatedPicture, looksDrawn, prepareChatPhoto } from '../chatPhoto';

/** RGBA pixels from a function of x and y. */
const pixels = (w: number, h: number, at: (x: number, y: number) => [number, number, number, number]) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(at(x, y), (y * w + x) * 4);
  return data;
};
const noise = (x: number, y: number): [number, number, number, number] => [(x * 37 + y * 91) % 251, (x * 53 + y * 17) % 241, (x * 11 + y * 29) % 239, 255];
/** White paper with a black staff line every 8 rows. */
const sheet = (_x: number, y: number): [number, number, number, number] => (y % 8 === 0 ? [0, 0, 0, 255] : [255, 255, 255, 255]);

const png = (...chunks: string[]) => {
  const out = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (const type of chunks) out.push(0, 0, 0, 2, ...[...type].map((c) => c.charCodeAt(0)), 1, 2, 0, 0, 0, 0);
  return new Uint8Array(out);
};
const webp = (flags: number) => new Uint8Array([...'RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0'].map((c) => c.charCodeAt(0)).concat([flags, 0, 0, 0]));

describe('a chat photo: the size and name it goes with', () => {
  it('long side at most 2048, the shape kept, never enlarged', () => {
    expect(chatPhotoSize(4032, 3024)).toEqual({ width: 2048, height: 1536 });
    expect(chatPhotoSize(3024, 4032)).toEqual({ width: 1536, height: 2048 });
    expect(chatPhotoSize(1290, 2796)).toEqual({ width: 945, height: 2048 });
    expect(chatPhotoSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('a very long picture (a panorama, a scrolled screenshot) gets smaller but stays readable: 1080 on its short side', () => {
    expect(chatPhotoSize(16000, 3800)).toEqual({ width: 4547, height: 1080 });
    expect(chatPhotoSize(1290, 9000)).toEqual({ width: 1080, height: 7535 });
    expect(chatPhotoSize(700, 5000)).toEqual({ width: 700, height: 5000 });
    // Longer than a phone can draw: left as it is.
    expect(chatPhotoSize(1290, 20000)).toBeNull();
    expect(chatPhotoSize(300, 2000)).toEqual({ width: 300, height: 2000 });
  });

  it('nothing to draw, or too many pixels for a phone’s memory: left as it is', () => {
    expect(chatPhotoSize(0, 0)).toBeNull();
    expect(chatPhotoSize(16320, 12240)).toBeNull();
    expect(chatPhotoSize(8064, 6048)).toEqual({ width: 2048, height: 1536 });
  });

  it('the name says what the file is now', () => {
    expect(chatPhotoName('IMG_2041.HEIC')).toBe('IMG_2041.jpg');
    expect(chatPhotoName('Stage.webp')).toBe('Stage.jpg');
    expect(chatPhotoName('Stage.png')).toBe('Stage.jpg');
    expect(chatPhotoName('IMG_1.JPG')).toBe('IMG_1.JPG');
    expect(chatPhotoName('a.jpeg')).toBe('a.jpeg');
    expect(chatPhotoName('image')).toBe('image.jpg');
    expect(chatPhotoName('Gig 12.5')).toBe('Gig 12.5.jpg');
  });
});

describe('a chat picture that must stay as it is', () => {
  it('see-through pixels', () => {
    expect(hasClearPixels(pixels(20, 20, noise))).toBe(false);
    expect(hasClearPixels(pixels(20, 20, (x, y) => (x === 19 && y === 19 ? [0, 0, 0, 200] : noise(x, y))))).toBe(true);
  });

  it('a solid pixel the graphics chip rounded while scaling (254 of 255) is not see-through', () => {
    expect(hasClearPixels(pixels(20, 20, (x, y) => (x % 5 === 0 ? [90, 90, 90, 254] : noise(x, y))))).toBe(false);
    expect(hasClearPixels(pixels(20, 20, (x, y) => (x === 3 && y === 3 ? [90, 90, 90, 240] : noise(x, y))))).toBe(true);
  });

  it('a screenshot or a clean sheet is drawn, a photo is not', () => {
    expect(looksDrawn(pixels(64, 64, sheet), 64)).toBe(true);
    expect(looksDrawn(pixels(64, 64, noise), 64)).toBe(false);
    // A photo with a burnt-out sky (a fifth of it pure white).
    expect(looksDrawn(pixels(64, 64, (x, y) => (y < 13 ? [255, 255, 255, 255] : noise(x, y))), 64)).toBe(false);
  });

  it('moving pictures', () => {
    expect(isAnimatedPicture(webp(0x02))).toBe(true);
    expect(isAnimatedPicture(webp(0x10))).toBe(false);
    expect(isAnimatedPicture(png('IHDR', 'acTL', 'IDAT'))).toBe(true);
    expect(isAnimatedPicture(png('IHDR', 'IDAT', 'acTL'))).toBe(false);
    expect(isAnimatedPicture(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
    expect(isAnimatedPicture(new Uint8Array())).toBe(false);
  });
});

/** The device's part (decode, canvas, JPEG) stands in; the real one is in e2e/specs/chat-photos.spec.ts. */
describe('prepareChatPhoto never blocks a send', () => {
  const device = { loads: true as boolean | 'never', w: 4032, h: 3024, out: 300 as number | null, garbled: false, at: noise as (x: number, y: number) => [number, number, number, number] };
  const drawn: number[][] = [];
  const picture = (name = 'IMG.jpg', type = 'image/jpeg', size = 2000) => new File([new Uint8Array(size)], name, { type });

  beforeEach(() => {
    Object.assign(device, { loads: true, w: 4032, h: 3024, out: 300, garbled: false, at: noise });
    drawn.length = 0;
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = device.w;
      naturalHeight = device.h;
      set src(_v: string) {
        if (device.loads === true) queueMicrotask(() => this.onload?.());
        else if (device.loads === false) queueMicrotask(() => this.onerror?.());
      }
    });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let fill = '';
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return {
        set fillStyle(v: string) { fill = v; },
        fillRect: () => {},
        clearRect: () => {},
        drawImage: (_i: unknown, ...box: number[]) => { fill = ''; drawn.push(box); },
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          if (fill) {
            const [r, g, b] = device.garbled ? [255, 255, 255] : fill.match(/\d+/g)!.map(Number);
            return { data: pixels(w, h, () => [r, g, b, 255]) };
          }
          return { data: pixels(w, h, device.at) };
        },
      } as unknown as CanvasRenderingContext2D;
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => {
      cb(device.out === null ? null : new Blob([new Uint8Array(device.out)], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('a photo comes back smaller, as a JPEG with its name', async () => {
    const out = await prepareChatPhoto(picture('IMG_2041.HEIC', 'image/heic'));
    expect(out).toMatchObject({ name: 'IMG_2041.jpg', type: 'image/jpeg', size: 300 });
    expect(drawn).toEqual([[0, 0, 2048, 1536]]);
  });

  it.each<[string, () => void]>([
    ['the device can’t read it (HEIC outside Apple devices)', () => { device.loads = false; }],
    ['the result is not smaller', () => { device.out = 2000; }],
    ['no JPEG comes out', () => { device.out = null; }],
    ['an empty JPEG comes out', () => { device.out = 0; }],
    ['it can’t be drawn whole (see-through where nothing was drawn)', () => { device.at = () => [0, 0, 0, 0]; }],
    ['the browser garbles what a canvas gives back (anti-fingerprinting)', () => { device.garbled = true; }],
  ])('the original goes when %s', async (_why, set) => {
    set();
    const original = picture();
    expect(await prepareChatPhoto(original)).toBe(original);
  });

  it('a screenshot in PNG stays as it is, a photo in PNG doesn’t', async () => {
    const shot = picture('Shot.png', 'image/png');
    device.at = sheet;
    expect(await prepareChatPhoto(shot)).toBe(shot);
    device.at = noise;
    expect((await prepareChatPhoto(shot)).name).toBe('Shot.jpg');
  });

  it('a photo that never finishes loading goes as it is after a while', async () => {
    vi.useFakeTimers();
    device.loads = 'never';
    const original = picture();
    const done = prepareChatPhoto(original);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await done).toBe(original);
  });
});
