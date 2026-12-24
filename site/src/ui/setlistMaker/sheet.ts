/**
 * A show on paper: the stage sheet (a page a set, letters as big as they go),
 * the band's sheet with everything on it, the empty one to fill in by hand; and
 * the same list as words for a chat and as a table for a document.
 * No title is ever cut: it gets a little smaller, then it takes another line.
 */
import { esc, type Say } from '../maker/about';
import { A4, BLACK, GREY, HAIR, LETTER, slugOf, WHITE, widthOf, wrap, type Ink, type Op, type Page } from '../maker/paper';
import { against, asLine, clock, isSong, showTime, timeOf, type Show, type Song, type SongSet } from './model';

type Paper = { metric: boolean };
const EDGE = 34;
const size = (o: Paper) => (o.metric ? A4 : LETTER);
const text = (x: number, y: number, s: string, sz: number, bold = false, ink: Ink = BLACK): Op => ({ k: 'text', x, y, s, size: sz, bold, ink });
const rule = (x: number, y: number, w: number, lw = 1, ink: Ink = BLACK): Op => ({ k: 'poly', at: [[x, y], [x + w, y]], line: ink, lw });
/** As big as `sz`, or smaller until it is no wider than `max`. */
const snug = (s: string, sz: number, max: number, bold = false) => Math.min(sz, (max / (widthOf(s, 1, bold) || 1)) * 0.999);
const toRight = (x: number, y: number, s: string, sz: number, bold = false, ink: Ink = BLACK) => text(x - widthOf(s, sz, bold), y, s, sz, bold, ink);

export const nameOf = (x: SongSet, n: number, say: Say) => x.name.trim() || say(`Set ${n + 1}`);
/** "Set 1: Dinner". */
const longName = (x: SongSet, n: number, say: Say) => [say(`Set ${n + 1}`), x.name.trim()].filter(Boolean).join(': ');
export const missingOf = (n: number, say: Say) => say(n === 1 ? '1 song has no length' : `${n} songs have no length`);
/** How long it is, with the songs nobody can count said out loud. */
export const lasts = (t: { songs: number; missing: number; secs: number }, say: Say) =>
  [t.songs > t.missing ? clock(t.secs) : '', t.missing ? missingOf(t.missing, say) : ''].filter(Boolean).join(', ');
const filled = (s: Show) => s.sets.map((x, n) => ({ x, n })).filter(({ x }) => x.rows.some(isSong));

/* ── the stage sheet ── */

