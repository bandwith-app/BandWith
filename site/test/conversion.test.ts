/**
 * The path to sign-up (site review, 2026-11-23):
 * - the home hero says what BandWith is, for whom, and that it is free, and
 *   its main button opens the web app's Create account;
 * - every link to the app's sign-up says which spot of the site it is (`src`);
 * - one label per destination: "Start free" for the main call to action (a
 *   store on a phone or a tablet, test/start-door.test.ts), "Get the app"
 *   for the Get page;
 * - "What is BandWith?" comes right after the prices (the new home, 12-11);
 * - the trust line says only what the app really offers;
 * - "Made by" is ready and switched off.
 * In a browser, per device: e2e/site/conversion.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';
import path from 'path';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage, translatorFor } from '../tools/i18n';
import { translateTree } from '../src/i18n/translate';
import { APP_URL, MADE_BY, SIGNUP_SPOTS, STAGE_DEMO_URL, signupUrl } from '../src/content/site';
import { madeBy } from '../src/content/render';

const SITE = path.resolve(__dirname, '..');
const read = (f: string) => readFileSync(path.join(SITE, f), 'utf8');
const FILES = Object.values(PAGES);
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const page = (rel: string, lang: 'en' | 'it' | 'es' = 'en') => new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;

describe('home hero', () => {
  const doc = page('index.html');
  const hero = doc.querySelector('.hero')!;

  it('keeps its headline: "Band with a plan" (the word changes with the buttons under it)', () => {
    expect(text(hero.querySelector('h1'))).toBe('Band with a plan');
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect([...hero.querySelectorAll('#pick button')].map(text)).toEqual(['a plan', 'a page', 'a sub', 'an agency']);
  });

  it('says what it is, for whom, and that it is free', () => {
    expect(text(hero.querySelector('#say b'))).toBe('The free app for gigging bands.');
    expect(text(hero.querySelector('#say'))).toBe(
      'The free app for gigging bands. Book gigs, send quotes, plan rehearsals, share the setlist and pay the players, in one place for the bandleader and every musician.',
    );
  });

  it('the main button opens the web app on Create account, from the hero', () => {
    const primary = hero.querySelector<HTMLAnchorElement>('.cta #cta[data-web-cta]')!;
    expect(text(primary)).toBe('Start free');
    expect(primary.getAttribute('href')).toBe(signupUrl('site-hero'));
    expect(signupUrl('site-hero')).toBe('https://app.bandwith.fun/?start=signup&src=site-hero');
    expect(hero.querySelector('.cta')!.firstElementChild).toBe(primary);
  });

  it('the app itself is right under the title, and what 2.0 brings is one link away from the app page', () => {
    expect([...doc.querySelectorAll('main > section')][1].id).toBe('peek');
    expect(doc.getElementById('new')).not.toBeNull();
    expect(page('app/index.html').querySelector('.hero a[href="/#new"]')).not.toBeNull();
  });

  it('the demo link lands on "You lead. They follow.", with the Stage demo right under it', () => {
    expect(STAGE_DEMO_URL).toBe('/features/stage/#try');
    const stage = page('features/stage/index.html');
    const target = stage.getElementById('try')!;
    expect(target.querySelector('h2')!.textContent).toBe('You lead.They follow.');
    expect(target.querySelector('#try-demo [data-stage-demo]')).not.toBeNull();
  });

  it('official (12-11): no waitlist button anywhere, the sign-up is always the way in', () => {
    for (const rel of FILES) expect(page(rel).querySelector('.cta-full, a[href*="#waitlist"]'), rel).toBeNull();
    expect(read('src/look/frame.css')).not.toContain('is-full');
  }, 60_000); // every page is built here: slow on a busy runner

  for (const lang of ['it', 'es'] as const) {
    it(`/${lang}/: the same links, the site ones in ${lang}`, () => {
      const h = page('index.html', lang).querySelector('.hero')!;
      expect(h.querySelector('[data-web-cta]')!.getAttribute('href')).toBe(signupUrl('site-hero'));
      expect(text(h.querySelector('#say b'))).not.toBe('The free app for gigging bands.');
    });
  }
});

describe('every link to the app’s sign-up names its spot', () => {
  const links = FILES.flatMap((rel) =>
    [...page(rel).querySelectorAll<HTMLAnchorElement>('a[href]')]
      .filter((a) => a.getAttribute('href')!.startsWith(APP_URL) && /[?&]start=signup/.test(a.getAttribute('href')!))
      .map((a) => ({ rel, href: a.getAttribute('href')!, src: new URL(a.getAttribute('href')!).searchParams.get('src'), a })));

  it('each one carries a src from the list (content/site.ts), never a bare "site"', () => {
    // Community and Agencies show what is not built: they keep the header's link and add none of their own.
    const previews = FILES.filter((rel) => /^(community|agencies)\//.test(rel)).length;
    expect(links.length).toBeGreaterThan((FILES.length - previews) * 2 - 1 + previews);
    for (const l of links) expect(SIGNUP_SPOTS as readonly (string | null)[], `${l.rel}: ${l.href}`).toContain(l.src);
    for (const l of links) expect(l.href, l.rel).toBe(signupUrl(l.src as (typeof SIGNUP_SPOTS)[number]));
  });

  it('the src says where the link is', () => {
    const where = (l: (typeof links)[number]) =>
      l.a.closest('.hero') ? 'site-hero' : l.a.closest('#menu') ? 'site-menu' : l.a.closest('.nav') ? 'site-nav' : l.a.closest('#end') ? 'site-footer' : l.a.closest('#web') ? 'site-get-web' : l.a.closest('#ios') ? 'site-get-ios' : l.a.closest('[data-rp-next]') ? 'site-poll' : l.a.closest('.prplans') ? 'site-pricing' : 'elsewhere';
    for (const l of links) expect(l.src, `${l.rel}: ${text(l.a)}`).toBe(where(l));
  });

  it('every page has the header one; the pages with a big hero their hero one; the home its last screen, the Get page its web door, Rehearsals the poll’s next step', () => {
    for (const rel of FILES) {
      const own = links.filter((l) => l.rel === rel && !l.a.matches('.viaweb')).map((l) => l.src).sort();
      const hero = rel === 'index.html' || rel === 'app/index.html' || /^(features|band-management-app|bring-your-band|compare|guides|stage-plot-maker|setlist-maker|sheet-music-app|templates)\//.test(rel) ? ['site-hero'] : [];
      const extra = rel === 'index.html' ? ['site-footer'] : rel === 'get/index.html' ? ['site-get-ios', 'site-get-web'] : rel === 'features/rehearsals-polls/index.html' ? ['site-poll'] : rel === 'pricing/index.html' ? ['site-pricing'] : [];
      expect(own, rel).toEqual(['site-nav', ...hero, ...extra].sort());
    }
  });

  it('the Italian and Spanish pages link the same addresses', () => {
    for (const lang of ['it', 'es'] as const) {
      const hrefs = [...page('get/index.html', lang).querySelectorAll('a[href*="start=signup"]')].map((a) => a.getAttribute('href')).sort();
      expect(hrefs).toEqual(['site-get-ios', 'site-get-web', 'site-menu', 'site-nav'].map((s) => signupUrl(s as (typeof SIGNUP_SPOTS)[number])));
    }
  });
});

describe('one label for each call to action', () => {
  const all = FILES.concat('404.html').flatMap((rel) => [...page(rel).querySelectorAll<HTMLAnchorElement>('a[href]')].map((a) => ({ rel, a, href: a.getAttribute('href')!, label: text(a) })));

  it('"Get the beta" is no longer a button: the Get page is "Get the app" wherever a link leads to it', () => {
    expect(all.filter((l) => /get the beta/i.test(l.label)).map((l) => `${l.rel}: ${l.label}`)).toEqual([]);
    const toGet = all.filter((l) => l.href === '/get/' && !l.a.closest('[data-lang-switch]'));
    expect(toGet.length).toBeGreaterThan(FILES.length - 1);
    expect([...new Set(toGet.map((l) => l.label))]).toEqual(['Get the app']);
  });

  it('the sign-up reads "Start free" everywhere: on a phone it opens a store, so no button says "in your browser"', () => {
    const cta = all.filter((l) => l.a.matches('[data-web-cta]') && l.href.includes('start=signup'));
    expect([...new Set(cta.map((l) => l.label))].sort()).toEqual(['Start free']);
    const end = cta.filter((l) => l.a.closest('#end'));
    expect(end).toHaveLength(1);
    expect(end[0].href).toBe(signupUrl('site-footer'));
  });
});

describe('"What is BandWith?" comes right after the prices', () => {
  it('in the page source: the plans, the questions, then the Academy', () => {
    const html = read('index.html');
    const at = (s: string) => { const i = html.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    expect(at('id="pricing"')).toBeLessThan(at('<!--@home-what-->'));
    expect(at('<!--@home-what-->')).toBeLessThan(at('id="guide"'));
    expect(html.match(/<!--@home-what-->/g)).toHaveLength(1);
  });

  it('on the built page it is the section after #pricing, with its first questions', () => {
    const doc = page('index.html');
    const what = doc.querySelector('#pricing')!.nextElementSibling!;
    expect(what.id).toBe('what');
    expect(what.querySelector('h2')!.innerHTML).toBe('What is<br>BandWith?');
    // 12-17 (BetaBloom review): what is not open yet (a page, a sub, an agency) comes after what works today and its answers.
    expect(what.nextElementSibling!.id).toBe('page');
    expect([...doc.querySelectorAll('main > section')].map((s) => s.id).filter((id) => ['patch', 'pricing', 'what', 'page', 'sub', 'agency', 'guide'].includes(id)))
      .toEqual(['patch', 'pricing', 'what', 'page', 'sub', 'agency', 'guide']);
    expect([...what.querySelectorAll('summary')].slice(0, 2).map(text)).toEqual(['Who is BandWith for?', 'Is BandWith free?']);
  });

  it('still without FAQPage markup on the home page (one URL per question: /faq/)', () => {
    const types = (rel: string) => (JSON.parse(page(rel).querySelector('script[type="application/ld+json"]')!.textContent!)['@graph'] as { '@type': string | string[] }[]).flatMap((n) => n['@type']);
    expect(types('index.html')).not.toContain('FAQPage');
    expect(types('faq/index.html')).toContain('FAQPage');
    expect(types('get/index.html')).toContain('FAQPage');
  });
});

describe('trust line on the Get page', () => {
  const LINE = 'Free to start, no card. Updated every week, and your data stays yours: export a copy or delete your account anytime.';

  it('is written once, with the doors', () => {
    const doc = page('get/index.html');
    expect([...doc.querySelectorAll('[data-trust]')]).toHaveLength(1);
    expect(text(doc.querySelector('[data-doors] [data-trust] .gtrust__line'))).toBe(LINE);
  });

  it('promises only what the app does: its privacy policy names both tools', () => {
    // The app's own pages (read only): if export or deletion ever leave Settings, this line has to change too.
    const policy = readFileSync(path.resolve(SITE, '../public/legal/privacy.html'), 'utf8');
    expect(policy).toContain('Export my data');
    expect(policy).toContain('Settings › Privacy &amp; account › Delete account');
    expect(policy).toContain('You can export your data or delete your account at any time from Settings.');
  });
});

describe('"Made by" is ready, and off', () => {
  it('is switched off, with no name, role or address in the code', () => {
    expect(MADE_BY).toEqual({ on: false, name: '', role: '', contact: '' });
    expect(madeBy()).toBe('');
  });

  it('nothing of it is on any page', () => {
    for (const rel of FILES) {
      const html = englishPage(rel);
      expect(html, rel).not.toContain('gtrust__by');
      expect(html, rel).not.toContain('<!--@made-by-->');
      // The home's founders section is its own ("Made by two people who play"); the trust line's slot stays empty.
      expect(rel === 'index.html' ? html.replace(/<section class="who">[\s\S]*?<\/section>/, '') : html, rel).not.toMatch(/Made by/);
    }
    expect(read('get/index.html')).toContain('<!--@made-by-->');
  });

  // Placeholders, not a person: the owner fills the real ones in content/site.ts.
  const sample = { on: true, name: 'Name Surname', role: 'bass player in a wedding band', contact: 'someone@example.com' };

  it('filled in and on: one line, with a way to write', () => {
    expect(madeBy(sample)).toBe(
      '<p class="gtrust__by">Made by <b>Name Surname</b>, bass player in a wedding band. Write to me: <a href="mailto:someone@example.com">someone@example.com</a></p>',
    );
    expect(madeBy({ ...sample, contact: 'https://example.com/contact' })).toContain('<a href="https://example.com/contact">example.com/contact</a>');
    expect(madeBy({ ...sample, name: '<b>x</b>' })).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('stays off while any slot is empty, or the switch is off', () => {
    expect(madeBy({ ...sample, on: false })).toBe('');
    for (const k of ['name', 'role', 'contact'] as const) expect(madeBy({ ...sample, [k]: '  ' }), k).toBe('');
  });

  it('has its Italian and Spanish sentence', () => {
    for (const [lang, start] of [['it', 'Fatto da <b>Name Surname</b>, '], ['es', 'Hecho por <b>Name Surname</b>, ']] as const) {
      const doc = new JSDOM(`<body>${madeBy(sample)}</body>`).window.document;
      const t = translatorFor(lang);
      t.misses.clear();
      translateTree(doc.body, t);
      expect([...t.misses], lang).toEqual([]);
      expect(doc.body.innerHTML, lang).toContain(start);
      expect(doc.body.innerHTML, lang).toContain('<a href="mailto:someone@example.com">someone@example.com</a>');
    }
  });
});
