/**
 * The pages that answer a search (/band-management-app/, /compare/, /guides/):
 * the arithmetic of the calculators, the numbers written in the text next to
 * it, a comparison that stays fair (ours has a limit too, every other app links
 * to its source), and links that lead somewhere.
 */
import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { padsLeft } from '../src/look3d/padsLeft';
import { JSDOM } from 'jsdom';
import { PAGES, englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { makeTranslator } from '../src/i18n/translate';
import { playing, songsIn, spares, split } from '../src/content/guides/math';
import { APPS, CHECKED } from '../src/content/guides/compareData';
import { FIGURES } from '../src/content/pricing';
import * as plotNames from '../src/ui/plotMaker/shelf';
import * as listNames from '../src/ui/setlistMaker/shelf';
import { PAPERS } from '../src/ui/paper/view';
import { RESULTS, initCalculators, parseAmount } from '../src/ui/guideCalc';

const GUIDES = ['band-management-app/index.html', 'compare/index.html', 'compare/bandhelper/index.html', 'guides/split-band-pay/index.html', 'guides/how-many-songs-in-a-setlist/index.html', 'stage-plot-maker/index.html', 'setlist-maker/index.html',
  'templates/index.html', 'templates/tech-rider/index.html', 'templates/band-contract/index.html', 'templates/band-invoice/index.html', 'guides/how-to-start-a-band/index.html', 'compare/onsong/index.html', 'bring-your-band/index.html', 'sheet-music-app/index.html', 'guides/transpose-a-song/index.html', 'free-tools/index.html', 'guides/index.html'];
/** Not in the footer: the page that leads to each. */
const FROM: Record<string, string> = { 'compare/bandhelper/index.html': 'compare/index.html', 'compare/onsong/index.html': 'compare/index.html', 'templates/tech-rider/index.html': 'templates/index.html', 'templates/band-contract/index.html': 'templates/index.html', 'templates/band-invoice/index.html': 'templates/index.html' };
const page = (rel: string, lang: 'en' | 'it' | 'es' = 'en') => new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('songs in a set', () => {
  it('a song takes its length and its gap', () => {
    expect(songsIn(60, 4, 0.75)).toBe(12);
    expect(songsIn(45, 4, 0.75)).toBe(9);
    expect(songsIn(playing(180, 2, 15), 4, 0.75)).toBe(31);
    expect(songsIn(60, 3.5, 0.5)).toBe(15);
    expect(songsIn(0, 4, 0.75)).toBe(0);
    expect(playing(30, 4, 15)).toBe(0);
  });
  it('spare songs: two, or one for every ten', () => {
    expect([spares(0), spares(6), spares(12), spares(31)]).toEqual([0, 2, 2, 4]);
  });
  it('the first lines and the table say the same numbers', () => {
    const doc = page('guides/how-many-songs-in-a-setlist/index.html');
    const rows = new Map([...doc.querySelectorAll('#table tbody tr')].map((r) => [text(r.querySelector('th')), text(r.querySelector('strong'))]));
    expect(rows.get('1 hour')).toBe('12');
    expect(rows.get('45 minutes')).toBe('9');
    expect(rows.get('90 minutes')).toBe('18');
    expect(rows.get('3 hours, two breaks')).toBe('31');
    expect(text(doc.querySelector('.hero .say p'))).toContain('About 12 for an hour, 9 for 45 minutes, 18 for 90 minutes and 31 for a three-hour gig');
  });
});

describe('one gig’s money', () => {
  const base = { fee: 2400, costs: 420, sub: 0, fund: 0, players: 5, leader: 0, gear: 0 };
  it('the four ways of the page', () => {
    expect(split(base)).toMatchObject({ pot: 1980, player: 396, over: 0 });
    expect(split({ ...base, leader: 1 })).toMatchObject({ player: 330, leader: 660, over: 0 });
    expect(split({ ...base, gear: 0.5 })).toMatchObject({ player: 360, gear: 540, over: 0 });
    expect(split({ ...base, sub: 300, players: 4 })).toMatchObject({ player: 420, over: 0 });
  });
  it('nobody gets more than there is: the shares, the fund and what is left over add up', () => {
    for (const s of [{ ...base, sub: 300, players: 4, leader: 0.5, gear: 0.25, fund: 7 }, { ...base, players: 3, leader: 0.75 }, { ...base, players: 1, leader: 1, gear: 1 }, { ...base, players: 2, leader: 1, gear: 0.5 }]) {
      const r = split(s);
      const paid = s.players === 1 ? r.player : r.leader + r.gear + r.player * (s.players - 2);
      expect(paid + r.over + r.fund).toBe(s.fee - s.costs - s.sub);
      expect(r.over).toBeGreaterThanOrEqual(0);
      expect(r.over).toBeLessThan(s.players + 1);
    }
  });
  it('costs over the fee: nothing to share, and a warning', () => {
    expect(split({ ...base, costs: 3000 })).toMatchObject({ pot: 0, player: 0, over: 0 });
    expect(RESULTS.pay({ ...base, costs: 3000 }).warn).toBe('yes');
  });
  it('every bar on the page adds up to its night', () => {
    const doc = page('guides/split-band-pay/index.html');
    for (const b of doc.querySelectorAll('#ways .gb')) expect([...b.querySelectorAll('b')].reduce((t, x) => t + Number(text(x).replace(/[$,]/g, '')), 0)).toBe(1980);
  });
});

describe('the free tools', () => {
  const TOOL_PAGES = ['stage-plot-maker', 'setlist-maker', 'templates/tech-rider', 'templates/band-contract', 'templates/band-invoice'];
  it('a short first screen, and no 3D pads in it on a phone', () => {
    for (const p of TOOL_PAGES) expect(page(`${p}/index.html`).body.hasAttribute('data-tool'), p).toBe(true);
    expect(readFileSync('site/src/look/maker.css', 'utf8')).toContain('@media(max-aspect-ratio:19/20){[data-tool] .hero>#gl{display:none}}');
    for (const f of ['stagePlotMaker', 'setlistMaker', 'template']) expect(readFileSync(`site/src/pages/${f}.ts`, 'utf8'), f).toContain("'../look/maker.css'");
  });
  it('what each one keeps in the browser has a name of its own', () => {
    const names = [plotNames.SHELF, plotNames.SHARED, listNames.SHELF, listNames.SHARED, ...Object.keys(PAPERS).flatMap((id) => [`bw-paper-${id}`, `bw-paper-${id}-before`])];
    expect(new Set(names).size).toBe(names.length);
    expect(readFileSync('site/src/ui/paper/index.ts', 'utf8')).toContain('KEY = `bw-paper-${p.id}`, OLD = `${KEY}-before`');
  });
  it('one drawing of an icon: a tool never changes the one another page shows', () => {
    const src = readFileSync('site/src/look/icons.ts', 'utf8'), named = [...src.matchAll(/^I\.([a-z]+) = /gm)].map((m) => m[1]);
    expect(new Set(named).size).toBe(named.length);
    for (const n of named) expect(src, n).not.toMatch(new RegExp(`[{,]\\s*${n}:`));
  });
  it('the setlist maker, the guides and the page that types the list lead to each other', () => {
    const links = (rel: string) => [...page(rel).querySelectorAll('main a[href]')].map((a) => a.getAttribute('href'));
    expect(links('setlist-maker/index.html')).toEqual(expect.arrayContaining(['/guides/how-many-songs-in-a-setlist/', '/guides/how-to-start-a-band/', '/bring-your-band/']));
    for (const g of ['how-many-songs-in-a-setlist', 'how-to-start-a-band']) expect(links(`guides/${g}/index.html`), g).toEqual(expect.arrayContaining(['/setlist-maker/', '/bring-your-band/']));
  });
});

describe('the calculators', () => {
  it('count as you type, keep a number between its limits, and step', () => {
    const doc = page('guides/how-many-songs-in-a-setlist/index.html');
    initCalculators(doc);
    const f = doc.querySelector('form')!, out = (k: string) => text(f.querySelector(`[data-out="${k}"]`));
    const input = (n: string) => f.querySelector<HTMLInputElement>(`input[name="${n}"]`)!;
    expect([out('songs'), out('spare'), out('perset'), out('minutes')]).toEqual(['31', '4', '10–11', '150']);
    input('breaks').value = '0';
    input('breaks').dispatchEvent(new (doc.defaultView!.Event)('input', { bubbles: true }));
    expect(out('minutes')).toBe('180');
    input('breaks').value = '99';
    input('breaks').dispatchEvent(new (doc.defaultView!.Event)('change', { bubbles: true }));
    expect(input('breaks').value).toBe('8');
    input('song').parentElement!.querySelector<HTMLButtonElement>('[data-step="1"]')!.click();
    expect(input('song').value).toBe('4.25');
  });
  it('reads a number the way each language writes it', () => {
    for (const [typed, n] of [['2400', 2400], ['2,400', 2400], ['2.400', 2400], ['2 400', 2400], ['$1,900', 1900], ['1.234,50', 1234.5], ['1,234.50', 1234.5], ['250.000', 250000], ['12,5', 12.5]] as const) expect(parseAmount(typed, 100000), typed).toBe(n);
    for (const [typed, n] of [['0,5', 0.5], ['0.5', 0.5], [',5', 0.5], ['1.', 1], ['1,250', 1.25]] as const) expect(parseAmount(typed, 3), typed).toBe(n);
    for (const typed of ['', 'abc', '-5', '.', '1e3']) expect(parseAmount(typed, 100000), typed).toBeNaN();
  });
  it('an Italian and a Spanish reader: 2.400 is two thousand four hundred, 0,5 is a half', () => {
    for (const lang of ['it', 'es'] as const) {
      const doc = page('guides/split-band-pay/index.html', lang);
      initCalculators(doc);
      const input = (n: string) => doc.querySelector<HTMLInputElement>(`input[name="${n}"]`)!;
      const type = (n: string, v: string) => { input(n).value = v; for (const e of ['input', 'change']) input(n).dispatchEvent(new (doc.defaultView!.Event)(e, { bubbles: true })); };
      expect(input('leader').value, lang).toBe('0,5');
      const before = text(doc.querySelector('[data-out="player"]'));
      type('fee', '2.400');
      type('leader', '0,5');
      expect([input('fee').value, input('leader').value], lang).toEqual(['2400', '0,5']);
      expect(text(doc.querySelector('[data-out="player"]')), lang).toBe(before);
      expect(doc.querySelector<HTMLElement>('[data-warn]')!.hidden, lang).toBe(true);
    }
  });
  it('a duo with a leader and a gear share: the headline is what the two get, cents are kept', () => {
    const duo = { fee: 2400, costs: 420, sub: 0, fund: 0, players: 2, leader: 0.5, gear: 0.5 };
    expect(RESULTS.pay(duo)).toMatchObject({ player: '$990', leader: '$990', gear: '$990' });
    expect(RESULTS.pay({ ...duo, leader: 1 }).player).toMatch(/^\$\d+–\$1,\d{3}$/);
    expect(RESULTS.pay({ ...duo, fee: 100.5, costs: 0, leader: 0, gear: 0 })).toMatchObject({ player: '$50', over: '$0.50' });
  });
  it('band pay: rows that say nothing stay hidden', () => {
    const doc = page('guides/split-band-pay/index.html');
    initCalculators(doc);
    const row = (k: string) => doc.querySelector<HTMLElement>(`[data-row="${k}"]`)!.hidden;
    expect([row('leader'), row('sub'), row('gear'), row('fund')]).toEqual([false, false, true, true]);
    expect(doc.querySelector<HTMLElement>('[data-warn]')!.hidden).toBe(true);
  });
});

describe('the comparison is fair', () => {
  const doc = page('compare/index.html');
  it('ten apps in alphabetical order, one of them ours and marked as ours', () => {
    const names = APPS.map((a) => a.name);
    expect(names).toHaveLength(10);
    expect(names).toEqual([...names].sort((a, b) => a.replace(/ /g, '').localeCompare(b.replace(/ /g, ''), 'en', { sensitivity: 'base' })));
    expect(APPS.filter((a) => a.ours).map((a) => a.name)).toEqual(['BandWith']);
    expect(text(doc.querySelector('#table .ours em'))).toBe('Ours');
  });
  it('each has a strength and a limit, and every other app links to its own site', () => {
    for (const a of APPS) {
      expect(a.good.length, a.name).toBeGreaterThan(40);
      expect(a.limit.length, a.name).toBeGreaterThan(30);
      if (!a.ours) expect(a.url, a.name).toMatch(/^https:\/\//);
      // The page its price is on is linked too, unless its site shows none; and its own words, when we quote them.
      if (!a.ours) expect(!!a.prices, a.name).toBe(!/doesn’t show the price/.test(a.price));
      if (/says it(self)? so|says so itself|own site says/.test(a.limit)) expect(a.says, a.name).toMatch(/^https:/);
      const links = [...doc.querySelectorAll(`#${a.name.toLowerCase().replace(/ /g, '-')} a`)].map((x) => x.getAttribute('href'));
      for (const u of [a.prices, a.says]) if (u) expect(links, a.name).toContain(u);
    }
  });
  it('says when it was checked, and our price is the one on the pricing page', () => {
    expect(text(doc.querySelector('#how'))).toContain(CHECKED);
    expect(text(doc.querySelector('#table'))).toContain(CHECKED);
    expect(APPS.find((a) => a.ours)!.price).toContain(FIGURES.pro.month);
  });
});

describe('what we say of another app has its source next to the date', () => {
  const lead = (rel: string) => page(rel).querySelector('#table .gl')!;
  const hrefs = (rel: string) => [...lead(rel).querySelectorAll('a')].map((a) => a.getAttribute('href'));
  it('BandHelper: prices, features and trial, on its own site', () => {
    expect(text(lead('compare/bandhelper/index.html'))).toMatch(/read on \w+ \d+, 2026:/);
    expect(hrefs('compare/bandhelper/index.html')).toEqual(['pricing', 'features', 'comparison'].map((p) => `https://www.bandhelper.com/main/${p}.html`));
  });
  it('OnSong: prices, group plan, features and the free limit, on its own site; nothing its site doesn’t say', () => {
    expect(text(lead('compare/onsong/index.html'))).toMatch(/read on \w+ \d+, 2026:/);
    expect(hrefs('compare/onsong/index.html')).toEqual(['pricing/', 'pricing/group/', 'features/comparison', 'docs/features/unlimited/'].map((p) => `https://onsongapp.com/${p}`));
    expect(text(page('compare/onsong/index.html').querySelector('#table'))).not.toMatch(/2010|Out since/);
  });
  it('the ten apps: the date leads to the cards, where each one links to its site', () => {
    expect(hrefs('compare/index.html')).toEqual(['#apps']);
  });
});

describe('every page that answers a search', () => {
  const paths = new Set(Object.values(PAGES).map((r) => '/' + r.replace(/index\.html$/, '')));
  for (const rel of GUIDES) {
    it(`${rel}: its sections, links that exist, and one of them in the footer of the site`, () => {
      const doc = page(rel);
      expect(doc.querySelectorAll('h1')).toHaveLength(1);
      if (rel !== 'guides/index.html') expect(doc.querySelectorAll('.faq__list details').length).toBeGreaterThanOrEqual(3); // that one is a list of answers itself
      for (const a of doc.querySelectorAll('main a[href]')) {
        const href = a.getAttribute('href')!;
        if (href.startsWith('#')) expect(doc.getElementById(href.slice(1)), href).not.toBeNull();
        else if (href.startsWith('/')) expect(paths.has(href.replace(/#.*/, '')), href).toBe(true);
      }
      const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
      expect(new Set(ids).size, 'every id once').toBe(ids.length);
    });
  }
  it('the footer of every page leads to them (some from the page above them)', () => {
    const foot = page('pricing/index.html').querySelector('footer')!;
    for (const rel of GUIDES.filter((r) => !FROM[r])) expect(foot.querySelector(`a[href="/${rel.replace('index.html', '')}"]`), rel).not.toBeNull();
    for (const [rel, from] of Object.entries(FROM)) expect(page(from).querySelector(`main a[href="/${rel.replace('index.html', '')}"]`), rel).not.toBeNull();
  });
});

describe('what a look at the pages turned up', () => {
  it('the hour is divided by the song and its gap together', () => {
    const sum = page('guides/how-many-songs-in-a-setlist/index.html').querySelector('.gsumx')!;
    expect([...sum.querySelectorAll('b, u')].map((e) => e.textContent).join('')).toBe('60÷(4:00+0:45)=12');
    expect(Math.floor(60 / (4 + 45 / 60))).toBe(12);
  });
  it('the pads start after the longest of headline, text and buttons', () => {
    expect(padsLeft(1000, 500, 300)).toBe(535);
    expect(padsLeft(1000, 300, 560)).toBe(572);
    expect(padsLeft(1000, 300, 400, 560)).toBe(595);
  });
  it('the mask of a headline leaves room for the accent of a capital', () => {
    expect(readFileSync('site/src/look/kit.css', 'utf8')).toMatch(/\.hero\.fh h1 \.l\{padding-top:\.2em;margin-top:-\.2em\}/);
  });
});

describe('the translator, on words these pages brought', () => {
  it('an entry of its own wins over a pattern that looks like it; an amount taken away is re-formatted', () => {
    const t = makeTranslator('it', { '{x} by {n}': '{x} per {n}', 'Songs per 3': 'Brani ogni 3' });
    expect(t.text('$1,062–$1,417')).toBe('1.062 $–1.417 $'); // the calculator's range
    expect(t.skip('Songs per 3')).toBe(false);
    expect(t.text('Songs per 3')).toBe('Brani ogni 3');
    expect(t.skip('–$1,300')).toBe(false);
    expect(t.text('–$1,300')).toBe('–1.300 $');
  });
});
