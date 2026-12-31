/**
 * The site goes online with the web app, while the stores may still give the version before (owner, 12-27): every
 * sentence is true in that window, store by store, and after it. Two switches: STORE_HAS_V2 in content/release.ts.
 */
import { spawnSync } from 'child_process';
import path from 'path';
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import { V2_PAGES, finalizePage } from '../tools/i18n';
import { INDEXED, PAGE_LD_APP, WEB_APP, llmsTxt } from '../tools/seo';
import { PAGES, englishPage } from '../tools/pages';
import { STORE_HAS_V2, STORE_HAS_V21, STORE_HAS_V22, V2, V21, V22, V2_FEATURES, updateV2, whereV22, type StoreHas } from '../src/content/release';
import { LANGS, type Lang } from '../src/i18n/langs';

const STATES: StoreHas[] = [{ ios: false, android: false }, { ios: true, android: false }, { ios: false, android: true }, { ios: true, android: true }];
const now = { ...STORE_HAS_V2 };
const now21 = { ...STORE_HAS_V21 }, now22 = { ...STORE_HAS_V22 };
afterEach(() => { Object.assign(STORE_HAS_V2, now); Object.assign(STORE_HAS_V21, now21); Object.assign(STORE_HAS_V22, now22); });
const name = (s: StoreHas) => `App Store ${s.ios ? 'has' : 'waits for'} 2.0, Google Play ${s.android ? 'has' : 'waits for'} it`;
type Node = Record<string, unknown>;
const read = (rel: string, lang: Lang) => {
  const misses = new Map<string, Set<string>>();
  const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang, misses)).window.document;
  const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as Node[];
  const ld = JSON.stringify(graph);
  doc.querySelectorAll('script, style').forEach((x) => x.remove());
  return { doc, graph, ld, misses: [...misses.keys()], text: `${doc.title} ${[...doc.querySelectorAll('meta[content]')].map((m) => m.getAttribute('content')).join(' ')} ${doc.body.textContent}`.replace(/\s+/g, ' ') };
};
/** "2.0 is in this store", said in one sentence; "arrives as an update from" is not that. */
const SAYS: Record<keyof StoreHas, RegExp> = {
  ios: /\b2\.0 [^.]*\b(?:is out|è uscita|ya está)\b[^.]*App Store/,
  android: /\b2\.0 [^.]*\b(?:is out|è uscita|ya está)\b[^.]*Google Play/,
};

describe('where 2.0 is', () => {
  for (const s of STATES) it(`${name(s)}: every page, the schema and llms.txt say so, in three languages`, () => {
    // What's new speaks of 2.2: its stores in the same state.
    Object.assign(STORE_HAS_V2, s);
    Object.assign(STORE_HAS_V21, s);
    Object.assign(STORE_HAS_V22, s);
    const both = s.ios && s.android;
    for (const rel of INDEXED) for (const lang of LANGS) {
      const p = read(rel, lang), at = `${lang} ${rel}`;
      expect(p.misses, at).toEqual([]);
      for (const store of ['ios', 'android'] as const) if (!s[store]) for (const words of [p.text, p.ld]) expect(words, `${at}: ${store}`).not.toMatch(SAYS[store]);
      expect(!!p.doc.querySelector('.v2n'), at).toBe(!both && V2_PAGES.test(rel));
      expect(p.doc.querySelector('[data-v2]'), at).toBeNull();
      const app = p.graph.find((n) => n['@id'] === PAGE_LD_APP)!, web = p.graph.find((n) => n['@id'] === WEB_APP)!;
      expect([app.softwareVersion, app.datePublished], at).toEqual(both ? [V22.version, V22.day] : [undefined, undefined]);
      expect([web.softwareVersion, web.datePublished], at).toEqual([V22.version, V22.day]);
      expect((web.featureList as string[]).length).toBe(V2_FEATURES.length);
      expect((app.featureList as string[]).length === V2_FEATURES.length, at).toBe(both);
    }
    expect(llmsTxt()).toContain(whereV22());
    if (!both) expect(llmsTxt()).not.toMatch(/same number on phones/);
    for (const rel of ['index.html', 'whats-new/index.html', 'get/index.html']) expect(read(rel, 'en').text).toMatch(both && rel === 'get/index.html' ? /Every feature, Live offline/ : both ? /is out in the App Store, on Google Play and on the web/ : /as an update/);
  }, 120_000);

  it('until both stores have 2.2 the mobile app is 2.1 and the web app is 2.2', () => {
    Object.assign(STORE_HAS_V21, { ios: true, android: true });
    for (const s of STATES) {
      Object.assign(STORE_HAS_V22, s);
      for (const lang of LANGS) {
        const { graph, misses } = read('whats-new/index.html', lang);
        const of = (id: string) => { const n = graph.find((x) => x['@id'] === id)!; return [n.softwareVersion, n.datePublished]; };
        const v = s.ios && s.android ? V22 : V21;
        expect(misses).toEqual([]);
        expect(of(PAGE_LD_APP), JSON.stringify(s)).toEqual([v.version, v.day]);
        expect(of(WEB_APP), JSON.stringify(s)).toEqual([V22.version, V22.day]);
      }
    }
  });

  it('Get says it door by door', () => {
    const facts = (id: string) => [...read('get/index.html', 'en').doc.querySelectorAll(`#${id} li`)].map((x) => x.textContent!.trim());
    Object.assign(STORE_HAS_V2, { ios: false, android: true });
    expect(facts('ios')).toContain('BandWith 2.0 arrives as an update');
    expect(facts('ios').join()).not.toMatch(/Every feature/);
    expect(facts('android')).toContain('Every feature, Live offline and Bluetooth sync');
    expect(facts('android').join()).not.toMatch(/arrives as an update/);
    expect(facts('web')).toContain('BandWith 2.0 is already here');
  });

  it('what a phone gets only with 2.0 says so in its own answer, wherever the answer is quoted', () => {
    const faq = read('faq/index.html', 'en').doc;
    for (const q of ['Can a song have a different key in one setlist?', 'Can I keep my own version of a band’s song?', 'Can I add PDF sheet music to a song?', 'How do I stop calls and notifications during a gig?', 'What if I change a quote after the client accepted it?']) {
      const d = [...faq.querySelectorAll('details')].find((x) => x.querySelector('summary')!.textContent!.includes(q));
      expect(d?.textContent, q).toMatch(/version 2\.0/);
    }
  });

  it('"How do I update?" never says the update is in the store before it is', () => {
    expect(updateV2({ ios: false, android: false })).toMatch(/can take a few days to offer it/);
    expect(updateV2({ ios: true, android: true })).toMatch(/^On a phone or a tablet the update comes from/);
  });

  it('the publish guard asks the day, not the stores', () => {
    const guard = (day: string) => spawnSync('bash', [path.resolve(__dirname, '../../scripts/site-publish-guard.sh'), day], { encoding: 'utf8' }).status;
    expect(guard(V2.day)).toBe(0);
    expect(STATES).toContainEqual(now);
  });
});

describe('the icons', () => {
  it('every icon a page points at is in that page: the bar that closes in Instagram\u2019s and Facebook\u2019s browser too', () => {
    for (const rel of Object.values(PAGES)) {
      const html = englishPage(rel);
      const missing = [...new Set([...html.matchAll(/href="#(i-[\w-]+)"/g)].map((m) => m[1]))].filter((id) => !html.includes(`id="${id}"`));
      expect(missing, rel).toEqual([]);
      if (html.includes('data-iab-close')) expect(html, rel).toMatch(/data-iab-close><svg[^>]*><path/);
    }
  }, 60_000);
});
