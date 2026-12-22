import { mkdirSync } from 'node:fs';
import { test, expect, type App } from '../fixtures';
import { openChatTab } from '../support/hub';

/**
 * A photo sent in the chat is made smaller on the device first (12-22): long
 * side at most 2048 px, upright, a JPEG without what the camera hid in it.
 * Here with a real browser's decoder and canvas on every profile (WebKit as
 * on iPhone and iPad, Chromium as on Android); src/lib/__tests__/chatPhoto.test.ts
 * has the rules one by one.
 */

const chatDetail = (app: App) => app.page.locator('.bw-chat-detail');

async function openVelvetStatic(app: App) {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await expect(app.page.getByRole('textbox', { name: app.t('Message') })).toBeVisible();
  await app.settle();
}

/** A made-up picture: soft light and camera noise, its top left corner red. 'sheet' is a page of small text on white, 'logo' the photo with a clear border: as JPEGs both would be smaller. */
async function picture(app: App, o: { w: number; h: number; type?: string; quality?: number; noise?: number; look?: 'photo' | 'sheet' | 'logo' }): Promise<Buffer> {
  const base64 = await app.page.evaluate(async ({ w, h, type = 'image/jpeg', quality = 0.92, noise = 10, look = 'photo' }) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    if (look !== 'sheet') {
      const px = g.createImageData(w, h);
      let seed = 7;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          const n = ((seed >> 16) % (2 * noise + 1)) - noise;
          const corner = x < w / 4 && y < h / 4;
          const i = (y * w + x) * 4;
          px.data[i] = (corner ? 200 : 60 + (80 * x) / w) + n;
          px.data[i + 1] = (corner ? 40 : 70 + (90 * y) / h) + n;
          px.data[i + 2] = (corner ? 40 : 120) + n;
          px.data[i + 3] = look === 'logo' && Math.min(x, y, w - 1 - x, h - 1 - y) < 20 ? 0 : 255;
        }
      g.putImageData(px, 0, 0);
    } else {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#111';
      g.font = '26px serif';
      for (let y = 60; y < h; y += 34) g.fillText(`${y} Am7 D7(b9) Gmaj7 the last train rolls across the river and I am half asleep again, C#m7b5 F/A Bb13. `.repeat(3), 40, y, w - 80);
    }
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, quality));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, o);
  return Buffer.from(base64, 'base64');
}

const u32 = (v: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(v);
  return b;
};
/** 40° 45′ 29″, 73° 59′ 7″, as a camera writes them (each number over 1). */
const PLACE = Buffer.concat([40, 45, 29, 73, 59, 7].flatMap((n) => [u32(n), u32(1)]));

/** The camera's part: held on its side (orientation 6), a made-up phone, a place in Times Square. */
function withCameraData(jpeg: Buffer): Buffer {
  const entry = (tag: number, type: number, count: number, value: Buffer) => {
    const e = Buffer.alloc(12);
    e.writeUInt16BE(tag, 0);
    e.writeUInt16BE(type, 2);
    e.writeUInt32BE(count, 4);
    value.copy(e, 8);
    return e;
  };
  const short = (v: number) => Buffer.from([v >> 8, v & 255, 0, 0]);
  const maker = Buffer.from('SecretPhone\0', 'latin1');
  // TIFF header 8; first list 2 + 3 × 12 + 4 = 42 → 50; maker 12 → 62; GPS list 2 + 4 × 12 + 4 = 54 → 116; 2 × 24.
  const tiff = Buffer.concat([
    Buffer.from('MM\0*', 'latin1'), u32(8),
    Buffer.from([0, 3]), entry(0x010f, 2, maker.length, u32(50)), entry(0x0112, 3, 1, short(6)), entry(0x8825, 4, 1, u32(62)), u32(0),
    maker,
    Buffer.from([0, 4]), entry(1, 2, 2, Buffer.from('N\0\0\0')), entry(2, 5, 3, u32(116)), entry(3, 2, 2, Buffer.from('W\0\0\0')), entry(4, 5, 3, u32(140)), u32(0),
    PLACE,
  ]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

/** A size as the chat says it, in the tests' English. */
const shown = (bytes: number) => (bytes >= 1024 * 1024 ? `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB` : `${Math.round(bytes / 1024).toLocaleString('en-US')} KB`);

const attach = (app: App, name: string, mimeType: string, buffer: Buffer) =>
  chatDetail(app).locator('input[type="file"]').setInputFiles({ name, mimeType, buffer });

/** Opens the picture sent and gives back what was really sent: its bytes, its shape, four of its corners. */
async function sent(app: App, name: string) {
  const open = app.page.getByRole('button', { name: app.t('Open {name}', { name }) });
  await expect(open).toBeVisible({ timeout: 30_000 });
  await open.click();
  const viewer = app.page.getByRole('dialog', { name });
  const img = viewer.locator('img');
  await expect(img).toBeVisible();
  const got = await img.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const w = el.naturalWidth;
    const h = el.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.drawImage(el, 0, 0);
    const at = (x: number, y: number) => {
      const [r, gr] = g.getImageData(Math.round(x * w), Math.round(y * h), 1, 1).data;
      return r - gr > 80;
    };
    const blob = await (await fetch(el.src)).blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { w, h, type: blob.type, base64: btoa(s), red: { topLeft: at(0.05, 0.05), topRight: at(0.95, 0.05), bottomLeft: at(0.05, 0.95), bottomRight: at(0.95, 0.95) } };
  });
  mkdirSync('e2e/.results/shots', { recursive: true });
  await app.page.screenshot({ path: `e2e/.results/shots/${test.info().project.name}-photo-${name}.png` });
  await viewer.getByRole('button', { name: app.t('Close'), exact: true }).click();
  await expect(viewer).toHaveCount(0);
  return { ...got, bytes: Buffer.from(got.base64, 'base64') };
}