type Look = { keys: boolean; notes: boolean };
type Laid = { h: number; draw: (x: number, y: number, n: number) => Op[] };
/** The title at S when it fits, down to three quarters of it on one line, then on more lines. */
function titled(s: string, S: number, max: number) {
  const one = snug(s, S, max, true);
  if (one >= S * 0.74) return { size: one, lines: [s] };
  const word = Math.max(...s.split(' ').map((w) => widthOf(w, 1, true))), whole = Math.min(S * 0.86, (max / word) * 0.999);
  const sz = whole >= S * 0.5 ? whole : S * 0.6;
  return { size: sz, lines: wrap(s, sz, max, true) };
}
function column(rows: SongSet['rows'], S: number, w: number, look: Look, say: Say) {
  const left = widthOf(rows.length > 9 ? '88' : '8', S * 0.42) + S * 0.32, ks = S * 0.56;
  const right = look.keys ? Math.min(w * 0.24, Math.max(0, ...rows.filter(isSong).filter((r) => r.key).map((r) => widthOf(r.key, ks) + S * 0.35))) : 0;
  return rows.map((r): Laid => {
    if (!isSong(r)) {
      const h = Math.min(S * 0.52, 26), word = say('Encore').toUpperCase();
      return { h: h + S * 0.26, draw: (x, y) => [{ k: 'rect', x, y: y + S * 0.1, w, h, fill: BLACK }, text(x + h * 0.4, y + S * 0.1 + h * 0.76, word, snug(word, h * 0.72, w - h, true), true, WHITE)] };
    }
    const t = titled(r.title, S, w - left - right), ns = Math.min(S * 0.44, 20), notes = look.notes && r.note ? wrap(r.note, ns, w - left - right) : [];
    return {
      h: t.lines.length * t.size * 1.04 + notes.length * ns * 1.15 + S * 0.16,
      draw: (x, y, n) => {
        const base = y + S * 0.08 + t.size * 0.82;
        return [
          text(x, base, String(n), S * 0.42),
          ...t.lines.map((l, i) => text(x + left, base + i * t.size * 1.04, l, t.size, true)),
          ...notes.map((l, i) => text(x + left, y + S * 0.08 + t.lines.length * t.size * 1.04 + ns * (0.86 + i * 1.15), l, ns)),
          ...(right && r.key ? [toRight(x + w, base, r.key, snug(r.key, ks, right - S * 0.3))] : []),
        ];
      },
    };
  });
}
/** The rows in one column or two: where to cut, and how tall it gets. */
function cut(rows: SongSet['rows'], laid: Laid[], cols: number) {
  const sum = (a: Laid[]) => a.reduce((n, x) => n + x.h, 0);
  if (cols === 1) return { k: rows.length, h: sum(laid) };
  let best = { k: rows.length, h: Infinity };
  for (let k = 1; k < rows.length; k++) {
    // The encore line opens a column, it never closes one.
    const h = isSong(rows[k - 1]) ? Math.max(sum(laid.slice(0, k)), sum(laid.slice(k))) : Infinity;
    if (h < best.h) best = { k, h };
  }
  return best;
}
const GUT = 26, BIGGEST = 62;
/** The biggest letters that keep the whole set on one page. */
function biggest(rows: SongSet['rows'], w: number, h: number, look: Look, say: Say) {
  const at = (cols: number) => {
    const cw = cols === 1 ? w : (w - GUT) / 2;
    let lo = 1, hi = BIGGEST;
    const fits = (S: number) => cut(rows, column(rows, S, cw, look, say), cols).h <= h;
    if (fits(hi)) lo = hi; else while (hi - lo > 0.25) { const S = (lo + hi) / 2; if (fits(S)) lo = S; else hi = S; }
    return { S: lo, cols, cw };
  };
  const one = at(1);
  // Two columns are harder to follow: only when the letters really gain from it.
  const two = one.S < 34 && rows.length > 7 ? at(2) : one;
  return two.S > one.S * 1.15 ? two : one;
}
function stagePage(s: Show, x: SongSet, n: number, all: { n: number }[], say: Say, o: Paper): Page {
  const { w: W, h: H } = size(o), w = W - EDGE * 2, name = nameOf(x, n, say), ops: Op[] = [];
  const no = all.length > 1 ? `${all.findIndex((y) => y.n === n) + 1} / ${all.length}` : '';
  ops.push(text(EDGE, EDGE + 18, name, snug(name, 24, w * 0.8, true), true));
  if (no) ops.push(toRight(W - EDGE, EDGE + 18, no, 14));
  let y = EDGE + 27;
  if (s.band || s.event) {
    const half = s.band && s.event ? w * 0.48 : w;
    y += 13;
    if (s.band) ops.push(text(EDGE, y, s.band, snug(s.band, 13, half, true), true));
    if (s.event) { const e = snug(s.event, 13, half); ops.push(s.band ? toRight(W - EDGE, y, s.event, e) : text(EDGE, y, s.event, e)); }
    y += 8;
  }
  ops.push(rule(EDGE, y, w, 2.5));
  y += 10;
  const room = H - EDGE - y, { S, cols, cw } = biggest(x.rows, w, room, s, say), laid = column(x.rows, S, cw, s, say), { k } = cut(x.rows, laid, cols);
  let no1 = 0;
  for (const [c, part] of [laid.slice(0, k), laid.slice(k)].entries()) {
    if (!part.length) continue;
    // What is left over goes between the songs, up to half a line each: easier to find your place.
    const extra = Math.min(S * 0.5, (room - part.reduce((m, r) => m + r.h, 0)) / part.length);
    let at = y;
    for (const [i, r] of part.entries()) { if (isSong(x.rows[c * k + i])) no1 += 1; ops.push(...r.draw(EDGE + c * (cw + GUT), at + extra / 2, no1)); at += r.h + extra; }
  }
  if (cols > 1) ops.push({ k: 'poly', at: [[W / 2, y], [W / 2, H - EDGE]], line: HAIR, lw: 1 });
  return { w: W, h: H, title: [say('Setlist'), s.band, s.event, name].filter(Boolean).join(' · '), ops };
}
/** The page of one set; none while it has no songs. */
export const pageOf = (s: Show, n: number, say: Say, o: Paper): Page | null => (s.sets[n]?.rows.some(isSong) ? stagePage(s, s.sets[n], n, filled(s), say, o) : null);
/** A page for every set with songs in it. */
export const stagePages = (s: Show, say: Say, o: Paper): Page[] => filled(s).map(({ x, n }, _, all) => stagePage(s, x, n, all, say, o));

/* ── the band's sheet ── */

