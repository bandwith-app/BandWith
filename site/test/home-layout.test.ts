/**
 * Home hero and "Eleven channels", rebuilt in order (owner, 12-05: "le più
 * incasinate … troppe cose ammassate una sopra l'altra"; chose Hero A and
 * Channels A from the mocks). Same words, same actions; what changed is the
 * order, so the markup is checked here and the geometry (nothing on top of
 * anything, at every size) in e2e/site/home-layout.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';
import path from 'path';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { GENERATED } from '../src/content/render';
import { CHANNELS, pad2 } from '../src/content/features';
import { PUSHES } from '../src/ui/heroScreen';
import { PAGES } from '../tools/pages';
import { DEVICES } from '../src/ui/demos/devices';

const SITE = path.resolve(__dirname, '..');
const doc = new JSDOM(finalizePage(englishPage('index.html'), 'index.html', 'en')).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const HERO_CSS = readFileSync(path.join(SITE, 'src/styles/hero.css'), 'utf8');

describe('home hero: copy and actions in three tiers', () => {
  const cta = doc.querySelector('.hero__cta')!;

  it('the two quiet links share one ruled line, after the app button', () => {
    const more = cta.querySelector('.hero__more')!;
    const links = more.querySelector('.hero__links')!;
    expect(links, '.hero__links').not.toBeNull();
    expect([...more.children].map((c) => c.className.split(' ').find((k) => k.startsWith('hero__')))).toEqual(['hero__apps', 'hero__links']);
    expect([...links.querySelectorAll('a')].map((a) => a.className)).toEqual(['hero__try', 'hero__film']);
  });
});

describe('home hero: the device, top to bottom, nothing on top of anything', () => {
  const fig = doc.querySelector('figure.hero__screen')!;

  it('label, notification, screen, tabs: in that order', () => {
    const parts = [...fig.children].map((c) => c.classList[0]);
    expect(parts).toEqual(['hero__where', 'toasts', 'crop', 'hero__picks']);
  });

  it('the channel label sits above the screen, not on it', () => {
    expect(fig.querySelector('[data-hero-crop] .crop__tag')).toBeNull();
    expect(text(fig.querySelector('.hero__where [data-hero-where]'))).toBe(PUSHES[0].where);
  });

  it('the first notification is in the page before any script, so its place is never empty', () => {
    const toast = fig.querySelector('[data-toasts] > li.toast')!;
    expect(toast).not.toBeNull();
    expect(text(toast.querySelector('b'))).toBe(PUSHES[0].title);
  });

  it('the notification is in the flow: no negative offsets pulling it over the screen', () => {
    const rule = HERO_CSS.match(/\n\.toasts \{([^}]*)\}/)![1];
    expect(rule).not.toMatch(/position:\s*absolute/);
    expect(rule).not.toMatch(/(top|left|right):\s*-/);
  });
});

describe('Eleven channels: an index beside the screen and the words', () => {
  const html = GENERATED['rack-home']();
  const rx = new JSDOM(`<div class="rx">${html}</div>`).window.document.querySelector('.rx')!;

  it('the index comes first, as a vertical tab list of the eleven channels', () => {
    const list = rx.firstElementChild!;
    expect(list.getAttribute('role')).toBe('tablist');
    expect(list.getAttribute('aria-orientation')).toBe('vertical');
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => text(t.querySelector('.rx__n')))).toEqual(CHANNELS.map((c) => `CH ${pad2(c.ch)}`));
    expect(tabs.map((t) => text(t.querySelector('.rx__t')))).toEqual(CHANNELS.map((c) => c.short));
  });

  it('no meters on resting channels: one level bar per row, lit on the picked one only', () => {
    expect(rx.querySelectorAll('.strip__meter, .strip__track').length).toBe(0);
    expect(rx.querySelectorAll('[role="tab"] .rx__lv').length).toBe(11);
  });

  it('the panel: screen, then the words; the page button first, the Guide after it', () => {
    const panel = rx.querySelector('#rx-panel')!;
    expect([...panel.children].map((c) => c.classList[1] ?? c.classList[0])).toEqual(['rx__crop', 'rx__copy']);
    const links = [...panel.querySelectorAll('.rx__links > a')].map((a) => a.classList.contains('rx__page') ? 'page' : 'guide');
    expect(links).toEqual(['page', 'guide']);
  });
});

/**
 * Public copy names devices generically (owner rule 12-04: phone, tablet,
 * computer; never iPhone, iPad, iOS). Approved 12-05 for the hero, the menu
 * and CH 11 "Every device"; the app is cross-platform.
 */
