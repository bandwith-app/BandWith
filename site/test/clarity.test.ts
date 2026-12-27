/**
 * 12-17, a recorded visitor review (BetaBloom): the visitor understood what BandWith is only at
 * "What is BandWith?", 26 screens down; he could not tell who asked the six questions (the client or
 * the band), could not follow what each switch of the patchbay changes, took the map of players for a
 * live network, and the hero opened on "a sub" (coming soon) because the word rotated by itself.
 * In a browser (sizes, the cookie card over the words): e2e/site/home-layout.spec.ts and the shots in the PR.
 */
import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';
import path from 'path';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { ROLE, SIX, WORDS } from '../src/content/homeData';

const SITE = path.resolve(__dirname, '..');
const read = (f: string) => readFileSync(path.join(SITE, f), 'utf8');
const doc = new JSDOM(finalizePage(englishPage('index.html'), 'index.html', 'en')).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('the first screens say what BandWith is, for whom, and what it does', () => {
  it('the hero names the tools and who uses them', () => {
    const say = text(doc.querySelector('#say'));
    for (const w of ['gigs', 'quotes', 'rehearsals', 'setlist', 'pay', 'bandleader', 'musician']) expect(say, w).toContain(w);
  });

  it('after the hero comes the app itself, then the plain definition', () => {
    expect([...doc.querySelectorAll('main > section')].slice(0, 3).map((s) => s.id)).toEqual(['top', 'peek', 'date']);
    expect(text(doc.querySelector('#date .lead'))).toMatch(/^BandWith is the app that runs a working band\./);
  });

  it('the hero never turns to a coming-soon word by itself', () => {
    const main = read('src/look3d/main.ts');
    expect(main).not.toMatch(/setInterval\([^)]*setWord/);
    expect(WORDS[0][0]).toBe('a plan');
    expect(doc.querySelector('#pick [aria-pressed="true"]')?.textContent).toBe('a plan');
  });
});

describe('the six questions come from players in the band, the answers from the app', () => {
  const items = [...doc.querySelectorAll('#thread li')];
  it('every speaker has an instrument, every answer says it is in BandWith', () => {
    expect(items).toHaveLength(SIX.length);
    items.forEach((li, k) => {
      const who = SIX[k][1];
      expect(text(li.querySelector('.q small .role')), who).toBe(ROLE[who]);
      expect(text(li.querySelector('.a .ab'))).toBe('In BandWith');
    });
    expect(text(doc.querySelector('#six .lead'))).toMatch(/^Your band’s group chat/);
  });

  it('the section is shorter than before (520vh, was 760vh; 500vh on a phone, was 720vh)', () => {
    const css = read('src/look/style.css');
    expect(css).toContain('.six{height:520vh;');
    expect(css).toContain('.six{height:500vh}');
    expect(css).toContain('.date{height:160vh}');
  });
});

describe('the patchbay names its columns and lights what a switch reaches', () => {
  it('two labelled columns', () => {
    expect(text(doc.querySelector('#rig .src .col'))).toBe('You change');
    expect(text(doc.querySelector('#rig .dcol .col'))).toBe('Who finds out');
    expect(doc.querySelectorAll('#rig .src button')).toHaveLength(3);
    expect(doc.querySelectorAll('#rig .dst li')).toHaveLength(5);
  });
  it('a flip lights its switch, its cables and its rows, and dims the rest', () => {
    const main = read('src/look3d/main.ts');
    expect(main).toMatch(/function focus\(i\)/);
    expect(main).toMatch(/focus\(i\); flip\(i\)/);
    expect(read('src/look/style.css')).toMatch(/\.rig\.focus \.src button:not\(\.hl\)/);
  });
});

describe('what is not open yet says so, and comes after what works today', () => {
  it('a page, a sub and an agency are marked coming soon, the map players as examples', () => {
    for (const s of ['#page', '#sub', '#agency']) expect(text(doc.querySelector(`${s} .soon`)), s).toMatch(/^Coming soon/);
    expect(text(doc.querySelector('#sub .bt p'))).toMatch(/^The players on the map are examples\./);
  });
  it('they follow the prices and "What is BandWith?"', () => {
    const ids = [...doc.querySelectorAll('main > section')].map((s) => s.id);
    expect(ids.indexOf('page')).toBeGreaterThan(ids.indexOf('what'));
    expect(ids.indexOf('what')).toBeGreaterThan(ids.indexOf('pricing'));
  });
});

describe('the cookie card: small, on every page the same, two gray buttons that weigh the same', () => {
  const css = read('src/styles/lang.css'), card = css.slice(css.indexOf('.cns {'), css.indexOf('@media (prefers-reduced-motion: reduce) { .cns'));
  it('a corner card on a computer, on the home to the right, and the phone’s width on a phone', () => {
    expect(card).toMatch(/\.cns \{[^}]*width: 330px/);
    expect(card).toMatch(/\[data-page="home"\] \.cns, [^{]*\{ left: auto; right: 16px; \}/);
    expect(card).toMatch(/@media \(max-width: 640px\) \{\s*\.cns, \[data-page\] \.cns \{ left: 10px; right: 10px; width: auto;/);
    expect(read('src/look/style.css')).toContain('[data-page="home"] .hero{padding-bottom:calc(18px + var(--cns-room,0px))}');
  });
  it('one look for both buttons, and neither is lime', () => {
    expect(card).toMatch(/grid-template-columns: 1fr 1fr/);
    expect(card.match(/--b: [^;]+/g)).toEqual(['--b: #3d3d3d', '--b: #4a4a4a']);
    expect(card).not.toMatch(/data-consent/);
  });
});

describe('who was invited by a band finds the way in on the home', () => {
  it('one line at the end, with the two ways and no price', () => {
    expect(text(doc.querySelector('#end .endb'))).toMatch(/Invited by your band\? Open the invite link, or sign up with the email it was sent to: your band’s invite is there\. Members never pay\./);
  });
});
