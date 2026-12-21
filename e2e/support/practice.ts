import { expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { App } from '../fixtures';
import { openRepertoire, openSong, songPage } from './songs';

/** Practice helpers: the demo's recording served as a hum, its clock run by the test, the reader. */

/** 40 s of a quiet hum as WAV: the browsers under test can't all play the demo's AAC track; only its clock matters. */
export function hum(seconds: number, rate = 8000): Buffer {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(600 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return b;
}

/**
 * The demo's track (or the file at `url`), replaced by the hum, served with byte ranges as
 * Storage serves it (a browser only seeks in a file it can fetch by range).
 */
export async function serveTrack(app: App, url: string | RegExp = '**/hudson-line-track.m4a') {
  const body = hum(40);
  await app.page.route(url, (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
    if (!range) return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes' }, body });
    const from = Number(range[1]);
    const to = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    return route.fulfill({
      status: 206,
      contentType: 'audio/wav',
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` },
      body: body.subarray(from, to + 1),
    });
  });
}

/**
 * The recording's clock, run by the test: the page's audio never really plays (headless Linux
 * buffers and stalls at random, CI #708), it moves on a steady clock from where it is put.
 * Play, pause, a seek, the end and timeupdate reach the player as the browser sends them; the
 * file itself (the hum) is still loaded, for its length. A real stall is covered by
 * src/lib/__tests__/audioPlayer.clock.test.ts.
 */
export async function steadyClock(app: App) {
  await app.page.evaluate(() => {
    type Clock = { base: number; since: number | null; tick: number | null };
    const clocks = new WeakMap<HTMLMediaElement, Clock>();
    const proto = HTMLAudioElement.prototype;
    const of = (a: HTMLMediaElement): Clock => {
      let c = clocks.get(a);
      if (!c) clocks.set(a, (c = { base: 0, since: null, tick: null }));
      return c;
    };
    const end = (a: HTMLMediaElement) => (Number.isFinite(a.duration) && a.duration > 0 ? a.duration : Infinity);
    const now = (a: HTMLMediaElement) => {
      const c = of(a);
      return Math.min(end(a), c.since === null ? c.base : c.base + (performance.now() - c.since) / 1000);
    };
    const stop = (a: HTMLMediaElement) => {
      const c = of(a);
      c.base = now(a);
      c.since = null;
      if (c.tick !== null) window.clearInterval(c.tick);
      c.tick = null;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return now(this);
      },
      set(this: HTMLMediaElement, v: number) {
        const c = of(this);
        c.base = Math.max(0, Math.min(end(this), v));
        if (c.since !== null) c.since = performance.now();
        this.dispatchEvent(new Event('seeking'));
        this.dispatchEvent(new Event('seeked'));
        this.dispatchEvent(new Event('timeupdate'));
      },
    });
    Object.defineProperty(proto, 'paused', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return of(this).since === null;
      },
    });
    Object.defineProperty(proto, 'seeking', { configurable: true, get: () => false });
    Object.defineProperty(proto, 'readyState', { configurable: true, get: () => 4 });
    proto.play = function (this: HTMLMediaElement) {
      const c = of(this);
      if (c.since === null) {
        if (now(this) >= end(this)) c.base = 0;
        c.since = performance.now();
        this.dispatchEvent(new Event('play'));
        this.dispatchEvent(new Event('playing'));
        c.tick = window.setInterval(() => {
          this.dispatchEvent(new Event('timeupdate'));
          if (now(this) >= end(this)) {
            stop(this);
            this.dispatchEvent(new Event('pause'));
            this.dispatchEvent(new Event('ended'));
          }
        }, 250);
      }
      return Promise.resolve();
    };
    // Another file (or none): back to its start, as a browser does.
    const load = proto.load;
    proto.load = function (this: HTMLMediaElement) {
      stop(this);
      of(this).base = 0;
      load.call(this);
    };
    proto.pause = function (this: HTMLMediaElement) {
      if (of(this).since === null) return;
      stop(this);
      this.dispatchEvent(new Event('pause'));
    };
  });
}

/** The Practice reader of `title` (its dialog: "Lyrics · Ferry Lights"). */
export const practiceReader = (app: App, title: string) =>
  app.page.getByRole('dialog', { name: new RegExp(` · ${title}$`) }).filter({ visible: true });

/** Repertoire → the song's page → Practice: the reader, full screen. */
export async function practise(app: App, title: string) {
  await openRepertoire(app);
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
  await app.settle();
  const r = practiceReader(app, title);
  await expect(r).toBeVisible();
  return r;
}

/**
 * The block 3 screenshot of a case on this device project:
 * `e2e/.results/shots/<case>[-<state>]-<project>.png` (CI uploads the folder).
 */
export async function caseShot(app: App, project: string, name: string) {
  const dir = fileURLToPath(new URL('../.results/shots/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  await app.page.screenshot({ path: `${dir}${name}-${project}.png` });
}

/** A one-page PDF with a few lines of text (a score to show; no dependency). */
export function tinyPdf(lines: string[]): Buffer {
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 28 : 16} Tf 60 ${740 - i * 44} Td (${l.replace(/[()\\]/g, '')}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** A stand-in for an outside player (YouTube, Spotify): the suite never reaches the internet. */
export async function stubPlayer(app: App, url: string, label: string) {
  await app.page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#111;color:#eee;font:14px sans-serif">${label}</body>`,
    }),
  );
}