describe('generic device names in the hero, the menu and CH 11', () => {
  const BRANDS = /\b(iPhone|iPad|iOS|Surface Duo)\b/;
  const NAV = readFileSync(path.join(SITE, 'partials/nav.html'), 'utf8');
  const visible = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

  it('the hero says phone, tablet, computer', () => {
    const hero = doc.querySelector('.hero')!;
    expect(text(hero.querySelector('[data-hero-kicker]'))).toBe('Open beta · Phone · Tablet · Computer');
    expect(hero.querySelector('[data-hero-kicker]')!.getAttribute('data-cap-beta')).toBe('Private beta · Phone · Tablet · Computer');
    expect(text(hero.querySelector('.hero__apps'))).toBe('Get the phone or tablet app');
    expect(text(hero.querySelector('.hero__copy'))).not.toMatch(BRANDS);
  });

  it('the menu names no brand of device', () => {
    expect(visible(NAV)).not.toMatch(BRANDS);
    expect([...NAV.matchAll(/data-cap-beta="([^"]*)"/g)].map((m) => m[1])).toEqual(['Private beta · phone, tablet &amp; computer', 'Private beta · phone, tablet &amp; computer']);
  });

  it('CH 11 "Every device" names no brand of device', () => {
    const ch = CHANNELS.find((c) => c.ch === 11)!;
    for (const s of [ch.name, ch.line, ...ch.points]) expect(s, s).not.toMatch(BRANDS);
  });
});

/**
 * The rest of the site follows (owner 12-05, "Sì, toglili"): no device brand
 * in what a visitor reads or hears, in any language. Installing names the
 * store instead: Apple (the App Store), Android (Google Play), Web. Structured data for
 * search engines (JSON-LD operatingSystem) is not visitor copy.
 */
describe('generic device names on every page', () => {
  const BRANDS = /\b(iPhone|iPad|iOS|iPadOS|Surface Duo)\b|\bDuo (closed|book|laptop)\b/;
  const ATTRS = ['alt', 'aria-label', 'title', 'data-cap', 'data-alt', 'data-cap-beta', 'placeholder'];
  const readable = (d: Document) => {
    d.querySelectorAll('script, style, template').forEach((n) => n.remove());
    const attrs = [...d.querySelectorAll('*')].flatMap((el) => ATTRS.map((a) => el.getAttribute(a) ?? ''));
    const metas = [...d.querySelectorAll('meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]')].map((m) => m.getAttribute('content') ?? '');
    return [d.title, d.body.textContent ?? '', ...attrs, ...metas].join(' \n ');
  };
  for (const lang of ['en', 'it', 'es'] as const) {
    it(`${lang}: no iPhone, iPad, iOS or Surface Duo on any page`, () => {
      const found = Object.values(PAGES).flatMap((rel) => {
        const t = readable(new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document);
        return [...t.matchAll(new RegExp(BRANDS, 'g'))].map((m) => `${rel}: ${t.slice(Math.max(0, m.index! - 40), m.index! + 40).replace(/\s+/g, ' ')}`);
      });
      expect(found).toEqual([]);
    });
  }
  it('the device demo labels and notes, written by its script', () => {
    for (const d of DEVICES) for (const s of [d.label, d.note]) expect(s).not.toMatch(BRANDS);
  });
});
