/**
 * A paper as a list of plain blocks, already in the page's language, and the
 * three ways to show it: on the page and on the clipboard (docHtml), as words
 * (docText), and on as many Letter or A4 pages as it takes (toPages, written by
 * maker/pdf.ts). Nothing typed is ever cut: long words go to the next line,
 * long lists to the next page. An empty value is a line to write on.
 */
import type { Lang } from '../../i18n/langs';
import { esc } from '../maker/about';
import { A4, LETTER, widthOf, wrap, type Ink, type Op, type Page } from '../maker/paper';

export type Fact = { l: string; s: string };
export type Block =
  | { k: 'title'; s: string; sub?: string }
  | { k: 'h'; s: string }
  /** `room`: how many lines to leave when there is nothing. */
  | { k: 'text'; s: string; l?: string; room?: number }
  /** One or two facts side by side. */
  | { k: 'facts'; rows: Fact[][] }
  | { k: 'table'; head: string[]; w: number[]; right?: number; rows: string[][] }
  /** Things to tick: a box and its words. */
  | { k: 'checks'; rows: string[] }
  | { k: 'sums'; rows: (Fact & { big?: boolean })[] }
  | { k: 'sign'; words: [name: string, signature: string, date: string]; who: { h: string; name: string }[] };
export type Doc = { title: string; blocks: Block[]; blank?: boolean };

const LINE = '____________________';

/* ── words ── */
export const docText = (d: Doc) => d.blocks.map((b) => {
  const fact = (f: Fact) => `${f.l}: ${f.s || LINE}`;
  switch (b.k) {
    case 'title': return [b.s, b.sub].filter(Boolean).join('\n');
    case 'h': return `\n${b.s}`;
    case 'text': return `${b.l ? `${b.l}: ` : ''}${b.s || LINE}`;
    case 'facts': return b.rows.flat().map(fact).join('\n');
    case 'table': return [b.head, ...b.rows].map((r) => r.map((c) => c.replace(/\n/g, ' ')).join(' | ')).join('\n');
    case 'checks': return b.rows.map((r) => `[ ] ${r}`).join('\n');
    case 'sums': return b.rows.map(fact).join('\n');
    case 'sign': return b.who.map((w) => `\n${w.h}\n${b.words[0]}: ${w.name || LINE}\n${b.words[1]}: ${LINE}\n${b.words[2]}: ${LINE}`).join('\n');
  }
}).join('\n').trim();

/* ── HTML: on the page with classes, on the clipboard with its own styles and real headings ── */
export function docHtml(d: Doc, as: 'page' | 'copy'): string {
  const copy = as === 'copy', [H1, H2] = copy ? ['h1', 'h2'] : ['h3', 'h4'];
  const css = (cls: string, style: string) => (copy ? ` style="${style}"` : ` class="${cls}"`);
  const val = (s: string) => (s ? esc(s).replace(/\n/g, '<br>') : copy ? LINE : '<i class="pp-ln"></i>');
  const TD = 'border:1px solid #c8c6c3;padding:4px 7px;vertical-align:top;text-align:left', TABLE = 'border-collapse:collapse;width:100%';
  const facts = (rows: Fact[][], end = false) => `<table${css(end ? 'pp-f pp-end' : 'pp-f', TABLE)}><tbody>${rows.map((r) => `<tr>${r.map((f, i) =>
    `<td${css('pp-l', `${TD};color:#555`)}>${esc(f.l)}</td><td${css('v', TD)}${r.length === 1 && rows.some((x) => x.length > 1) ? ' colspan="3"' : ''}>${val(f.s)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return d.blocks.map((b) => {
    switch (b.k) {
      case 'title': return `<${H1}>${esc(b.s)}</${H1}>${b.sub ? `<p${css('pp-sub', 'font-weight:bold')}>${val(b.sub)}</p>` : ''}`;
      case 'h': return `<${H2}>${esc(b.s)}</${H2}>`;
      case 'text': return `<p>${b.l ? `<strong>${esc(b.l)}</strong><br>` : ''}${val(b.s)}</p>`;
      case 'facts': return facts(b.rows);
      case 'table': return `<table${css(b.head[0] && b.head.length === 4 ? 'pp-t c4' : 'pp-t', TABLE)}><thead><tr>${b.head.map((h, i) => `<th scope="col"${css(b.right != null && i >= b.right ? 'r' : '', `${TD}${b.right != null && i >= b.right ? ';text-align:right' : ''}`)}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) =>
        `<tr>${r.map((c, i) => `<td${css(b.right != null && i >= b.right ? 'r' : '', `${TD}${b.right != null && i >= b.right ? ';text-align:right' : ''}`)}>${c ? esc(c).replace(/\n/g, '<br>') : '&nbsp;'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      case 'checks': return `<ul>${b.rows.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`;
      case 'sums': return copy ? facts(b.rows.map((f) => [f])) : `<dl class="pp-sum">${b.rows.map((f) => `<div${f.big ? ' class="big"' : ''}><dt>${esc(f.l)}</dt><dd>${val(f.s)}</dd></div>`).join('')}</dl>`;
      case 'sign': return `<table${css('pp-sign', TABLE)}><tbody><tr>${b.who.map((w) => `<td${css('', `${TD};width:50%`)}><strong>${esc(w.h)}</strong><br>${esc(b.words[0])}: ${w.name ? esc(w.name) : LINE}<br><br>${esc(b.words[1])}: ${LINE}<br><br>${esc(b.words[2])}: ${LINE}</td>`).join('')}</tr></tbody></table>`;
    }
  }).join('');
}