const HEADS = ['Song', 'Key', 'BPM', 'Length', 'Notes'];
/** Song, key, BPM, length and notes: where each column starts and how wide it is, in parts of the page. */
const COLS = [[0.045, 0.395], [0.455, 0.09], [0.555, 0.075], [0.64, 0.09], [0.745, 0.255]];
const cellsOf = (r: Song) => [r.title, r.key, r.bpm ? String(r.bpm) : '', r.len ? clock(r.len) : '', r.note];

export function bandPages(s: Show, say: Say, o: Paper): Page[] {
  const { w: W, h: H } = size(o), w = W - EDGE * 2, t = showTime(s), sets = filled(s);
  const lay = (S: number) => {
    const pages: Op[][] = [[]];
    let y = EDGE;
    const put = (...ops: Op[]) => pages.at(-1)!.push(...ops);
    const heads = () => { HEADS.forEach((h, i) => put(text(EDGE + COLS[i][0] * w, y + S, say(h), snug(say(h), S * 0.86, COLS[i][1] * w), false, GREY))); y += S * 1.5; put(rule(EDGE, y, w, 1)); };
    const turn = () => { pages.push([]); y = EDGE; };
    if (s.band) { put(text(EDGE, y + 17, s.band, snug(s.band, 22, w, true), true)); y += 24; }
    if (s.event) { put(text(EDGE, y + 11, s.event, snug(s.event, 12, w))); y += 18; }
    for (const [i, { x, n }] of sets.entries()) {
      if (y + S * 9 > H - EDGE) turn();
      const time = timeOf(x, s.gap), a = against(x, s.gap), said = [lasts(time, say), x.target ? say(`target ${x.target} min`) : '', a && a.left < 0 ? say(`${clock(a.left)} over`) : ''].filter(Boolean).join(' · ');
      y += S * 1.9;
      const name = longName(x, n, say), title = snug(name, S * 1.45, w * 0.55, true);
      put(text(EDGE, y, name, title, true), toRight(W - EDGE, y, said, snug(said, S, w * 0.43)));
      y += S * 0.6;
      heads();
      let no = 0;
      for (const r of x.rows) {
        if (!isSong(r)) {
          if (y + S * 4 > H - EDGE) { turn(); heads(); }
          put({ k: 'rect', x: EDGE, y, w, h: S * 1.6, fill: BLACK }, text(EDGE + COLS[0][0] * w, y + S * 1.15, say('Encore'), S, true, WHITE));
          y += S * 1.6; continue;
        }
        no += 1;
        const cells = cellsOf(r).map((c, j) => (c ? wrap(c, S, COLS[j][1] * w, !j) : [])), h = Math.max(...cells.map((c) => c.length)) * S * 1.2 + S * 0.55;
        if (y + h > H - EDGE) { turn(); heads(); }
        put(text(EDGE, y + S * 1.25, String(no), S * 0.86, false, GREY), ...cells.flatMap((c, j) => c.map((l, m) => text(EDGE + COLS[j][0] * w, y + S * 1.25 + m * S * 1.2, l, S, !j))));
        y += h;
        put(rule(EDGE, y, w, 0.5, HAIR));
      }
      if (i < sets.length - 1 && x.rest) { y += S * 1.5; put(text(EDGE, y, say(`Break, ${x.rest} min`), S, false, GREY)); y += S * 0.5; }
    }
    if (y + S * 4 > H - EDGE) turn();
    const whole = [lasts({ ...t, secs: t.total }, say), t.breaks ? say('breaks included') : ''].filter(Boolean).join(', ');
    y += S * 2.4;
    if (sets.length > 1) put(text(EDGE, y, say('The whole show'), S, true), toRight(W - EDGE, y, whole, S, true));
    y += S * 1.5;
    if (s.gap) put(text(EDGE, y, say(`${s.gap} seconds between songs are counted.`), S * 0.86, false, GREY));
    if (pages.length > 1) pages.forEach((p, i) => p.push(toRight(W - EDGE, H - EDGE + 12, `${i + 1} / ${pages.length}`, 9, false, GREY)));
    return pages;
  };
  // On one page when the letters stay readable at arm's length.
  let pages = lay(11);
  for (let S = 10.5; pages.length > 1 && S >= 9; S -= 0.5) { const p = lay(S); if (p.length === 1) pages = p; }
  return pages.map((ops) => ({ w: W, h: H, title: [say('Setlist'), s.band, s.event].filter(Boolean).join(' · '), ops }));
}

/* ── the empty one ── */

