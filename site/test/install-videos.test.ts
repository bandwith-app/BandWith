/**
 * No install guides on /get/: both apps come from their store now (Google Play
 * since the APK was retired, docs/plans/apk-to-play.md; the App Store since
 * the TestFlight beta ended), so there is nothing to watch before installing.
 * No video, no "Watch how it goes" link, in any site language.
 */
import { describe, expect, it as test } from 'vitest';
import { JSDOM } from 'jsdom';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const REL = 'get/index.html';

describe('no install guide videos on /get/', () => {
  for (const lang of ['en', 'it', 'es'] as const) {
    test(`${lang}: no video, no link to one`, () => {
      const html = finalizePage(englishPage(REL), REL, lang);
      const doc = new JSDOM(html).window.document;
      expect(doc.querySelectorAll('video')).toHaveLength(0);
      expect(doc.querySelector('.gdoor__watch')).toBeNull();
      for (const id of ['watch', 'watch-ios', 'watch-android']) expect(doc.getElementById(id), `#${id}`).toBeNull();
      expect(html).not.toContain('/videos/install/');
    });
  }
});
