/**
 * The pages written for a search (/band-management-app/, /compare/, /guides/):
 * the pieces they share. Every word is in the static HTML; the motion and the
 * calculators come after (pages/guide.ts). Look: src/look/guide.css.
 */
import TOPS from '../tops.json';
import { signupUrl, viaWeb } from '../site';

export const esc = (s: string) => s.replace(/&(?!\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const [W, H] = [780, 1688];
/** A window on a phone capture of the real app: top and bottom as fractions of the screen. */
export const screen = (shot: string, [t, b]: [number, number], alt: string) =>
  `<div class="crop" style="aspect-ratio:${W}/${((b - t) * H).toFixed(0)};background:${(TOPS as Record<string, string>)[`${shot}@phone`] ?? '#313131'}"><div style="width:100%;left:0;top:${(-t / (b - t) * 100).toFixed(2)}%"><img src="/shots/${shot}@phone.webp" alt="${esc(alt)}" loading="lazy" decoding="async" width="${W}" height="${H}"></div></div>`;

/** The first screen: the page's phrase as the headline, the answer under it, one thing to do. */
export const hero = (p: { lines: string[]; lead: string; to: [href: string, label: string]; icon?: string; attrs?: string; under?: string }) => `
<section class="hero fh" id="top"><canvas id="gl" aria-hidden="true"></canvas><div class="ht">
  <h1>${p.lines.map((l, i) => `<span class="l${i ? ' w' : ''}"><b>${esc(l)}</b></span>`).join(' ')}</h1></div>
  <div class="say"><p>${esc(p.lead)}</p><div class="cta"><a class="btn big" href="${p.to[0]}"${p.attrs ?? ''}><span>${esc(p.to[1])}</span><i data-i="${p.icon ?? 'down'}"></i></a><a class="btn big g" href="${signupUrl('site-hero')}" data-web-cta><span>Start free</span></a></div>${viaWeb('site-hero')}${p.under ?? ''}</div>
</section>`;

/** A sheet of the page. tone: b (bone), c (card), k (ink), l (lime). */
export const sheet = (tone: 'b' | 'c' | 'k' | 'l', id: string, h2: string, lead: string, body: string) =>
  `<section class="gs gs-${tone}" id="${id}"><div class="in"><header class="gh"><h2 data-split>${esc(h2)}</h2>${lead ? `<p class="gl">${lead}</p>` : ''}</header>${body}</div></section>`;

/** Questions people type, with their answers in the page (no FAQPage markup: that stays on /faq/). */
export const questions = (list: [q: string, a: string][]) =>
  `<section class="qa gqa" id="questions"><div class="in"><h2 data-split>People ask</h2><div class="ask faq__list">${list.map(([q, a]) => `<details><summary>${esc(q)}<i></i></summary>${a.startsWith('<') ? a : `<p>${a}</p>`}</details>`).join('')}<a class="allq" href="/faq/">All questions<i data-i="right"></i></a></div></div></section>`;

/** The way out: the next page worth reading. */
export const nextPage = (href: string, name: string, line: string) =>
  `<a class="nextf" href="${href}"><div class="in"><span>Next</span><b>${esc(name)}</b><p>${esc(line)}</p><i data-i="right"></i></div></a>`;

/** A comparison table: on a phone each row becomes a card, with the column's name over each value. */
export const table = (caption: string, head: string[], rows: { cells: string[]; ours?: boolean }[], cls = '') =>
  `<table class="gt ${cls}"><caption class="vh">${esc(caption)}</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) =>
    `<tr${r.ours ? ' class="ours"' : ''}>${r.cells.map((c, i) => i ? `<td><small aria-hidden="true">${esc(head[i])}</small><span>${c}</span></td>` : `<th scope="row">${c}</th>`).join('')}</tr>`).join('')}</tbody></table>`;

/** A number the reader sets: a label, minus, the field, plus. The script reads name, min, max and step. A text field: a number field refuses "2.400" and "0,5", which is how Italian and Spanish readers write. */
export const field = (name: string, label: string, unit: string, value: number, min: number, max: number, step: number) =>
  `<div class="gf"><label for="f-${name}">${esc(label)}</label><div class="gf-c"><button type="button" data-step="-1" aria-label="Less"><i data-i="minus"></i></button><input id="f-${name}" name="${name}" type="text" inputmode="decimal" autocomplete="off" value="${value}" data-min="${min}" data-max="${max}" data-by="${step}"><button type="button" data-step="1" aria-label="More"><i data-i="plus"></i></button><span>${esc(unit)}</span></div></div>`;
