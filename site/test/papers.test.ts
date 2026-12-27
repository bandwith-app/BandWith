/**
 * The free templates (/templates/…): tech rider, band contract, invoice. What is typed is read right in every
 * language, the sums are exact, nothing typed is ever cut from the PDF, and nothing leaves the browser.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { JSDOM } from 'jsdom';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';
import { it as IT } from '../src/i18n/dict/it';
import { es as ES } from '../src/i18n/dict/es';
import { SAME } from '../src/i18n/same';
import { makeTranslator } from '../src/i18n/translate';
import { widthOf } from '../src/ui/maker/paper';
import { bad, flaw, invoiceSums, money, parseMoney, parseRate, plain } from '../src/ui/paper/money';
import { docHtml, docText, toPages } from '../src/ui/paper/doc';
import { bookPdf, writable } from '../src/ui/maker/pdf';
import { clean, emptyValues, fill, flawed, type Paper, type Row, type Values } from '../src/ui/paper/form';
import { PAPERS, paperHtml } from '../src/ui/paper/view';
import { fileName, initPaper } from '../src/ui/paper';

const en = (s: string) => s;
const nb = (s: string) => s.replace(/\u00a0/g, ' ');
const LANGS = ['en', 'it', 'es'] as const;
const sayIn = (lang: 'en' | 'it' | 'es', miss = new Set<string>()) => {
  if (lang === 'en') return en;
  const t = makeTranslator(lang, lang === 'it' ? IT : ES, SAME);
  return (s: string) => { const v = t.text(s); if (v == null && !t.skip(s)) miss.add(s); return v ?? s; };
};
const { rider, contract, invoice } = PAPERS;

describe('an amount, the way people write it', () => {
  it('2.400 and 2,400 are two thousand four hundred, never 2.4', () => {
    for (const s of ['2400', '2,400', '2.400', '2 400', '2\u00a0400', '2’400', "2'400", '$2,400', '2.400 \u20ac', '\u20ac 2.400,00', '2,400.00', '2.400,00', 'USD 2,400', '2400 EUR', '2400.', '2400,']) expect(parseMoney(s), s).toBe(240000);
  });
  it('cents after a comma or a point, one digit or two', () => {
    for (const [s, n] of [['0,50', 50], ['0.5', 50], ['12,5', 1250], ['1.234,56', 123456], ['1,234.56', 123456], ['1.234.567', 123456700], ['1,234,567.89', 123456789], [',99', 99], ['0', 0], ['-100', -10000], ['−100,50', -10050]] as const) expect(parseMoney(s), s).toBe(n);
  });
  it('what it can’t read is no number, and is told apart from an empty field', () => {
    for (const s of ['abc', '2k', '1e3', '12.34.5', '1,23,456', '1234.567', '1.2345', '--5', '10-20', '99999999999']) { expect(parseMoney(s), s).toBeNull(); expect(bad(s), s).toBe(true); }
    for (const s of ['', '  ']) { expect(parseMoney(s)).toBeNull(); expect(bad(s)).toBe(false); }
  });
  it('a rate is never a thousand: 8.875 is eight and a bit', () => {
    for (const [s, n] of [['8.875', 8875], ['8,875', 8875], ['22', 22000], ['22%', 22000], ['4 %', 4000], ['0', 0]] as const) expect(parseRate(s), s).toBe(n);
    for (const s of ['', 'x', '101', '-1', '8.8755', '1.000,5']) expect(parseRate(s), s).toBeNull();
  });
  it('is written back in each language, in dollars or euros, and read again the same', () => {
    expect([money(240000, 'USD', 'en'), nb(money(240000, 'EUR', 'it')), nb(money(240000, 'EUR', 'es')), nb(money(1250000, 'EUR', 'es'))]).toEqual(['$2,400.00', '2.400,00 \u20ac', '2400,00 \u20ac', '12.500,00 \u20ac']);
    for (const lang of LANGS) for (const c of [240000, 60050, 5, 123456789]) { expect(parseMoney(plain(c, lang)), `${lang} ${c}`).toBe(c); expect(parseMoney(money(c, lang === 'en' ? 'USD' : 'EUR', lang)), `${lang} ${c}`).toBe(c); }
  });
});

describe('the sums of an invoice', () => {
  const row = (price: string, qty = '') => ({ what: 'x', qty, price });
  it('to the cent, where floating point slips', () => {
    expect(invoiceSums([row('0.10', '3'), row('0.20')], '', '')).toMatchObject({ lines: [30, 20], total: 50, due: 50, ok: true });
    expect(invoiceSums([row('1.15', '1.5')], '', '')).toMatchObject({ lines: [173], total: 173 });
    expect(invoiceSums(Array.from({ length: 30 }, () => row('19.99', '7')), '', '').total).toBe(1999 * 7 * 30);
    expect(invoiceSums([row('9999999.99', '9999.99')], '', '').total).toBe(9999989990000);
    // the most the form accepts, thirty times, taxed whole: still exact
    const most = invoiceSums(Array.from({ length: 30 }, () => row('99999999.99', '10000')), '100', '');
    expect(most).toMatchObject({ ok: true, subtotal: 9999999999 * 10000 * 30, total: 9999999999 * 10000 * 60 });
    expect(Number.isSafeInteger(most.total)).toBe(true);
    expect(money(most.total, 'USD', 'en')).toBe('$59,999,999,994,000.00');
  });
  it('the tax on the items, then the deposit off the total', () => {
    expect(invoiceSums([row('2.100'), row('300')], '10', '600')).toMatchObject({ subtotal: 240000, tax: 24000, total: 264000, deposit: 60000, due: 204000, ok: true });
    expect(invoiceSums([row('2,400')], '8.875', '')).toMatchObject({ tax: 21300, total: 261300 });
    expect(invoiceSums([row('2400')], '', '600')).toMatchObject({ total: 240000, due: 180000, tax: null });
  });
  it('an amount it can’t read stops the sum: no total is better than a wrong one', () => {
    for (const s of [invoiceSums([row('2k')], '', ''), invoiceSums([row('100', 'two')], '', ''), invoiceSums([row('100')], 'abc', ''), invoiceSums([row('100')], '', 'half')]) expect(s.ok).toBe(false);
    const d = docText(invoice.doc({ ...invoice.example(en, 'en'), items: [row('2k')] }, { say: en, lang: 'en' }));
    expect(d).toContain('2k');
    expect(d).toMatch(/Balance due: _+/);
  });
  it('a deposit written with a minus is still money already paid: the balance goes down, never up', () => {
    for (const d of ['600', '-600', '–600', '−600', '— 600', '$-600', '-$600']) {
      expect(invoiceSums([row('2400')], '', d), d).toMatchObject({ deposit: 60000, due: 180000, ok: true });
      const v = { ...invoice.example(en, 'en'), deposit: d }, text = docText(invoice.doc(v, { say: en, lang: 'en' }));
      expect(text, d).toContain('Balance due: $1,800.00');
      expect(text, d).toContain('Deposit paid: -$600.00');
      expect(invoice.sums!(v, { say: en, lang: 'en' })).toMatchObject({ value: '$1,800.00', warn: '' });
      const k = { ...contract.example(en, 'en'), deposit: d }, con = docText(contract.doc(k, { say: en, lang: 'en' }));
      expect(con, d).toContain('Deposit: $600.00');
      expect(con, d).toContain('Balance: $1,800.00');
      expect(contract.sums!(k, { say: en, lang: 'en' })).toMatchObject({ value: '$1,800.00', warn: '' });
    }
  });
  it('a deposit of zero, with or without a minus, is zero: never -0', () => {
    for (const d of ['0', '-0', '–0,00', '-$0']) {
      const text = docText(invoice.doc({ ...invoice.example(en, 'en'), deposit: d }, { say: en, lang: 'en' }));
      expect(text, d).toContain('Deposit paid: $0.00');
      expect(docText(contract.doc({ ...contract.example(en, 'en'), deposit: d }, { say: en, lang: 'en' })), d).toContain('Deposit: $0.00');
    }
  });
  it('a minus on a price, a quantity or the fee is said, and so is a figure too big to add up', () => {
    expect([flaw('money', '-100'), flaw('qty', '-2'), flaw('money', '-600', true), flaw('money', ''), flaw('money', '2k'), flaw('rate', '101'), flaw('rate', '8.875')]).toEqual(['minus', 'minus', '', '', 'bad', 'bad', '']);
    expect([flaw('money', '99,999,999.99'), flaw('money', '100,000,000'), flaw('money', '999999999999'), flaw('qty', '10,000'), flaw('qty', '10001'), flaw('qty', '1.500')]).toEqual(['', 'big', 'big', '', 'big', '']);
    for (const s of [invoiceSums([row('-100')], '', ''), invoiceSums([row('100', '-2')], '', ''), invoiceSums([row('100', '10001')], '', ''), invoiceSums([row('100000000')], '', '')]) expect(s.ok).toBe(false);
    const items = [row('300'), { what: '', qty: '', price: '' }, row('-100', '-2')];
    expect(flawed(invoice, { ...invoice.example(en, 'en'), items, taxRate: 'x' })).toEqual(['items.2.qty', 'items.2.price', 'taxRate']);
    expect(contract.stop!({ ...contract.example(en, 'en'), fee: '-2400' })).toEqual(['fee']);
    expect(contract.stop!({ ...contract.example(en, 'en'), deposit: '9000' })).toEqual(['deposit']);
  });
  it('the sheet shows the quantity as it was read: 1.500 is one thousand five hundred', () => {
    const qty = (q: string, lang: 'en' | 'it') => docText(invoice.doc({ ...invoice.example(en, lang), items: [{ what: 'Stickers', qty: q, price: '1' }] }, { say: en, lang }));
    expect(qty('1.500', 'en')).toContain('1,500');
    expect(qty('1.5', 'en')).toMatch(/\b1\.5\b/);
    expect(qty('1.5', 'it')).toMatch(/\b1,5\b/);
    expect(qty('two', 'en')).toContain('two');
  });
  it('a line without a price says what is included and adds nothing', () => {
    expect(invoiceSums([row(''), row('50')], '', '')).toMatchObject({ lines: [null, 5000], total: 5000, ok: true });
  });
});

describe('the examples', () => {
  it('add up, in every language and in its money', () => {
    for (const lang of LANGS) {
      const say = sayIn(lang), cur = lang === 'en' ? 'USD' : 'EUR';
      const inv = nb(docText(invoice.doc(invoice.example(say, lang), { say, lang }))), con = nb(docText(contract.doc(contract.example(say, lang), { say, lang })));
      for (const c of [240000, 60000, 180000]) { expect(inv, `${lang} invoice`).toContain(nb(money(c, cur, lang))); expect(con, `${lang} contract`).toContain(nb(money(c, cur, lang))); }
      expect(invoice.example(say, lang).currency).toBe(cur);
    }
  });
  it('leave nothing empty but the signatures, and suggest no tax', () => {
    for (const p of Object.values(PAPERS)) expect(p.missing(p.example(en, 'en')), p.id).toEqual([]);
    const v = invoice.example(en, 'en');
    expect([v.taxName, v.taxRate]).toEqual(['', '']);
    const tax = invoice.groups.flatMap((g) => g.fields ?? []).filter((f) => /^tax/.test(f.k));
    expect(tax.map((f) => f.hint ?? '').join('')).not.toMatch(/\d/);
    expect(docText(contract.doc(contract.example(en, 'en'), { say: en, lang: 'en' }))).toMatch(/Signature: _+[\s\S]*Signature: _+/);
  });
  it('use numbers and addresses nobody has', () => {
    for (const p of Object.values(PAPERS)) {
      const s = JSON.stringify(p.example(en, 'en'));
      for (const m of s.match(/\(\d{3}\) [\d-]+/g) ?? []) expect(m).toMatch(/^\(555\) 010-\d{4}$/);
      for (const m of s.match(/[\w.]+@[\w.]+/g) ?? []) expect(m).toMatch(/@example\.com$/);
    }
  });
});

describe('what is missing', () => {
  it('is named, and leaves a line to write on', () => {
    const v = { ...contract.example(en, 'en'), fee: '', date: ' ' };
    expect(contract.missing(v)).toEqual(['Date', 'Fee']);
    const d = docText(contract.doc(v, { say: en, lang: 'en' }));
    expect(d).toMatch(/Fee: _+/);
    expect(d).toMatch(/Balance: _+/);
    expect(d).toMatch(/Date: _+/);
  });
  it('a deposit bigger than the fee is said, not hidden', () => {
    const v = { ...contract.example(en, 'en'), deposit: '3,000' };
    expect(contract.sums!(v, { say: en, lang: 'en' }).warn).toMatch(/deposit/i);
    expect(invoice.sums!({ ...invoice.example(en, 'en'), deposit: '3000' }, { say: en, lang: 'en' }).warn).toMatch(/deposit/i);
    expect(contract.sums!(contract.example(en, 'en'), { say: en, lang: 'en' })).toMatchObject({ warn: '' });
  });
  it('an empty form still makes every sheet, with room to write', () => {
    for (const p of Object.values(PAPERS)) for (const lang of LANGS) {
      const say = sayIn(lang), d = p.doc(emptyValues(p), { say, lang, blank: true }), pages = toPages(d, lang);
      expect(pages.length, p.id).toBeLessThanOrEqual(2);
      expect(pages.flatMap((x) => x.ops).filter((o) => o.k === 'poly').length, p.id).toBeGreaterThan(12);
      expect(docText(d)).not.toMatch(/Velvet|undefined|NaN|\{\w+\}/);
    }
  });
});

describe('the PDF', () => {
  const LONG = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' '), GLUED = 'W'.repeat(300);
  /** Everything a person can type, at its longest. */
  const stuffed = (p: Paper): [Values, string[]] => {
    const typed: string[] = []; let n = 0;
    const one = (max: number, kind?: string) => { if (kind && kind !== 'area') return kind === 'pick' ? 'USD' : '1'; const s = `q${n++}z ${n % 5 === 0 ? GLUED : LONG}`.slice(0, max); typed.push(s); return s; };
    const v: Values = {};
    for (const g of p.groups) {
      for (const f of g.fields ?? []) v[f.k] = one(f.max ?? 80, f.kind);
      if (g.rows) v[g.rows.k] = Array.from({ length: g.rows.max }, (): Row => Object.fromEntries(g.rows!.cols.map((f) => [f.k, one(f.max ?? 80, f.kind)])));
    }
    return [v, typed];
  };
  it('never loses a word, however long, and keeps everything on the paper', () => {
    for (const p of Object.values(PAPERS)) for (const lang of ['en', 'it'] as const) {
      const [v, typed] = stuffed(p), pages = toPages(p.doc(v, { say: en, lang }), lang);
      expect(pages.length, p.id).toBeGreaterThan(1);
      // In columns the lines of two cells alternate: a piece is looked for by its words.
      const all = pages.flatMap((x) => x.ops.flatMap((o) => (o.k === 'text' ? [o.s] : []))), flat = new Set(all.flatMap((s) => s.split(/\s+/)));
      for (const s of typed) for (const w of s.trim().split(/\s+/)) if (!/WWWW/.test(w)) expect(flat.has(w), `${p.id}: ${w}`).toBe(true);
      const glued = (s: string) => (s.match(/W/g) ?? []).length;
      expect(all.reduce((t, s) => t + glued(s), 0), p.id).toBeGreaterThanOrEqual(typed.reduce((t, s) => t + glued(s), 0));
      for (const pg of pages) for (const o of pg.ops) if (o.k === 'text') {
        expect(o.s, 'no ellipsis').not.toContain('…');
        expect(o.x, o.s).toBeGreaterThanOrEqual(40);
        expect(o.x + widthOf(o.s, o.size, o.bold), o.s).toBeLessThanOrEqual(pg.w - 38);
        expect(o.y, o.s).toBeLessThanOrEqual(pg.h - 24);
        expect(o.y, o.s).toBeGreaterThan(30);
      }
    }
  });
  it('no two lines of words share the same place', () => {
    for (const p of Object.values(PAPERS)) for (const v of [p.example(en, 'en'), stuffed(p)[0]]) for (const pg of toPages(p.doc(v, { say: en, lang: 'en' }), 'en')) {
      const t = pg.ops.flatMap((o) => (o.k === 'text' ? [{ x: o.x, X: o.x + widthOf(o.s, o.size, o.bold), y: o.y - o.size * 0.7, Y: o.y, s: o.s }] : [])).sort((a, b) => a.y - b.y);
      t.forEach((a, i) => { for (let j = i + 1; j < t.length && t[j].y < a.Y; j++) expect(t[j].x < a.X - 0.5 && t[j].X > a.x + 0.5, `${p.id}: “${a.s}” over “${t[j].s}”`).toBe(false); });
    }
  });
  it('the examples: a rider and a contract on two pages at most, an invoice on one, Letter or A4', () => {
    for (const lang of LANGS) {
      const say = sayIn(lang), n = (p: Paper) => toPages(p.doc(p.example(say, lang), { say, lang }), lang);
      expect(n(rider).length, lang).toBeLessThanOrEqual(2);
      expect(n(contract).length, lang).toBeLessThanOrEqual(2);
      expect(n(invoice).length, lang).toBe(1);
      expect([n(invoice)[0].w, n(invoice)[0].h]).toEqual(lang === 'en' ? [612, 792] : [595, 842]);
    }
  });
  it('the examples are written as words, not as a picture, in the three languages', () => {
    for (const p of Object.values(PAPERS)) for (const lang of LANGS) { const say = sayIn(lang); for (const pg of toPages(p.doc(p.example(say, lang), { say, lang }), lang)) expect(writable(pg), `${p.id} ${lang}`).toBe(true); }
  });
  it('pages are numbered when there are more than one, and signatures stay together', () => {
    const [v] = stuffed(contract), pages = toPages(contract.doc(v, { say: en, lang: 'en' }), 'en');
    pages.forEach((p, i) => expect(p.ops.some((o) => o.k === 'text' && o.s === `${i + 1} / ${pages.length}`)).toBe(true));
    const signs = pages.map((p) => p.ops.filter((o) => o.k === 'text' && o.s === 'Signature').length).filter(Boolean);
    expect(signs).toEqual([2]);
  });
  it('is a valid file of several pages', () => {
    const [v] = stuffed(contract), pages = toPages(contract.doc(v, { say: en, lang: 'en' }), 'en');
    const f = Array.from(bookPdf(pages), (c) => String.fromCharCode(c)).join('');
    expect(f.startsWith('%PDF-1.4\n')).toBe(true);
    const xref = Number(/startxref\n(\d+)/.exec(f)![1]);
    const at = [...f.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    at.forEach((a, i) => expect(f.slice(a, a + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(f).toContain(`/Count ${pages.length} `);
    expect((f.match(/\/Type \/Page /g) ?? []).length).toBe(pages.length);
    for (const [, len, body] of f.matchAll(/\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) expect(body.length).toBe(Number(len));
    expect(f).not.toMatch(/bandwith/i); // their paper, not our leaflet
  });
});

describe('the name of the file', () => {
  it('keeps the letters of any alphabet and drops only what a disk refuses', () => {
    expect(fileName('Performance agreement', 'Emma Parker')).toBe('performance-agreement-emma-parker');
    expect(fileName('Factura', 'Peña & Núñez, S.L.')).toBe('factura-peña-&-núñez,-s.l');
    expect(fileName('Invoice', 'Группа Кино')).toBe('invoice-группа-кино');
    expect(fileName('Invoice', '東京 バンド')).toBe('invoice-東京-バンド');
    expect(fileName('Invoice', '../a\\b:c*d?"<e>|f\n.')).toBe('invoice-a-b-c-d-e-f');
    expect(fileName('Invoice', '')).toBe('invoice');
    expect(new TextEncoder().encode(fileName('Invoice', '𠮷'.repeat(200))).length).toBeLessThan(240);
  });
});

describe('the copy for a document', () => {
  const v = { ...contract.example(en, 'en'), client: '<b>Emma</b> & "Co"', other: 'One\nTwo' };
  const d = contract.doc(v, { say: en, lang: 'en' });
  it('real headings and tables with their own borders, and nothing typed becomes markup', () => {
    const html = docHtml(d, 'copy'), doc = new JSDOM(html).window.document;
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    expect(doc.querySelectorAll('h2').length).toBeGreaterThan(4);
    expect(doc.querySelector('td')!.getAttribute('style')).toMatch(/border/);
    expect(html).not.toMatch(/class=|<b>Emma/);
    expect(doc.body.textContent).toContain('<b>Emma</b> & "Co"');
    expect(html).toContain('One<br>Two');
  });
  it('and as plain words, with every one of them', () => {
    const s = docText(d);
    for (const x of ['Performance agreement', 'Emma', 'One\nTwo', '$2,400.00']) expect(s).toContain(x);
    expect(s).not.toMatch(/&amp;|<h|undefined/);
  });
});

describe('what this browser keeps', () => {
  it('odd or old data never breaks the page: unknown keys go, lengths and rows keep to their limits', () => {
    expect(clean(invoice, null)).toBeNull();
    expect(clean(invoice, 'x')).toBeNull();
    const v = clean(invoice, { number: 5, date: 'soon', event: 'a\u0000\u202eb', evil: '1', currency: 'XXX', items: [null, { what: 'x'.repeat(5000), qty: {} }, ...Array(500).fill({ what: 'y' })] })!;
    expect(v).not.toHaveProperty('evil');
    expect([v.number, v.date, v.event, v.currency]).toEqual(['', '', 'ab', '']);
    const rows = v.items as Row[], g = invoice.groups.find((x) => x.rows)!.rows!;
    expect(rows).toHaveLength(g.max);
    expect(rows[1].what.length).toBe(g.cols[0].max ?? 80);
    expect(rows[1].qty).toBe('');
  });
});

describe('in Italian and in Spanish', () => {
  it('every word of the forms, the sheets and the messages has a translation, with its places', () => {
    const src = readFileSync('site/src/ui/paper/index.ts', 'utf8'), said = [...src.matchAll(/\b(?:t|say)\(([^\n]*)/g)].flatMap((m) => [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => x[1]).filter((x) => /^[A-Z].*[a-z]/.test(x)));
    expect(said.length).toBeGreaterThan(8);
    for (const lang of ['it', 'es'] as const) {
      const miss = new Set<string>(), say = sayIn(lang, miss);
      for (const p of Object.values(PAPERS)) {
        paperHtml(p.id, say, lang);
        p.doc(emptyValues(p), { say, lang, blank: true });
        const v = p.example(say, lang);
        p.sums?.({ ...v, deposit: '999999' }, { say, lang });
        p.sums?.({ ...v, deposit: 'x' }, { say, lang });
        p.doc({ ...v, ...(p.id === 'invoice' ? { taxRate: '10' } : {}) }, { say, lang });
      }
      said.forEach(say);
      expect([...miss], lang).toEqual([]);
    }
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const d of [IT, ES]) for (const [k, v] of Object.entries(d)) if (/\{\w+\}/.test(k)) expect(holes(v), k).toBe(holes(k));
  });
  it('what a person types is never translated, nor read as a place to fill', () => {
    const say = sayIn('it');
    const d = docText(contract.doc({ ...contract.example(say, 'it'), band: 'Drums', client: '{band} $& Venue' }, { say, lang: 'it' }));
    expect(d).toContain('Drums');
    expect(d).toContain('{band} $& Venue');
    expect(fill('{a} and {b}', { a: '{b}', b: '$&' })).toBe('{b} and $&');
  });
  it('the built page is already in its language: labels, values and sheet', () => {
    for (const [slug, id] of [['tech-rider', 'rider'], ['band-contract', 'contract'], ['band-invoice', 'invoice']]) for (const lang of LANGS) {
      const rel = `templates/${slug}/index.html`, doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document;
      const root = doc.querySelector(`[data-paper="${id}"]`)!;
      expect(root.querySelector('[data-sheet] h3'), rel).not.toBeNull();
      const first = root.querySelector<HTMLInputElement>('input[data-f=band], input[data-f=number]')!;
      expect(first.value, rel).not.toBe('');
      const p = PAPERS[id as 'rider'], label = p.groups[0].name;
      expect(root.textContent!.includes(sayIn(lang)(label)), `${rel} ${lang}: ${label}`).toBe(true);
    }
  });
});

describe('in the page', () => {
  beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
  const start = (id: 'rider' | 'contract' | 'invoice' = 'invoice') => {
    document.body.innerHTML = `<div data-paper="${id}">${paperHtml(id, en, 'en')}</div>`;
    const root = document.querySelector<HTMLElement>('[data-paper]')!;
    initPaper(root);
    const $ = <T extends HTMLElement = HTMLInputElement>(q: string) => root.querySelector<T>(q)!;
    const type = (q: string, v: string) => { const f = $(q); f.focus(); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
    return { root, $, type, leave: (q: string) => $(q).dispatchEvent(new Event('change', { bubbles: true })), click: (q: string) => $(q).click(), sheet: () => $('[data-sheet]').textContent!.replace(/\s+/g, ' '), said: () => $('[data-say]').textContent };
  };
  it('the sheet follows what you type, and the typing isn’t interrupted', () => {
    const p = start();
    const f = p.$('[data-k="items.0.price"]');
    p.type('[data-k="items.0.price"]', '2.500');
    expect(document.activeElement).toBe(f);
    expect(p.sheet()).toContain('$2,500.00');
    expect(p.$('[data-sum]').textContent).toContain('$2,200.00');
  });
  it('"This is an example" is there only while it is one', () => {
    const p = start(), hint = () => p.$<HTMLElement>('.pp-top > :first-child').style.visibility;
    expect(hint()).toBe('');
    p.type('[data-f=number]', '9');
    expect(hint()).toBe('hidden');
    p.click('[data-example]');
    expect(hint()).toBe('');
  });
  it('on a computer the sheet moves to the part you’re filling in', () => {
    const p = start('rider'), sheet = p.$<HTMLElement>('[data-sheet]'), h = (w: string) => [...sheet.querySelectorAll('h4')].find((x) => x.textContent === w)!;
    h('Monitors').getBoundingClientRect = () => ({ top: 700 }) as DOMRect;
    h('Power').getBoundingClientRect = () => ({ top: 200 }) as DOMRect;
    p.$('[data-k="mixes.0.who"]').focus();
    expect(sheet.scrollTop).toBe(684);
    p.$('[data-k=power]').focus(); // the group is "Power and the rest"
    expect(sheet.scrollTop).toBe(868);
    p.$('[data-k=band]').focus();
    expect(sheet.scrollTop).toBe(0);
  });
  it('an amount it can’t read is said next to the field when you leave it, and goes away when it’s right', () => {
    const p = start(), q = '[data-k="deposit"]';
    p.type(q, '2k');
    expect(p.$(q).getAttribute('aria-invalid')).toBeNull();
    p.leave(q);
    expect(p.$(q).getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(p.$(q).getAttribute('aria-describedby')!)!.textContent).toMatch(/amount/i);
    p.type(q, '200');
    expect(p.$(q).getAttribute('aria-invalid')).toBeNull();
  });
  it('kept here from the first change, and there when you come back; the example alone is not', () => {
    let p = start('contract');
    vi.runAllTimers();
    expect(localStorage.length).toBe(0);
    p.type('[data-f=band]', 'The Paper Kings');
    vi.runAllTimers();
    p = start('contract');
    expect(p.$('[data-f=band]').value).toBe('The Paper Kings');
    expect(p.sheet()).toContain('The Paper Kings');
  });
  const kept = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join('\n');
  for (const [name, button] of [['Empty the form', '[data-empty]'], ['Back to the example', '[data-example]']]) it(`${name}: Undo brings your words back, after a reload too`, () => {
    let p = start('contract');
    p.type('[data-f=band]', 'The Paper Kings');
    vi.runAllTimers();
    p.click(button);
    p.click(button); // a second click doesn't take the copy's place
    vi.runAllTimers();
    p = start('contract');
    expect(p.$('[data-f=band]').value).not.toBe('The Paper Kings');
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    p.click('[data-undo]');
    expect(p.$('[data-f=band]').value).toBe('The Paper Kings');
    vi.runAllTimers();
    p = start('contract');
    expect(p.$('[data-f=band]').value).toBe('The Paper Kings');
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });
  it('the copy is never an untouched example nor an empty form', () => {
    let p = start('invoice');
    p.click('[data-empty]'); p.click('[data-example]'); p.click('[data-empty]');
    p.$('[data-add=items]').click(); // an empty line is still an empty form
    p.click('[data-example]');
    vi.runAllTimers();
    expect(kept()).not.toMatch(/Emma|\{/);
    p.type('[data-f=number]', 'MINE-1');
    p.click('[data-empty]'); p.click('[data-example]'); p.click('[data-empty]');
    vi.runAllTimers();
    p = start('invoice');
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('MINE-1');
  });
  it('new words written after emptying aren’t lost to the old ones: Undo swaps the two', () => {
    let p = start('invoice');
    p.type('[data-f=number]', 'OLD-1');
    p.click('[data-empty]');
    p.type('[data-f=number]', 'NEW-2');
    vi.runAllTimers();
    p = start('invoice');
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('OLD-1');
    vi.runAllTimers();
    p = start('invoice');
    expect(p.$('[data-f=number]').value).toBe('OLD-1');
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('NEW-2');
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('OLD-1');
  });
  it('on a shared computer: empty the form, delete the old copy, and nothing of yours is left', () => {
    const p = start('contract'), forget = () => p.$<HTMLButtonElement>('[data-forget]');
    expect(forget().hidden).toBe(true);
    p.type('[data-f=band]', 'The Paper Kings');
    vi.runAllTimers();
    p.click('[data-empty]');
    expect(forget().hidden).toBe(false);
    expect(kept()).toContain('Paper Kings');
    p.click('[data-forget]');
    vi.runAllTimers();
    expect(kept()).not.toContain('Paper Kings');
    expect(kept()).not.toContain('Emma');
    expect(forget().hidden).toBe(true);
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    expect(p.root.contains(document.activeElement)).toBe(true);
  });
  it('real work isn’t pushed out by an example with one word changed: Undo reaches both, after a reload too', () => {
    let p = start('contract');
    p.type('[data-f=band]', 'The Paper Kings'); p.type('[data-f=client]', 'Riverside Bar'); p.type('[data-f=venue]', 'Pier 9');
    p.click('[data-empty]');
    for (const x of ['a', 'b', 'c', 'd']) { p.click('[data-example]'); p.type('[data-f=start]', x); p.click('[data-empty]'); }
    vi.runAllTimers();
    p = start('contract');
    const seen: string[] = [];
    for (let i = 0; i < 6 && !p.$<HTMLButtonElement>('[data-undo]').disabled; i++) { p.click('[data-undo]'); seen.push(p.$('[data-f=band]').value); }
    expect(seen).toContain('The Paper Kings');
    p.click('[data-forget]');
    p.click('[data-empty]'); p.click('[data-forget]');
    vi.runAllTimers();
    expect(kept()).not.toMatch(/Paper Kings|Riverside|Emma/);
  });
  it('words typed after a reload aren’t lost on the way back to the old ones', () => {
    let p = start('invoice');
    p.type('[data-f=number]', 'OLD-1');
    p.click('[data-empty]');
    vi.runAllTimers();
    p = start('invoice');
    p.type('[data-f=number]', 'NEW-2'); p.leave('[data-f=number]'); p.type('[data-f=client]', 'New client'); p.leave('[data-f=client]');
    for (let i = 0; i < 9 && p.$('[data-f=number]').value !== 'OLD-1'; i++) p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('OLD-1');
    vi.runAllTimers();
    p = start('invoice');
    p.click('[data-undo]');
    expect([p.$('[data-f=number]').value, p.$('[data-f=client]').value]).toEqual(['NEW-2', 'New client']);
  });
  it('when there’s no room for the copy the saved work stays as it is; a second tap goes on without one', () => {
    const p = start('invoice'), box = localStorage;
    p.type('[data-f=number]', 'MINE-1');
    vi.runAllTimers();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.getItem(k), removeItem: (k: string) => box.removeItem(k), setItem: (k: string, v: string) => { if (/before/.test(k)) throw new Error('full'); box.setItem(k, v); } });
    p.click('[data-empty]');
    vi.runAllTimers();
    expect(box.getItem('bw-paper-invoice')).toContain('MINE-1');
    expect(p.$('[data-f=number]').value).toBe('MINE-1');
    expect(p.said()).toMatch(/Nothing has changed/);
    p.click('[data-empty]');
    expect(p.$('[data-f=number]').value).toBe('');
    vi.stubGlobal('localStorage', box);
  });
  it('two tabs: "Back to the example" and "Delete the old copy" count for both', () => {
    const p = start('invoice'), key = 'bw-paper-invoice', other = document.createElement('div');
    p.type('[data-f=number]', 'MINE-1');
    vi.runAllTimers();
    other.innerHTML = `<div data-paper="invoice">${paperHtml('invoice', en, 'en')}</div>`;
    document.body.append(other);
    const q = other.firstElementChild as HTMLElement, tap = (s: string) => q.querySelector<HTMLElement>(s)!.click(), number = () => p.$('[data-f=number]').value;
    initPaper(q);
    const tell = (k: string) => dispatchEvent(new StorageEvent('storage', { key: k }));
    tap('[data-example]'); tell(`${key}-before`); tell(key);
    expect(number()).toBe('2027-001');
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
    expect(p.$<HTMLButtonElement>('[data-forget]').hidden).toBe(false);
    tap('[data-forget]'); tell(`${key}-before`);
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
    expect(p.$<HTMLButtonElement>('[data-forget]').hidden).toBe(true);
    // Later, words of its own again: the old "deleted" doesn't count twice.
    p.type('[data-f=number]', 'MINE-3');
    vi.runAllTimers();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(false);
  });
  it('two tabs: this one takes what the other wrote, and Undo gives yours back', () => {
    const p = start('invoice'), key = 'bw-paper-invoice';
    p.type('[data-f=number]', 'HERE-1');
    vi.runAllTimers();
    const there = (n: string) => { localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), number: n })); dispatchEvent(new StorageEvent('storage', { key })); };
    there('THERE-2'); there('THERE-23');
    expect(p.$('[data-f=number]').value).toBe('THERE-23');
    expect(p.sheet()).toContain('THERE-23');
    expect(p.said()).toMatch(/another tab/);
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe('HERE-1');
    vi.runAllTimers();
    expect(kept()).toContain('HERE-1');
  });
  it('two tabs: what you’re typing right now isn’t replaced under your fingers', () => {
    const p = start('invoice'), key = 'bw-paper-invoice';
    p.type('[data-f=number]', 'HERE-1');
    localStorage.setItem(key, JSON.stringify({ ...invoice.example(en, 'en'), number: 'THERE-2' }));
    dispatchEvent(new StorageEvent('storage', { key }));
    expect(p.$('[data-f=number]').value).toBe('HERE-1');
    vi.runAllTimers();
    expect(kept()).toContain('HERE-1');
  });
  it('a tab that was asleep catches up when you come back to it', () => {
    const p = start('invoice'), key = 'bw-paper-invoice';
    localStorage.setItem(key, JSON.stringify({ ...invoice.example(en, 'en'), number: 'THERE-2' }));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(p.$('[data-f=number]').value).toBe('THERE-2');
  });
  it('a file or a copy with blank totals says so, names the amount and takes you there', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { write: () => Promise.resolve() }, configurable: true });
    vi.stubGlobal('ClipboardItem', class { constructor(public parts: unknown) {} });
    const p = start(), q = '[data-k="items.1.price"]';
    p.type(q, '2k');
    for (const [how, first] of [['[data-copy]', /^Copied, but the totals are blank/], ['[data-pdf]', /^PDF ready, but the totals are blank/]] as const) {
      p.$('[data-f=number]').focus();
      URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
      p.click(how);
      await vi.waitFor(() => expect(p.said(), how).toMatch(first));
      expect(p.said(), how).toContain('Price, line 2');
      expect((document.activeElement as HTMLElement).dataset.k).toBe('items.1.price');
      expect(p.$(q).getAttribute('aria-invalid')).toBe('true');
    }
    vi.unstubAllGlobals();
  });
  it('the error waits until the press is over: a button that moves under the finger loses its click', () => {
    const p = start(), q = '[data-k="items.1.price"]';
    p.type(q, '2k');
    p.$('[data-pdf]').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    p.leave(q); // the browser says "change" as the button takes the focus
    expect(p.$(q).getAttribute('aria-invalid')).toBeNull();
    p.$('[data-pdf]').dispatchEvent(new Event('pointerup', { bubbles: true }));
    vi.advanceTimersByTime(50);
    expect(p.$(q).getAttribute('aria-invalid')).toBe('true');
  });
  it('a minus where it makes no sense is explained by the field', () => {
    const p = start(), said = (q: string) => document.getElementById(p.$(q).getAttribute('aria-describedby') ?? '')?.textContent ?? '';
    for (const [q, x, re] of [['[data-k="items.0.price"]', '-100', /minus.*discount/i], ['[data-k="items.0.qty"]', '-1', /minus/i], ['[data-k="items.0.price"]', '999999999', /100,000,000/], ['[data-k="items.0.qty"]', '20000', /10,000/]] as const) {
      p.type(q, x); p.leave(q);
      expect(said(q), `${q} ${x}`).toMatch(re);
    }
    p.type('[data-f=deposit]', '-600'); p.leave('[data-f=deposit]');
    expect(p.$('[data-f=deposit]').getAttribute('aria-invalid')).toBeNull();
  });
  it('the error is beside the label, not in the field’s name', () => {
    for (const id of ['invoice', 'contract'] as const) {
      const p = start(id);
      const errs = [...p.root.querySelectorAll('.pp-e')];
      expect(errs.length).toBeGreaterThan(1);
      for (const e of errs) { expect(e.closest('label')).toBeNull(); expect(e.parentElement!.querySelector('label')).not.toBeNull(); }
    }
  });
  it('the balance is read out once you stop typing, not at every key', () => {
    const p = start(), live = p.$('[data-live]');
    expect(live.getAttribute('role')).toBe('status');
    vi.advanceTimersByTime(3000);
    expect(live.textContent).toBe('');
    for (const s of ['3', '30', '300', '3000']) { p.type('[data-k="items.0.price"]', s); vi.advanceTimersByTime(300); expect(live.textContent).toBe(''); }
    vi.advanceTimersByTime(3000);
    expect(live.textContent).toMatch(/Balance due.*\$2,700\.00/);
    p.type('[data-k="items.0.price"]', '3k');
    vi.advanceTimersByTime(3000);
    expect(live.textContent).toMatch(/needs fixing/);
  });
  it('rows come and go, focus stays in the form, and Undo brings a row back', () => {
    const p = start();
    const n = () => p.root.querySelectorAll('[data-k$=".what"]').length, was = n();
    p.$('[data-add=items]').focus(); p.click('[data-add=items]');
    expect(n()).toBe(was + 1);
    expect((document.activeElement as HTMLElement).dataset.k).toBe(`items.${was}.what`);
    p.$('[data-del="items.0"]').focus(); p.click('[data-del="items.0"]');
    expect(n()).toBe(was);
    expect(p.root.contains(document.activeElement)).toBe(true);
    p.click('[data-undo]'); p.click('[data-undo]');
    expect(n()).toBe(was);
  });
  it('typing is one step back, not one per letter', () => {
    const p = start();
    const was = p.$('[data-f=number]').value;
    for (const s of ['1', '12', '123']) p.type('[data-f=number]', s);
    p.click('[data-undo]');
    expect(p.$('[data-f=number]').value).toBe(was);
    expect(p.$<HTMLButtonElement>('[data-undo]').disabled).toBe(true);
  });
  it('when the browser can’t keep it, it says so', () => {
    const p = start(), real = globalThis.localStorage;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    p.type('[data-f=number]', '9');
    vi.runAllTimers();
    vi.stubGlobal('localStorage', real);
    expect(p.said()).toMatch(/PDF/);
  });
  it('Copy hands over a formatted version and a plain one', async () => {
    const write = vi.fn((_: unknown[]) => Promise.resolve());
    class Item { constructor(public parts: Record<string, Blob>) {} }
    vi.stubGlobal('ClipboardItem', Item);
    Object.defineProperty(navigator, 'clipboard', { value: { write }, configurable: true });
    const p = start();
    p.click('[data-copy]');
    await vi.advanceTimersByTimeAsync(50);
    const item = write.mock.calls[0][0][0] as Item;
    expect(Object.keys(item.parts).sort()).toEqual(['text/html', 'text/plain']);
    expect(p.said()).toMatch(/Copied/);
    vi.unstubAllGlobals();
  });
  it('no way to put a contract or an invoice in a link, and the page never writes the address', () => {
    for (const f of ['index', 'view', 'form', 'contract', 'invoice', 'rider']) expect(readFileSync(`site/src/ui/paper/${f}.ts`, 'utf8'), f).not.toMatch(/location\.|history\.|fetch\(|sendBeacon|btoa/);
    for (const id of ['contract', 'invoice', 'rider'] as const) expect(paperHtml(id, en, 'en')).not.toMatch(/data-link|<form/);
  });
});

