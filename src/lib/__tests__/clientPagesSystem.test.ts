/**
 * One system (2.0): the pages a client, a venue or a sub opens from a link look and act like the app. Their style is in
 * each page, so that it draws alone: here its shared part is the same in all five, and nothing small, faint or boxed comes back.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageListeners } from '@/test/pageListeners';

const only = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k.replace(/^.*\//, ''), v]));
const HTML = only(import.meta.glob<string>(['/quote.html', '/contract.html', '/rider.html', '/deputy.html', '/unsubscribe.html'], { query: '?raw', import: 'default', eager: true }));
const CODE = only(import.meta.glob<string>(['/src/quote.ts', '/src/contract.ts', '/src/rider.ts', '/src/deputy.ts', '/src/unsubscribe.ts'], { query: '?raw', import: 'default', eager: true }));
// A stylesheet imported in a test comes back empty: read from the disk.
const FS = 'node:fs';
beforeAll(async () => {
  CODE['page-large-text.css'] = (await import(/* @vite-ignore */ FS)).readFileSync('src/styles/page-large-text.css', 'utf8') as string;
});

/** Sizes under 12 px that may stay, each with its reason. None. */
const SMALLER_ON_PURPOSE: { page: string; rule: RegExp; why: string }[] = [];

const FROM = '/* The system: the same words in the five pages';
const TO = '/* The system ends. */';
const system = (page: string) => HTML[page].slice(HTML[page].indexOf(FROM), HTML[page].indexOf(TO));
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('the pages opened from a link: their style', () => {
  it('all five are here', () => {
    expect(Object.keys(HTML)).toHaveLength(5);
    expect(Object.keys(CODE)).toHaveLength(6);
    for (const [page, text] of Object.entries({ ...HTML, ...CODE })) expect(text.length, page).toBeGreaterThan(100);
  });

  // Dec 27, Chrome on Android at 200%: while the words were measured the page grew to 351 px, and with it the bar,
  // whose sum was then left too large for it. Zooming in stays allowed.
  it('the page is never wider than the phone, and can still be enlarged', () => {
    for (const [page, text] of Object.entries(HTML)) {
      const view = text.match(/<meta name="viewport" content="([^"]*)"/)?.[1] ?? '';
      expect(view, page).toContain('minimum-scale=1');
      expect(view, page).not.toMatch(/maximum-scale|user-scalable/);
    }
  });

  it('nothing to read is under 12 px, in the page or in its script', () => {
    const small: string[] = [];
    for (const [page, text] of Object.entries({ ...HTML, ...CODE })) {
      for (const line of text.split('\n')) {
        for (const m of line.matchAll(/font-size:\s*([\d.]+)px|font:[^;"'`]*?([\d.]+)px/g)) {
          if (Number(m[1] ?? m[2]) >= 12 || SMALLER_ON_PURPOSE.some((s) => s.page === page && s.rule.test(line))) continue;
          small.push(`${page}: ${line.trim().slice(0, 120)}`);
        }
      }
    }
    expect(small).toEqual([]);
  });

  it('the shared part is the same in all five', () => {
    for (const page of Object.keys(HTML)) {
      expect(HTML[page], page).toContain(FROM);
      expect(system(page), page).toBe(system('quote.html'));
    }
  });

  it('the quiet gray is the dark one: 7:1 on the page and on its cards', () => {
    const value = (name: string) => system('quote.html').match(new RegExp(`--${name}: (#[0-9A-F]{6});`, 'i'))?.[1] ?? '#FFFFFF';
    for (const on of ['bone', 'card']) expect(contrast(value('mute'), value(on)), on).toBeGreaterThanOrEqual(7);
  });

  it('a button is centred, its icon before the word; no shadow under anything', () => {
    for (const [page, text] of Object.entries(HTML)) {
      const btn = text.match(/^ {2}\.btn \{[^}]*\}/m)?.[0] ?? '';
      expect(btn, page).toContain('justify-content: center');
      expect(btn, page).not.toContain('space-between');
      expect(text.match(/box-shadow: (?!none|inset)[^;]*;/g) ?? [], page).toEqual([]);
    }
  });
});

