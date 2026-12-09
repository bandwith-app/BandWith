/**
 * TestFlight → App Store: the Apple door is the App Store page of BandWith on
 * every page and in every site language, with the official "Download on the
 * App Store" badge as its button on /get/. The TestFlight beta is over: no
 * page links to it or tells people to install it. Its only mention left is
 * the line for people who tested the beta (/get/, "Is BandWith on the App
 * Store?"): install from the App Store, same account, TestFlight can go.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { existsSync } from 'fs';
import path from 'path';
import { englishPage, PAGES } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { APP_STORE_URL } from '../src/content/site';
import { platformOf } from '../src/core/track';
import { ALL_ANSWERS } from '../src/content/answers';
import { APP_STORE_URL as BANNER_URL, storeBadge } from '../../src/lib/storeBanner';

const PUBLIC = path.resolve(__dirname, '../public');
const GET = 'get/index.html';

describe('the Apple door is the App Store', () => {
  it('APP_STORE_URL is the App Store page, the same one as the smart banner', () => {
    expect(APP_STORE_URL).toBe('https://apps.apple.com/app/id6833975020');
    expect(APP_STORE_URL).toBe(BANNER_URL);
  });

  it('a click on it counts as iOS', () => {
    expect(platformOf(APP_STORE_URL)).toEqual({ platform: 'ios', spot: '' });
  });

  for (const lang of ['en', 'it', 'es'] as const) {
    for (const rel of Object.values(PAGES)) {
      it(`${lang} ${rel}: no TestFlight link, no TestFlight in the text`, () => {
        const html = finalizePage(englishPage(rel), rel, lang);
        expect(html).not.toContain('testflight.apple.com');
        const doc = new JSDOM(html).window.document;
        expect(doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '').not.toMatch(/TestFlight/);
        expect(doc.querySelector('meta[property="og:description"]')?.getAttribute('content') ?? '').not.toMatch(/TestFlight/);
        doc.querySelectorAll('script, style').forEach((n) => n.remove());
        // The one place that still names it: the answer for people who tested the beta.
        if (rel === GET) doc.querySelectorAll('.faq__list details').forEach((d) => { if (/App Store/.test(d.querySelector('summary')?.textContent ?? '')) d.remove(); });
        expect(doc.body.textContent ?? '').not.toMatch(/TestFlight/);
      });
    }

    it(`${lang} /get/: the Apple button is the official badge in ${lang}, and opens the App Store`, () => {
      const doc = new JSDOM(finalizePage(englishPage(GET), GET, lang)).window.document;
      const a = doc.querySelector('#ios a[data-door="ios"]');
      expect(a?.getAttribute('href')).toBe(APP_STORE_URL);
      expect(a?.classList.contains('gdoor__btn')).toBe(true);
      const badge = storeBadge('ios', lang);
      const img = a?.querySelector('img');
      expect(img?.getAttribute('src')).toBe(badge.src);
      expect(img?.getAttribute('alt')).toBe(badge.alt);
      expect(existsSync(path.join(PUBLIC, badge.src)), badge.src).toBe(true);
      // The artwork is the label: no other words in the button, and nothing to watch first.
      expect(a?.textContent?.trim()).toBe('');
      expect(doc.querySelector('#ios .gdoor__watch')).toBeNull();
    });

    it(`${lang} /get/: people who tested the beta are told what to do`, () => {
      const doc = new JSDOM(finalizePage(englishPage(GET), GET, lang)).window.document;
      const faq = [...doc.querySelectorAll('.faq__list details')].find((d) => /App Store/.test(d.querySelector('summary')?.textContent ?? ''));
      expect(faq, 'the App Store question').toBeDefined();
      const answer = faq!.querySelector('p')!.textContent ?? '';
      expect(answer).toMatch(/App Store/);
      expect(answer).toMatch(/TestFlight/);
    });
  }

  it('the English answer for testers: App Store, the same account, TestFlight can be deleted', () => {
    const doc = new JSDOM(finalizePage(englishPage(GET), GET, 'en')).window.document;
    const text = doc.querySelector('.faq__list')!.textContent ?? '';
    expect(text).toContain('Is BandWith on the App Store?');
    expect(text).not.toContain('Do I need TestFlight');
    expect(text).toMatch(/same account/);
    expect(text).toMatch(/delete TestFlight/);
  });

  it('the FAQ answer says the App Store, not TestFlight', () => {
    const text = JSON.stringify(ALL_ANSWERS());
    expect(text).not.toMatch(/TestFlight/);
    expect(text).toMatch(/App Store/);
  });

  it('search engines get the App Store page as the download link', () => {
    const html = finalizePage(englishPage('index.html'), 'index.html', 'en');
    expect(html).toContain(`"downloadUrl":["${APP_STORE_URL}"`);
  });
});
