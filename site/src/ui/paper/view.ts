/**
 * What a template draws in the page: the form, the sheet beside it, the bar
 * with the files. Pure strings: the build writes the example in the page's
 * language (tools/i18n.ts) and the script (index.ts) writes the rest with the
 * same code. Everything typed goes through esc().
 */
import { ic } from '../../look/icons';
import type { Lang } from '../../i18n/langs';
import { esc, type Say } from '../maker/about';
import { contract } from './contract';
import { docHtml } from './doc';
import { list, maxOf, str, type Ctx, type Field, type Paper, type Row, type Rows, type Values } from './form';
import { invoice } from './invoice';
import { CURRENCIES, currencyIn } from './money';
import { rider } from './rider';

export const PAPERS: Record<Paper['id'], Paper> = { rider, contract, invoice };

/** One control, with the name the script finds it by ("fee", "items.0.price"). */
function control(f: Field, k: string, v: string, c: Ctx, extra: string) {
  const at = `data-k="${k}"${extra}`;
  if (f.kind === 'pick') return `<select ${at}>${CURRENCIES.map((x) => `<option${x === (v || currencyIn(c.lang)) ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
  if (f.kind === 'area') return `<textarea ${at} rows="${f.rows ?? 3}" maxlength="${maxOf(f)}">${esc(v)}</textarea>`;
  const figures = f.kind === 'money' || f.kind === 'qty' || f.kind === 'rate';
  return `<input type="${f.kind === 'date' ? 'date' : 'text'}" ${at}${figures ? ' inputmode="decimal"' : ''}${f.kind === 'date' ? '' : ` maxlength="${maxOf(f)}"`} autocomplete="off"${f.hint ? ` placeholder="${esc(c.say(f.hint))}"` : ''} value="${esc(v)}">`;
}
export const errId = (p: Paper, k: string) => `${p.id}-e-${k.replace(/\./g, '-')}`;
/** What is wrong with a figure, under its field and outside its label: the field's name stays its name. */
const errOf = (p: Paper, f: Field, k: string) => (f.kind === 'money' || f.kind === 'qty' || f.kind === 'rate' ? `<em class="pp-e" id="${errId(p, k)}"></em>` : '');
const fieldHtml = (p: Paper, f: Field, v: Values, c: Ctx) =>
  `<div${f.wide || f.kind === 'area' ? ' class="wide"' : ''}><label><span>${esc(c.say(f.l))}</span>${control(f, f.k, str(v, f.k) && (v[f.k] as string), c, ` data-f="${f.k}"`)}</label>${errOf(p, f, f.k)}</div>`;

/** The lines of a list. Each control is named out loud with its line: "Source, 3". */
export const rowsHtml = (p: Paper, r: Rows, v: Values, c: Ctx) => list(v, r.k).map((it: Row, i) =>
  `<li class="n${r.cols.length}"><span class="no" aria-hidden="true">${i + 1}</span><div>${r.cols.map((f) => {
    const k = `${r.k}.${i}.${f.k}`, name = `${c.say(f.l)}, ${i + 1}`;
    return `<div><label>${r.labels ? `<span aria-hidden="true">${esc(c.say(f.l))}</span>` : ''}${control(r.labels ? f : { ...f, hint: f.l }, k, it[f.k] ?? '', c, ` aria-label="${esc(name)}"`)}</label>${errOf(p, f, k)}</div>`;
  }).join('')}</div><button type="button" class="pm-x" data-del="${r.k}.${i}" data-k="x-${r.k}.${i}" aria-label="${esc(`${c.say('Remove')}: ${c.say(r.one)} ${i + 1}`)}">${ic('x')}</button></li>`).join('');

export const formHtml = (p: Paper, v: Values, c: Ctx) => p.groups.map((g) =>
  `<section class="pm-card"><h3>${esc(c.say(g.name))}</h3>${g.note ? `<p class="pp-no">${esc(c.say(g.note))}</p>` : ''}${g.fields ? `<div class="pp-fs">${g.fields.map((f) => fieldHtml(p, f, v, c)).join('')}</div>` : ''}${g.rows
    ? `<ol class="pp-rows${g.rows.labels ? ' lab' : ''}" data-rows="${g.rows.k}">${rowsHtml(p, g.rows, v, c)}</ol><button type="button" class="pm-b" data-add="${g.rows.k}" data-k="add-${g.rows.k}">${ic('plus')}${esc(c.say(g.rows.add))}</button>` : ''}</section>`).join('');

/** The same figure in words, for a screen reader once the typing stops. */
export const spoken = (p: Paper, v: Values, c: Ctx) => { const s = p.sums?.(v, c); return s ? [s.value && `${s.label}: ${s.value}`, s.warn].filter(Boolean).join('. ') : ''; };
/** Under the form: what is still empty, and the figure that matters. */
export const noteHtml = (p: Paper, v: Values, c: Ctx) => {
  const none = p.missing(v), s = p.sums?.(v, c);
  return `${s ? `<p data-sum><span>${esc(s.label)}</span> <b>${esc(s.value) || '–'}</b></p>` : ''}${s?.warn ? `<p class="warn">${esc(s.warn)}</p>` : ''}${none.length ? `<p><span>${esc(c.say('Still empty:'))}</span> ${esc(none.map(c.say).join(', '))}</p>` : ''}`;
};

export function paperHtml(id: Paper['id'], say: Say, lang: Lang) {
  const p = PAPERS[id], c: Ctx = { say, lang }, v = p.example(say, lang);
  const btn = (attr: string, icon: string, name: string, cls = 'pm-b') => `<button type="button" class="${cls}" ${attr}>${ic(icon)}<span>${esc(say(name))}</span></button>`;
  return `<noscript><p class="pm-note">${esc(say('The template needs JavaScript. Turn it on in your browser and load the page again.'))}</p></noscript>
<div class="pp-top"><p>${esc(say('This is an example. Write over it.'))}</p><div>${`<button type="button" class="pm-b" data-empty>${esc(say('Empty the form'))}</button><button type="button" class="pm-b" data-example>${esc(say('Back to the example'))}</button><button type="button" class="pm-b" data-forget hidden>${esc(say('Delete the old copy'))}</button>`}</div></div>
<div class="pp-g"><div class="pp-form" data-form>${formHtml(p, v, c)}</div>
<div class="pp-side"><div class="pp-paper" data-sheet data-kind="${id}" role="region" aria-label="${esc(say('The sheet'))}" tabindex="0">${docHtml(p.doc(v, c), 'page')}</div><div class="pp-note" data-note>${noteHtml(p, v, c)}</div><div class="pm-next" data-next hidden></div><p class="vh" data-live role="status"></p></div></div>
<div class="pm-dock"><div class="pm-bar">${btn('data-undo disabled', 'undo', 'Undo')}${btn('data-blank', 'doc', 'Blank PDF')}${btn('data-copy', 'copy', 'Copy')}${btn('data-pdf', 'down', 'Download PDF', 'btn')}</div><p class="pm-say" data-say role="status"></p></div>`;
}
