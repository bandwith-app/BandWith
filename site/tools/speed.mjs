#!/usr/bin/env node
/**
 * What a phone feels: largest paint, layout shift and weight, the middle of three runs, with a slow phone and a slow network.
 *   node site/tools/speed.mjs                       the build in site/dist, five pages
 *   node site/tools/speed.mjs https://bandwith.fun /,/features/songs/
 * Exit 1 when a page paints after 2.5 s or moves more than 0.1 (Google's own "good").
 */
import { chromium } from '@playwright/test';
import { serve } from './serve.mjs';

const at = process.argv[2], own = at ? null : await serve();
const origin = at ?? own.origin, paths = (process.argv[3] ?? '/,/whats-new/,/features/songs/,/features/stage/,/band-management-app/,/get/').split(',');
const browser = await chromium.launch();
let slow = false;
try {
  for (const p of paths) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
      const page = await context.newPage(), cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200e3, uploadThroughput: 94e3 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      let bytes = 0;
      cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
      await page.addInitScript(() => {
        window.__lcp = 0; window.__cls = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(origin + p, { waitUntil: 'load', timeout: 90_000 });
      await page.waitForTimeout(2500);
      const first = bytes, lcp = await page.evaluate(() => window.__lcp), height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 700) { await page.evaluate((to) => scrollTo(0, to), y); await page.waitForTimeout(110); }
      await page.waitForTimeout(1800);
      runs.push({ lcp, first, all: bytes, cls: await page.evaluate(() => window.__cls) });
      await context.close();
    }
    const mid = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
    const bad = mid('lcp') > 2500 || mid('cls') > 0.1;
    slow ||= bad;
    console.log(`${bad ? 'SLOW' : 'ok  '} ${p.padEnd(26)} paint ${(mid('lcp') / 1000).toFixed(2)} s   shift ${mid('cls').toFixed(3)}   first ${Math.round(mid('first') / 1024)} KB   to the end ${Math.round(mid('all') / 1024)} KB`);
  }
} finally { await browser.close(); own?.close(); }
process.exit(slow ? 1 : 0);