/* ── paper ── */
const GREY: Ink = [90, 88, 86], HAIR: Ink = [200, 198, 195], RULE: Ink = [120, 118, 116];
const M = 48, SIZE = 10.5, LEAD = 14, WRITE = 21;
/** `room`: lines to write on when there are no words. */
type Cell = { x: number; w: number; s: string; bold?: boolean; ink?: Ink; size?: number; right?: boolean; room?: number };

export function toPages(d: Doc, lang: Lang): Page[] {
  const { w, h } = lang === 'en' ? LETTER : A4, inner = w - M * 2, bottom = h - 52;
  const pages: Page[] = [];
  let ops: Op[] = [], y = M;
  const fresh = () => { ops = []; pages.push({ w, h, title: d.title, ops }); y = M; };
  fresh();
  const rule = (x: number, yy: number, len: number, ink = HAIR, lw = 0.6) => ops.push({ k: 'poly', at: [[x, yy], [x + len, yy]], line: ink, lw });
  const left = () => bottom - y;
  /** A new page, unless this much still fits here. */
  const need = (n: number) => { if (left() < n && y > M) fresh(); };

  /** Cells side by side, line by line. It moves whole to the next page when it can, and is split when it is longer than one. */
  const row = (cells: Cell[], o: { lead?: number; flow?: boolean; again?: () => void } = {}) => {
    const lines = cells.map((c) => (c.s ? wrap(c.s, c.size ?? SIZE, c.w, c.bold) : Array<null>(c.room ?? 0).fill(null)) as (string | null)[]);
    const n = Math.max(1, ...lines.map((l) => l.length)), steps = Array.from({ length: n }, (_, i) => (lines.some((l) => l[i] === null) ? WRITE : o.lead ?? LEAD)), all = steps.reduce((t, v) => t + v, 0);
    const turn = () => { fresh(); o.again?.(); };
    if (!o.flow && all > left() && all <= bottom - M - 30 && y > M) turn();
    steps.forEach((step, i) => {
      if (left() < step && y > M) turn();
      const base = y + step - 4;
      cells.forEach((c, j) => {
        const s = lines[j][i], size = c.size ?? SIZE;
        if (s === null) rule(c.x, base + 2.5, c.w, RULE);
        else if (s) ops.push({ k: 'text', x: c.right ? c.x + c.w - widthOf(s, size, c.bold) : c.x, y: base, s, size, bold: c.bold, ink: c.ink });
      });
      y += step;
    });
  };
  const factRow = (r: Fact[]) => {
    const two = r.length > 1, col = two ? (inner - 24) / 2 : inner, lw = 98;
    row(r.flatMap((f, i): Cell[] => { const x = M + i * (col + 24); return [{ x, w: lw - 6, s: f.l, ink: GREY }, { x: x + lw, w: col - lw, s: f.s, room: 1 }]; }));
    y += 3;
  };

  /** What a text needs under its label (and its heading) before it may start: all of it, or its first lines when it is split anyway. */
  const start = (b: { l?: string; s: string; room?: number }) => (b.l ? LEAD : 0) + (!b.s ? WRITE * Math.min(2, b.room ?? 1) : LEAD * (b.s.length > 500 ? 3 : wrap(b.s, SIZE, inner).length)) + 4;

  d.blocks.forEach((b, at) => {
    switch (b.k) {
      case 'title':
        row([{ x: M, w: inner, s: b.s, size: 24, bold: true }], { lead: 28 });
        if (b.sub) row([{ x: M, w: inner, s: b.sub, size: 13, bold: true }], { lead: 17 });
        y += 8;
        break;
      case 'h': {
        // Never alone at the bottom: with the start of what it names.
        const next = d.blocks[at + 1];
        need(next?.k === 'sign' ? 190 : next?.k === 'table' ? 92 : next?.k === 'text' ? 34 + start(next) : 72);
        if (y > M) y += 9;
        rule(M, y, inner);
        y += 5;
        row([{ x: M, w: inner, s: b.s, size: 12.5, bold: true }], { lead: 17 });
        y += 3;
        break;
      }
      case 'text':
        if (b.l) { need(start(b)); row([{ x: M, w: inner, s: b.l, ink: GREY }]); }
        row([{ x: M, w: inner, s: b.s, room: b.room ?? 1 }], { flow: !b.s || b.s.length > 500 });
        y += 5;
        break;
      case 'facts':
        b.rows.forEach(factRow);
        break;
      case 'table': {
        const gap = 10, wide = inner - gap * (b.w.length - 1), sum = b.w.reduce((t, v) => t + v, 0);
        let x = M;
        const cols = b.w.map((v, i) => { const c = { x, w: (wide * v) / sum, right: b.right != null && i >= b.right }; x += c.w + gap; return c; });
        const head = () => { row(cols.map((c, i) => ({ ...c, s: b.head[i], size: 9, bold: true, ink: GREY })), { lead: 12 }); y += 2; rule(M, y, inner, RULE); y += 2; };
        need(48);
        head();
        for (const r of b.rows) {
          row(cols.map((c, i) => ({ ...c, s: r[i] })), { lead: d.blank ? 18 : LEAD, again: head });
          y += 2;
          rule(M, y, inner);
          y += 2;
        }
        y += 4;
        break;
      }
      case 'checks':
        for (const s of b.rows) {
          need(LEAD);
          ops.push({ k: 'rect', x: M, y: y + 2.5, w: 9, h: 9, line: [0, 0, 0], lw: 0.9 });
          row([{ x: M + 18, w: inner - 18, s }]);
          y += 3;
        }
        break;
      case 'sums':
        need(b.rows.length * 20 + 10);
        y += 4;
        for (const f of b.rows) {
          if (f.big) { y += 3; rule(M + inner * 0.45, y, inner * 0.55, [0, 0, 0], 1.2); y += 4; }
          const size = f.big ? 13 : SIZE, lw = inner * 0.3;
          row([{ x: M + inner * 0.45, w: lw - 8, s: f.l, size, bold: f.big, ink: f.big ? undefined : GREY }, { x: M + inner * 0.45 + lw, w: inner * 0.55 - lw, s: f.s, size, bold: f.big, right: true, room: 1 }], { lead: f.big ? 18 : LEAD });
          y += 2;
        }
        y += 4;
        break;
      case 'sign': {
        const col = (inner - 28) / 2, lw = 62, X = (i: number) => M + i * (col + 28);
        const each = (f: (who: { h: string; name: string }, i: number) => Cell[], lead?: number) => row(b.who.flatMap(f), { lead });
        need(46 + 3 * WRITE + 24 + Math.max(...b.who.map((p) => wrap(p.name, SIZE, col - lw).length + wrap(p.h, SIZE, col, true).length)) * LEAD);
        each((p, i) => [{ x: X(i), w: col, s: p.h, bold: true }]);
        y += 4;
        each((p, i) => [{ x: X(i), w: lw - 6, s: b.words[0], ink: GREY }, { x: X(i) + lw, w: col - lw, s: p.name, room: 1 }]);
        for (const word of b.words.slice(1)) { y += 10; each((_, i) => [{ x: X(i), w: lw - 6, s: word, ink: GREY }, { x: X(i) + lw, w: col - lw, s: '', room: 1 }]); }
        y += 6;
        break;
      }
    }
  });
  if (pages.length > 1) pages.forEach((p, i) => { const s = `${i + 1} / ${pages.length}`; p.ops.push({ k: 'text', x: w - M - widthOf(s, 9), y: h - 30, s, size: 9, ink: GREY }); });
  return pages;
}