describe('what stays readable on a narrow phone and on paper (Dec 27)', () => {
  it('the quote’s bar: its button goes on a line of its own when it does not fit, and the page ends clear of the bar', () => {
    const rule = (name: string) => HTML['quote.html'].match(new RegExp(`^ {2}${name} \\{[^}]*\\}`, 'm'))?.[0] ?? '';
    expect(rule('\\.actionbar')).toContain('flex-wrap: wrap');
    // Two rows in a full pill would be a capsule as round as it is tall.
    expect(rule('\\.actionbar')).not.toContain('border-radius: 999px');
    expect(rule('\\.actionbar \\.go')).toContain('flex: 1 0 auto');
    expect(rule('\\.actionbar b')).toContain('white-space: nowrap');
    expect(rule('body\\.has-bar')).toContain('var(--bar');
  });

  // Dec 27, seen on a quote and a sub request sent by 1.1.0.
  it('the last line’s link is the page’s own gray, never the browser’s blue; a poll’s dates stand clear of its button', () => {
    expect(HTML['quote.html']).toMatch(/\.note a \{ color: inherit; \}/);
    expect(HTML['deputy.html']).toMatch(/\.stack \+ \.btn \{ margin-top: 16px; \}/);
  });

  // Dec 27: browsers print no backgrounds unless asked to, and the white words of the black cards came out pale gray.
  it('on paper the black cards are black words on white, in all five; the drawing of the stage keeps its marks', () => {
    for (const [page, text] of Object.entries(HTML)) {
      const ink = text.slice(text.indexOf('@media print')).match(/\.card\.ink \{ background: #fff; color: #000; --mute: (#[0-9A-F]{6});/i);
      expect(ink, page).toBeTruthy();
      expect(contrast(ink![1], '#FFFFFF'), page).toBeGreaterThanOrEqual(7);
    }
    expect(HTML['rider.html']).toMatch(/@media print \{[^\n]*\.p, \.pw, \.sp(, \.room)? \{ -webkit-print-color-adjust: exact; print-color-adjust: exact; \}/);
  });

  it('the rider printed: the line over the contact is seen, on black and on white', () => {
    const print = HTML['rider.html'].slice(HTML['rider.html'].lastIndexOf('@media print'));
    const line = print.match(/\.contact \{ border-top-color: (#[0-9A-F]{6});/i)?.[1] ?? '';
    for (const on of ['#050505', '#FFFFFF']) expect(contrast(line, on), on).toBeGreaterThanOrEqual(3);
  });
});

const PAGES: [string, string, () => Promise<unknown>][] = [
  ...['', 'options', 'accepted', 'deposit_paid', 'balance', 'balance_paid', 'declined', 'expired'].map((s): [string, string, () => Promise<unknown>] => ['quote', s, () => import('../../quote')]),
  ...['', 'ok', 'changes', 'closed'].map((s): [string, string, () => Promise<unknown>] => ['rider', s, () => import('../../rider')]),
  ...['', 'booked'].map((s): [string, string, () => Promise<unknown>] => ['deputy', s, () => import('../../deputy')]),
  ...['', 'signed', 'updating'].map((s): [string, string, () => Promise<unknown>] => ['contract', s, () => import('../../contract')]),
];

describe('the pages opened from a link: what is on them', () => {
  let closePage: () => void;
  beforeEach(() => {
    closePage = pageListeners();
  });
  afterEach(() => {
    closePage();
    document.body.innerHTML = '';
    window.history.replaceState(null, '', '/');
  });

  it.each(PAGES)('%s %s: one lime action at most, and every icon before its word', async (page, state, load) => {
    vi.resetModules();
    document.body.innerHTML = '<main id="app"></main>';
    window.history.replaceState(null, '', `/${page}.html?t=demo&l=en${state ? `&state=${state}` : ''}`);
    await load();
    const app = document.getElementById('app')!;
    await vi.waitFor(() => expect(app.querySelector('h1, h2')).toBeTruthy());
    const lime = [...app.querySelectorAll('.btn.lime, .btn.acc')];
    // The bar of a quote takes the client to its form or to how to pay: the same action, from further up.
    expect(lime.map((b) => b.textContent)).toHaveLength(Math.min(1, lime.length));
    for (const b of app.querySelectorAll('.btn, .go')) {
      const icon = b.querySelector('svg');
      if (icon) expect(b.firstChild, b.textContent!).toBe(icon);
      expect(b.textContent!.trim(), page).not.toBe('');
    }
    // A fact is words, never something that looks like a button.
    expect(app.querySelector('.pill, .tag, .chip')).toBeNull();
    expect(app.querySelector('.card.lime')).toBeNull();
  });
});
