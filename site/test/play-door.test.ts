/**
 * APK → Google Play (docs/plans/apk-to-play.md): the Android door is the Play
 * listing of fun.bandwith.app on every page and in every site language. The
 * GitHub APK is retired: no page links to it or tells people to download it.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { englishPage, PAGES } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { APP_STORE_URL } from '../../src/lib/storeBanner';
import { PLAY_URL, playUrlFrom } from '../src/content/site';
import { platformOf } from '../src/core/track';
import { ALL_ANSWERS } from '../src/content/answers';

const APK_LINK = /releases\/latest\/download\/BandWith\.apk|\.apk\b/i;

describe('the Android door is Google Play', () => {
  it('PLAY_URL is the Play listing of the Play build', () => {
    expect(PLAY_URL).toBe('https://play.google.com/store/apps/details?id=fun.bandwith.app');
  });

  it('a click on it counts as Android', () => {
    expect(platformOf(PLAY_URL)).toEqual({ platform: 'android', spot: '' });
    expect(platformOf(playUrlFrom('get_page', 'android_button'))).toEqual({ platform: 'android', spot: '' });
  });

  it('a link from the site tells Play where the install came from (install referrer, as the smart banner does)', () => {
    const u = new URL(playUrlFrom('get_page', 'android_button'));
    expect(u.origin + u.pathname).toBe('https://play.google.com/store/apps/details');
    expect(u.searchParams.get('id')).toBe('fun.bandwith.app');
    expect(Object.fromEntries(new URLSearchParams(u.searchParams.get('referrer') ?? ''))).toEqual({
      utm_source: 'bandwith_web', utm_medium: 'get_page', utm_content: 'android_button',
    });
  });

  for (const lang of ['en', 'it', 'es'] as const) {
    for (const rel of Object.values(PAGES)) {
      it(`${lang} ${rel}: no APK link, no APK in the text`, () => {
        const html = finalizePage(englishPage(rel), rel, lang);
        expect(html).not.toMatch(APK_LINK);
        const doc = new JSDOM(html).window.document;
        doc.querySelectorAll('script, style').forEach((n) => n.remove());
        expect(doc.body.textContent ?? '').not.toMatch(/\bAPK\b/);
        expect(doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '').not.toMatch(/\bAPK\b/);
      });
    }

    it(`${lang} /get/: the Android button opens Google Play, with where it came from`, () => {
      const rel = 'get/index.html';
      const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
      const a = doc.querySelector('a[data-door="android"]');
      expect(a?.getAttribute('href')).toBe(playUrlFrom('get_page', 'android_button'));
    });
  }

  it('wherever a page opens Google Play it opens the App Store too, and says no other way in for Apple', () => {
    for (const lang of ['en', 'it', 'es'] as const) for (const rel of Object.values(PAGES)) {
      const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
      const to = (url: string) => doc.querySelectorAll(`a[href^="${url}"]`).length;
      expect(to(APP_STORE_URL), `${lang} ${rel}`).toBe(to(PLAY_URL));
      if (rel === 'get/index.html') {
        expect(to(APP_STORE_URL)).toBe(2); // the door, and the footer's line
        const [ios, android] = ['ios-store', 'android'].map((d) => doc.querySelector(`a[data-door="${d}"]`)!);
        expect(ios.className).toBe(android.className);
        expect(platformOf(ios.getAttribute('href')!)?.platform).toBe('ios');
      }
      const ld = doc.querySelector('script[type="application/ld+json"]')?.textContent ?? '';
      expect(ld.includes(`"${APP_STORE_URL}"`), `${lang} ${rel}`).toBe(ld.includes(`"${PLAY_URL}"`));
      expect(doc.documentElement.innerHTML, `${lang} ${rel}`).not.toMatch(/testflight|on its way to the App Store|Apple app on its way|Apple soon|Start in Safari|use the browser for now|sull.App Store: finché|arrivando sull|App Apple in arrivo|llegando a la App Store|en camino a la App Store|Apple en camino/i);
    }
  }, 60_000); // every page in three languages: slow on a busy runner

  it('the FAQ answer says Google Play', () => {
    const text = JSON.stringify(ALL_ANSWERS());
    expect(text).not.toMatch(/\bAPK\b/);
    expect(text).toMatch(/Google Play/);
  });
});
