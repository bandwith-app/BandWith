/**
 * The menu (the new site, 12-11): one list in the header that is also the
 * phone's menu (the burger opens it, core/frame.ts), and the footer that lists
 * every tool by group. One information architecture for both:
 * - three verbs in the order of a band's week, then "Built in"; the pages keep
 *   their names;
 * - the header (12-26): Features, Free tools, Pricing, Guides, Log in, and
 *   Start free. The Academy is on the home, in the footer and on /guides/.
 * Behaviour (open, close, keyboard, focus, current page): e2e/site/menu.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { CHANNELS, GROUPS, MENU, bySlug, channelsOf } from '../src/content/features';
import { PAGES as FILES, englishPage } from '../tools/pages';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';

const SITE = path.resolve(__dirname, '..');
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('information architecture', () => {
  it('three verbs in the order of a band’s week, then Built in, each with its promise and its pages', () => {
    expect(MENU.map((g) => [g.no, g.name, g.promise, g.slugs.map((s) => bySlug(s)!.name)])).toEqual([
      ['01', 'Book & get paid', 'From the first quote to the last payout.', ['Calendar & gigs', 'Quotes & contracts', 'Fees & payouts']],
      ['02', 'Line up the band', 'One date, the right players, one conversation.', ['Rehearsals & polls', 'Members, subs & gear', 'Band chat']],
      ['03', 'Play the show', 'The same song on every phone, signal or not.', ['Songs & setlists', 'Live', 'Stage plot & rider']],
      ['Always', 'Built in', 'True on every page above.', ['Privacy by role', 'Every device']],
    ]);
  });

  it('puts every page in exactly one group, and the page knows its group', () => {
    const all = MENU.flatMap((g) => g.slugs);
    expect([...all].sort()).toEqual(CHANNELS.map((c) => c.slug).sort());
    expect(new Set(all).size).toBe(11);
    for (const g of MENU) for (const c of channelsOf(g)) expect(c.group, c.slug).toBe(g.name);
    expect(GROUPS).toEqual(MENU.map((g) => g.name));
  });

  it('a feature page leads back to the app page, where its group is an act', () => {
    for (const c of CHANNELS) {
      const doc = new JSDOM(englishPage(`features/${c.slug}/index.html`)).window.document;
      expect(doc.querySelector('.hero .back')!.getAttribute('href'), c.slug).toBe('/app/');
      expect(doc.body.dataset.section, c.slug).toBe('app');
    }
    const app = new JSDOM(englishPage('app/index.html')).window.document;
    expect([...app.querySelectorAll('.act')].map((a) => [...a.querySelectorAll('.tool')].map((t) => (t as HTMLElement).dataset.s))).toEqual(MENU.map((g) => g.slugs));
  });

  it('Italian and Spanish have the groups and their promises', () => {
    for (const g of MENU) for (const [lang, d] of [['it', IT], ['es', ES]] as const) {
      expect(d[g.name], `${lang}: ${g.name}`).toBeTruthy();
      expect(d[g.promise], `${lang}: ${g.promise}`).toBeTruthy();
    }
  });
});

describe('the header', () => {
  const nav = (rel: string) => new JSDOM(englishPage(rel)).window.document.querySelector('header.nav')!;

  it('Features, Free tools, Pricing, Guides, then Log in; Start free beside it', () => {
    const n = nav('index.html');
    expect([...n.querySelectorAll('#menu > a')].map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Features', '/app/'], ['Free tools', '/free-tools/'], ['Pricing', '/pricing/'], ['Guides', '/guides/'], ['Log in', 'https://app.bandwith.fun/?bw_screen=sign-in'],
      // seen only where Start free opens a store (html[data-store])
      ['Use it in your browser', 'https://app.bandwith.fun/?start=signup&src=site-menu'],
    ]);
    expect(text(n.querySelector(':scope > a.btn[data-web-cta]'))).toBe('Start free');
    expect(n.querySelectorAll(':scope > a.btn')).toHaveLength(1);
    const b = n.querySelector('#burger')!;
    expect([b.getAttribute('aria-controls'), b.getAttribute('aria-expanded'), b.getAttribute('aria-label')]).toEqual(['menu', 'false', 'Menu']);
  });

  it('is the same on every page', () => {
    const first = nav('index.html').outerHTML;
    for (const rel of Object.values(FILES)) expect(nav(rel).outerHTML, rel).toBe(first);
  });
});

describe('the section you are on, and the two lists behind the menu', () => {
  const doc = (rel: string) => new JSDOM(englishPage(rel)).window.document;
  const section = (rel: string) => { const d = doc(rel).body.dataset; return d.section ?? d.page; };
  const hub = (rel: string) => [...doc(rel).querySelectorAll('[data-hub] a')].map((a) => a.getAttribute('href')!.replace(/#.*/, ''));
  const names = [...doc('index.html').querySelectorAll<HTMLElement>('[data-nav-page]')].map((a) => a.dataset.navPage);

  it('every page a list leads to exists, and lights that item of the menu (the transposer and the two calculators live in a guide)', () => {
    for (const [rel, name] of [['free-tools/index.html', 'free-tools'], ['guides/index.html', 'guides']] as const) {
      expect(names).toContain(name);
      expect(section(rel)).toBe(name);
      expect(hub(rel).length, rel).toBe(8);
      for (const href of hub(rel)) {
        const to = `${href.slice(1)}index.html`;
        expect(Object.values(FILES), href).toContain(to);
        expect(section(to), href).toBe(href.startsWith('/guides/') ? 'guides' : name);
      }
    }
  });
  it('a link to a calculator lands on it', () => {
    const links = [...doc('free-tools/index.html').querySelectorAll('[data-hub] a[href*="#"]')].map((a) => a.getAttribute('href')!.split('#'));
    expect(links).toHaveLength(3);
    for (const [path_, id] of links) expect(doc(`${path_.slice(1)}index.html`).getElementById(id), path_).not.toBeNull();
  });
  it('no tool and no guide is left out: every page under /templates/, /guides/ and /compare/, and the two makers', () => {
    const all = new Set([...hub('free-tools/index.html'), ...hub('guides/index.html')]);
    for (const rel of Object.values(FILES).filter((f) => /^(templates\/.+|guides\/.+|compare\/.*|stage-plot-maker|setlist-maker|band-management-app)\/?index\.html$|^(stage-plot-maker|setlist-maker|band-management-app)\//.test(f)))
      expect([...all], rel).toContain(`/${rel.replace('index.html', '')}`);
  });
  it('the Academy, off the menu, is one tap from the home, the guides and every footer', () => {
    for (const rel of ['index.html', 'guides/index.html']) expect(doc(rel).querySelector('main [href^="https://app.bandwith.fun/academy/"], main [action^="https://app.bandwith.fun/academy/"]'), rel).not.toBeNull();
    for (const rel of Object.values(FILES)) expect(doc(rel).querySelector('footer a[href="https://app.bandwith.fun/academy/en/"]'), rel).not.toBeNull();
  });
});

describe('the footer', () => {
  it('lists every tool by group, in the menu’s order, then BandWith’s own pages', () => {
    const doc = new JSDOM(englishPage('features/money/index.html')).window.document;
    const groups = [...doc.querySelectorAll('footer.ft .ft1 > section')];
    expect(groups.slice(0, MENU.length).map((g) => [text(g.querySelector('h2')), [...g.querySelectorAll('a')].map((a) => a.getAttribute('href'))]))
      .toEqual(MENU.map((g) => [g.name, channelsOf(g).map((c) => `/features/${c.slug}/`)]));
    expect(groups.slice(MENU.length).map((g) => text(g.querySelector('h2')))).toEqual(['Free tools and guides', 'BandWith']);
  });
});

describe('the old menu is gone', () => {
  it('no sheet, no features panel, no preview, in markup, script or styles', () => {
    const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? files(p) : [p]; });
    const html = Object.values(FILES).map((rel) => englishPage(rel)).join('');
    expect(html).not.toMatch(/data-menu|nav__deck|sheet__|data-features-panel/);
    const pages = files(path.join(SITE, 'src/pages')).map((f) => readFileSync(f, 'utf8')).join('');
    expect(pages).not.toMatch(/styles\/menu\.css|ui\/nav'/);
  });
});
