/**
 * Device names (owner 12-05): the site says phone, tablet, computer, never a
 * brand, in the hero, the menu, the footer and every page in every language.
 * The new home's geometry (headline never over the pads, at every size) is
 * checked in a browser: e2e/site/home-layout.spec.ts.
 */
import { describe, expect, it, vi } from 'vitest';

// Every page built in every language: more than the default 5 s on a busy machine.
vi.setConfig({ testTimeout: 30_000 });
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';
import path from 'path';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { CHANNELS } from '../src/content/features';
import { PAGES } from '../tools/pages';
import { DEVICES } from '../src/ui/demos/devices';

const SITE = path.resolve(__dirname, '..');
const doc = new JSDOM(finalizePage(englishPage('index.html'), 'index.html', 'en')).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('generic device names in the hero, the menu and CH 11', () => {
  const BRANDS = /\b(iPhone|iPad|iOS|Surface Duo)\b/;
  const NAV = readFileSync(path.join(SITE, 'partials/nav.html'), 'utf8');
  const FOOT = readFileSync(path.join(SITE, 'partials/foot.html'), 'utf8');
  const visible = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

  it('the hero and the home’s last screen say phone, tablet, computer', () => {
    expect(text(doc.querySelector('.hero'))).not.toMatch(BRANDS);
    expect(text(doc.querySelector('#end .endk'))).toBe('Phone · Tablet · Computer');
  });

  it('the menu and the footer name no brand of device', () => {
    expect(visible(NAV)).not.toMatch(BRANDS);
    expect(visible(FOOT)).not.toMatch(BRANDS);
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
  const ATTRS = ['alt', 'aria-label', 'title', 'data-alt', 'placeholder'];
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

describe('the home’s two .ask blocks keep their own looks (Duo pass 12-11)', () => {
  it('the Academy search box styles only the search form, not the questions under "What is BandWith?"', () => {
    const css = readFileSync(path.join(__dirname, '../src/look/home.css'), 'utf8');
    const sels = css.match(/[^{}]*\.ask\b[^{]*\{/g) ?? [];
    expect(sels.length).toBeGreaterThan(0);
    for (const s of sels) for (const part of s.replace('{', '').split(',')) if (/\.ask\b/.test(part)) expect(part.trim(), part).toMatch(/^\.gd \.ask\b/);
  });
  it('the last screen grows with its words: a fixed height pushed the title under the header on a short phone (12-26)', () => {
    const css = readFileSync(path.resolve(__dirname, '../src/look/style.css'), 'utf8'), rules = [...css.matchAll(/\.end \.st\{([^}]*)\}/g)].map((m) => m[1]);
    expect(rules).toHaveLength(3);
    for (const r of rules) {
      expect(r).not.toMatch(/(^|;)height:/);
      expect(Number(/padding(?:-top)?:(\d+)px/.exec(r)?.[1]), r).toBeGreaterThanOrEqual(84); // the header's own height and its gap
    }
  });
});