export function blankPage(say: Say, o: Paper): Page {
  const { w: W, h: H } = size(o), w = W - EDGE * 2, ops: Op[] = [];
  const line = (x: number, y: number, label: string, to: number) => { const s = say(label), lw = widthOf(s, 11, true) + 8; ops.push(text(x, y, s, 11, true), rule(x + lw, y + 2, to - x - lw, 0.8)); };
  line(EDGE, EDGE + 16, 'Band', EDGE + w * 0.58);
  line(EDGE + w * 0.62, EDGE + 16, 'Date', W - EDGE);
  line(EDGE, EDGE + 46, 'Venue', EDGE + w * 0.58);
  line(EDGE + w * 0.62, EDGE + 46, 'Set', W - EDGE);
  let y = EDGE + 76;
  HEADS.forEach((h, i) => { const s = say(h); ops.push(text(EDGE + COLS[i][0] * w, y, s, snug(s, 11, COLS[i][1] * w - 4, true), true)); });
  y += 7;
  ops.push(rule(EDGE, y, w, 2));
  const foot = H - EDGE - 28, n = Math.floor((foot - y) / 32), h = (foot - y) / n;
  for (let i = 1; i <= n; i++) ops.push(text(EDGE, y + i * h - 8, String(i), 11, false, GREY), rule(EDGE, y + i * h, w, 0.8, GREY));
  for (const [x] of COLS.slice(1)) ops.push({ k: 'poly', at: [[EDGE + x * w - 6, y], [EDGE + x * w - 6, foot]], line: HAIR, lw: 0.8 });
  line(EDGE + w * 0.62, H - EDGE - 2, 'Total', W - EDGE);
  return { w: W, h: H, title: say('Setlist template'), ops };
}

export const fileName = (s: Show, kind: 'stage' | 'band' | 'blank') =>
  kind === 'blank' ? 'setlist-template' : ['setlist', slugOf(s.band), kind === 'band' ? 'band-sheet' : ''].filter(Boolean).join('-');

/* ── to paste elsewhere ── */

/** The band and the event over a copy. With no band, one empty line more says that the line is the event (paste.ts, headOf). */
const topOf = (s: Show) => (s.band.trim() || !s.event.trim() ? [s.band, s.event].filter((x) => x.trim()) : [s.event, '']);
/** As words, for a chat. Pasted back in the box, it is the same list. */
export function textOf(s: Show, say: Say): string {
  const sets = filled(s), out = [topOf(s).join('\n')];
  for (const [i, { x, n }] of sets.entries()) {
    const time = timeOf(x, s.gap), rows = [`${longName(x, n, say)} (${lasts(time, say)})`];
    let no = 0;
    for (const r of x.rows) rows.push(isSong(r) ? `${(no += 1)}. ${asLine(r)}` : say('Encore'));
    if (i < sets.length - 1 && x.rest) rows.push('', say(`Break, ${x.rest} min`));
    out.push(rows.join('\n'));
  }
  return out.filter(Boolean).join('\n\n');
}
/** A spreadsheet may run whatever starts with = + - or @ as a formula: with an apostrophe it stays a name. */
const cell = (s: string) => (/^\s*[=+@-]/.test(s) ? `'${s}` : s).replace(/\s+/g, ' ');
/** As a table: `html` for a document, `text` with tabs for a spreadsheet and the rest. */
export function tableOf(s: Show, say: Say): { html: string; text: string } {
  const head = ['#', ...HEADS.map(say)], sets = filled(s), top = topOf(s).map(cell);
  const text = [...top, ''], html = [top.length ? `<p><b>${top.filter(Boolean).map(esc).join('<br>')}</b></p>` : ''];
  for (const [i, { x, n }] of sets.entries()) {
    const time = timeOf(x, s.gap), name = `${longName(x, n, say)} (${lasts(time, say)})`;
    let no = 0;
    const rows = x.rows.map((r) => (isSong(r) ? [String((no += 1)), ...cellsOf(r).map(cell)] : ['', say('Encore'), '', '', '', '']));
    const td = (tag: string, v: string) => `<${tag} style="border:1px solid #999;padding:4px 8px;text-align:left">${esc(v)}</${tag}>`;
    text.push(name, head.join('\t'), ...rows.map((r) => r.join('\t')));
    html.push(`<p><b>${esc(name)}</b></p><table style="border-collapse:collapse"><tr>${head.map((h) => td('th', h)).join('')}</tr>${rows.map((r) => `<tr>${r.map((v) => td('td', v)).join('')}</tr>`).join('')}</table>`);
    if (i < sets.length - 1 && x.rest) { const b = say(`Break, ${x.rest} min`); text.push(b); html.push(`<p>${esc(b)}</p>`); }
  }
  return { html: html.join(''), text: text.join('\n') };
}