test.describe('photos in the chat', () => {
  test.use({ role: 'admin' });
  test.slow();

  test('@smoke a camera photo goes smaller, upright, whole and without the place it was taken', async ({ app }) => {
    await openVelvetStatic(app);
    const original = withCameraData(await picture(app, { w: 4032, h: 3024 }));
    expect(original.includes(PLACE), 'the test photo carries the place').toBe(true);
    expect(original.includes('SecretPhone'), 'and the phone').toBe(true);
    await attach(app, 'IMG_2041.JPG', 'image/jpeg', original);
    const got = await sent(app, 'IMG_2041.JPG');
    expect(got.type).toBe('image/jpeg');
    // Held on its side: 4032 × 3024 as stored is upright at 1536 × 2048, its first corner top right.
    expect([got.w, got.h]).toEqual([1536, 2048]);
    expect(got.red).toEqual({ topLeft: false, topRight: true, bottomLeft: false, bottomRight: false });
    expect(got.bytes.length).toBeLessThan(original.length / 2);
    // WebKit writes a short Exif of its own (the pixel size): the camera's data is what must be gone.
    expect(got.bytes.includes(PLACE)).toBe(false);
    expect(got.bytes.includes('SecretPhone')).toBe(false);
    // The size shown is the size sent.
    await expect(app.page.locator('[data-chat-file]').filter({ hasText: 'IMG_2041.JPG' }).last()).toContainText(shown(got.bytes.length));
  });

  test('a photo over 5 MB goes once it is small enough; a photo in PNG becomes a .jpg', async ({ app }) => {
    await openVelvetStatic(app);
    const big = await picture(app, { w: 4032, h: 3024, quality: 1, noise: 24 });
    expect(big.length).toBeGreaterThan(5 * 1024 * 1024);
    await attach(app, 'Stage.jpg', 'image/jpeg', big);
    const got = await sent(app, 'Stage.jpg');
    expect([got.w, got.h]).toEqual([2048, 1536]);
    expect(got.bytes.length).toBeLessThan(5 * 1024 * 1024);
    // No notice says anything (the app keeps an empty one to read its toasts from).
    await expect(app.page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);

    await attach(app, 'Crowd.png', 'image/png', await picture(app, { w: 1200, h: 900, type: 'image/png' }));
    const crowd = await sent(app, 'Crowd.jpg');
    expect([crowd.w, crowd.h, crowd.type]).toEqual([1200, 900, 'image/jpeg']);
  });

  test('a clean sheet, a logo with a clear background and a small photo go untouched', async ({ app }) => {
    await openVelvetStatic(app);
    // Not just because a JPEG would be larger: it wouldn't.
    const sheet = await picture(app, { w: 2480, h: 3508, type: 'image/png', look: 'sheet' });
    expect((await picture(app, { w: 1448, h: 2048, quality: 0.8, look: 'sheet' })).length).toBeLessThan(sheet.length);
    await attach(app, 'Lead sheet.png', 'image/png', sheet);
    expect((await sent(app, 'Lead sheet.png')).bytes.equals(sheet)).toBe(true);

    const logo = await picture(app, { w: 900, h: 900, type: 'image/png', look: 'logo' });
    expect((await picture(app, { w: 900, h: 900, quality: 0.8 })).length).toBeLessThan(logo.length);
    await attach(app, 'Logo.png', 'image/png', logo);
    expect((await sent(app, 'Logo.png')).bytes.equals(logo)).toBe(true);

    const small = await picture(app, { w: 640, h: 480, quality: 0.4 });
    await attach(app, 'Small.jpg', 'image/jpeg', small);
    expect((await sent(app, 'Small.jpg')).bytes.equals(small)).toBe(true);
  });

  test('@smoke a photo this device can’t read goes as it is', async ({ app }) => {
    await openVelvetStatic(app);
    await attach(app, 'IMG_2042.HEIC', 'image/heic', Buffer.alloc(30_000, 'not for this browser'));
    await expect(app.page.getByRole('button', { name: app.t('Open {name}', { name: 'IMG_2042.HEIC' }) })).toBeVisible({ timeout: 30_000 });
    await expect(app.page.locator('[data-chat-file]').filter({ hasText: 'IMG_2042.HEIC' }).last()).toContainText('29 KB');
  });
});