/** The words on the 3D pads are drawn on a canvas, where the page check can't read them. */
describe('the pads on the templates, the band guide and the OnSong page', () => {
  const faces = readFileSync('site/src/look3d/guides.ts', 'utf8').split('\n')
    .filter((l) => /^\s+'?(free-tools|guides|templates|tech-rider|band-contract|band-invoice|start-a-band|compare-onsong)'?: \[\[/.test(l))
    .flatMap((l) => [...l.slice(l.indexOf('[[')).matchAll(/'([^']*)'/g)].map((m) => m[1].replace(/^~/, ''))).filter((w) => w && w[0] !== '@');
  it('the faces are read', () => { expect(faces).toContain('We bring'); });
  for (const lang of ['it', 'es'] as const) it(`${lang}: every word has a translation`, () => {
    const t = makeTranslator(lang, lang === 'it' ? IT : ES, SAME);
    expect([...new Set(faces)].filter((f) => !t.skip(f) && t.text(f) == null)).toEqual([]);
  });
});

describe('one word for one thing', () => {
  const words = (rel: string, lang: 'it' | 'es') => { const doc = new JSDOM(finalizePage(englishPage(rel), rel, lang)).window.document, m = doc.querySelector('main')!; m.querySelectorAll('script,style').forEach((x) => x.remove()); return `${doc.title} ${[...doc.querySelectorAll('meta[content]')].map((x) => x.getAttribute('content')).join(' ')} ${m.innerHTML}`; };
  const OURS = ['free-tools', 'guides', 'templates', 'templates/tech-rider', 'templates/band-contract', 'templates/band-invoice', 'guides/how-to-start-a-band', 'compare/onsong'];
  it('in Spanish a band is a grupo and the drawing is a stage plot, on the pages and on the PDFs', () => {
    const NO = /\bbandas?\b|plano de(l)? escenario/i;
    for (const p of OURS) expect(words(`${p}/index.html`, 'es').match(NO)?.[0], p).toBeUndefined();
    const say = sayIn('es');
    for (const p of Object.values(PAPERS)) for (const d of [p.doc(p.example(say, 'es'), { say, lang: 'es' }), p.doc(emptyValues(p), { say, lang: 'es', blank: true })]) expect(docText(d).match(NO)?.[0], p.id).toBeUndefined();
    for (const p of Object.values(PAPERS)) expect(p.missing(emptyValues(p)).map(say).join().match(NO)).toBeNull();
  });
  it('the app’s own balance request keeps the name it has in the app', () => {
    for (const [lang, name, no] of [['it', /richiest[ae] di saldo/i, /diventa una fattura/i], ['es', /solicitud(es)? de saldo/i, /se convierte en una factura/i]] as const) {
      const app = readFileSync(`src/lib/i18n/locales/${lang}.ts`, 'utf8');
      expect(app).toMatch(new RegExp(`"Invoice": "${name.source}"`, 'i'));
      expect(words('templates/band-invoice/index.html', lang)).toMatch(name);
      expect(words('templates/band-invoice/index.html', lang)).not.toMatch(no);
      expect(words('compare/onsong/index.html', lang)).toMatch(name);
    }
  });
  it('in Italian and Spanish the invoice page is a payment request, on the page and on the paper', () => {
    for (const [lang, name, line, file, no] of [
      ['it', 'Richiesta di pagamento', 'Documento proforma: non è una fattura.', 'richiesta-pagamento', /fattur/i],
      ['es', 'Solicitud de pago', 'Documento proforma: no es una factura.', 'solicitud-pago', /factur/i],
    ] as const) {
      const say = sayIn(lang);
      for (const blank of [false, true]) {
        const d = invoice.doc(blank ? emptyValues(invoice) : invoice.example(say, lang), { say, lang, blank }), text = docText(d);
        expect(d.title).toMatch(new RegExp(`^${name}`));
        expect(text).toContain(name);
        expect(text).toContain(line);
        expect(text.replace(line, ''), `${lang} paper`).not.toMatch(no);
        // …and it's on the PDF, in one piece, on the first page.
        expect(toPages(d, lang)[0].ops.some((o) => o.k === 'text' && o.s === line)).toBe(true);
      }
      expect(invoice.file!(say, lang)).toBe(file);
      // On the pages the word is there only to say what this is not, and who does issue one.
      const dom = new JSDOM(finalizePage(englishPage('templates/band-invoice/index.html'), 'templates/band-invoice/index.html', lang)).window.document;
      const h = (q: string) => dom.querySelector(q)!.textContent!.replace(/\s+/g, ' ').trim(), meta = (q: string) => dom.querySelector(q)!.getAttribute('content')!;
      expect(dom.title.toLowerCase()).toContain(`${name.toLowerCase()} ${lang === 'it' ? 'per band' : 'para grupos'} (proforma)`);
      expect(h('h1').toLowerCase()).toContain(name.toLowerCase());
      expect(meta('meta[name=description]')).toMatch(lang === 'it' ? /non è una fattura/ : /no es una factura/);
      expect([meta('meta[property="og:title"]'), meta('meta[name="twitter:title"]')].join().toLowerCase()).toContain(name.toLowerCase());
      const tool = JSON.parse([...dom.querySelectorAll('script[type="application/ld+json"]')].map((x) => x.textContent!).find((x) => x.includes('#tool'))!)['@graph'] as { '@id'?: string; name?: string }[];
      expect(tool.find((x) => x['@id']?.endsWith('#tool'))!.name!.toLowerCase()).toContain(name.toLowerCase());
      dom.querySelectorAll('script,style').forEach((x) => x.remove());
      const text = dom.querySelector('main')!.textContent!, allowed = [line, ...[...dom.querySelectorAll('.gqa details')].filter((x) => no.test(x.textContent!)).map((x) => x.textContent!)];
      expect(allowed.length, 'one answer says what it is, one says why tax stays out').toBeLessThanOrEqual(3);
      expect(allowed.reduce((t, x) => t.split(x).join(''), text).match(new RegExp(`.{30}${no.source}.{20}`, 'i'))?.[0], lang).toBeUndefined();
      const faq = allowed.slice(1).join(' ');
      expect(faq).toMatch(lang === 'it' ? /programma di fatturazione o con il commercialista/ : /programa de facturación o con su gestoría/);
      for (const p of ['templates', 'templates/tech-rider', 'templates/band-contract', 'guides/how-to-start-a-band']) expect(words(`${p}/index.html`, lang).match(no)?.[0], `${lang} ${p}`).toBeUndefined();
    }
  });
  it('in English it stays an invoice, with nothing about Italy or Spain', () => {
    const d = docText(invoice.doc(invoice.example(en, 'en'), { say: en, lang: 'en' }));
    expect(d).toMatch(/^Invoice/);
    expect(d).not.toMatch(/proforma/i);
    expect(invoice.file!(en, 'en')).toBe('Invoice');
    expect(new JSDOM(englishPage('templates/band-invoice/index.html')).window.document.querySelector('h1')!.textContent).toBe('Free band invoice template.');
    expect(englishPage('templates/band-invoice/index.html')).not.toMatch(/proforma|Italy|Spain|payment request/i);
  });
  it('what the app itself sends has the app’s own name on every page', () => {
    for (const [lang, no] of [['it', /fattur[ae]\b(?! annuale)/i], ['es', /facturas?\b/i]] as const) for (const p of ['index', 'pricing/index', 'faq/index', 'agencies/index', 'compare/bandhelper/index', 'compare/onsong/index']) {
      // Saying what it is not is fine: "Non è una fattura fiscale".
      const page = words(`${p}.html`, lang).replace(/Non è una fattura fiscale|No es una factura fiscal/g, '');
      expect(page.match(new RegExp(`.{40}${no.source}`, 'i'))?.[0], `${lang} ${p}`).toBeUndefined();
    }
    for (const d of [IT, ES]) for (const k of ['Overtime started. It goes on the final invoice.', 'Everyone is done. Invoices go out Sunday at 9.']) expect(d[k]).toMatch(/richiest|solicitud/);
  });
  it('OnSong costs less for one person, and the page says it', () => {
    const page = new JSDOM(englishPage('compare/onsong/index.html')).window.document.querySelector('main')!.textContent!;
    expect(page).toMatch(/For one person[^.]*OnSong costs less/);
    expect(page).toMatch(/\$19\.95/);
    expect(page).toMatch(/With Premium, a computer’s browser can edit the songs too/);
  });
});

describe('the two sides of an invoice', () => {
  it('each keeps its own address, contact and number, together', () => {
    const d = invoice.doc({ ...invoice.example(en, 'en'), clientTax: '22-2' }, { say: en, lang: 'en' });
    const text = docText(d);
    expect(text).toContain('From: Velvet Static\n27 Sample St, Brooklyn, NY\n(555) 010-0142\n');
    expect(text).toContain('To: Emma Parker\n9 Example Ave, Beacon, NY\nemma@example.com\nTax number: 22-2');
    expect(text).not.toMatch(/^Address:/m);
  });
});

describe('a page never ends with a heading', () => {
  for (const lang of LANGS) for (const id of ['rider', 'contract', 'invoice'] as const) it(`${id}, ${lang}, blank and filled`, () => {
    const p = PAPERS[id], say = sayIn(lang);
    for (const d of [p.doc(emptyValues(p), { say, lang, blank: true }), p.doc(p.example(say, lang), { say, lang })])
      for (const page of toPages(d, lang)) {
        const texts = page.ops.filter((o) => o.k === 'text' && !/^\d+ \/ \d+$/.test(o.s)) as { s: string; y: number; bold?: boolean; size: number }[];
        const last = texts.at(-1)!, after = page.ops.some((o) => o.k === 'poly' && o.at[0][1] > last.y);
        expect(!last.bold || after, `${last.s} closes a page`).toBe(true);
      }
  });
});
