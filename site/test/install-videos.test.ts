/**
 * The install guides on /get/: every site language shows its own videos (EN at /get/, IT at /it/get/,
 * ES at /es/get/), wide on large screens and tall on phones, and every file they point to exists.
 * Android comes from Google Play since the APK was retired (docs/plans/apk-to-play.md), and
 * Apple from the App Store since BandWith is official (12-11): both install like any app, so the
 * guides (APK sideloading, TestFlight) left the page.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const REL = 'get/index.html';

describe('install guide videos on /get/', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: no install guide left (the stores install like any app)`, () => {
      const doc = new JSDOM(finalizePage(englishPage(REL), REL, lang)).window.document;
      expect(doc.querySelector('#watch, [id^="watch-"], a.gdoor__watch, video')).toBeNull();
    });
  }
});
