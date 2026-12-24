/**
 * What the setlist maker draws in the page: the sets with their songs, the
 * times, the paper with the stage sheet on it. Pure strings, so the build
 * writes the first list in the page (content/guides/setlistMaker.ts) and the
 * script (index.ts) writes every one after it with the same code. All the words
 * a visitor or a link can bring go through esc().
 */
// Demo year: 2027 (the hint's Saturday, Jan 16)
import { ic } from '../../look/icons';
import { against, clock, EVENT, isSong, MAX, showTime, TEMPLATES, timeOf, type Row, type Show, type SongSet } from './model';
import { about, esc, type Say } from '../maker/about';
import { missingOf, nameOf } from './sheet';

/** `open`: the row with its details out. `paste`: the sets with their paste box out. `text`: what is in each set's box, out or not. */
export type Out = { open: string | null; paste: string[]; text: Record<string, string> };
export const SHUT: Out = { open: null, paste: [], text: {} };

const input = (attr: string, k: string, label: string, value: string, max: number, more = '') =>
  `<input type="text" ${attr} data-k="${k}" aria-label="${esc(label)}" value="${esc(value)}" maxlength="${max}" autocomplete="off"${more}>`;
/** A title takes as many lines as it needs: the box is as tall as its twin in CSS, which holds the same words (data-v). */
const title = (id: string, label: string, value: string) =>
  `<div class="sl-w" data-v="${esc(value)}"><textarea rows="1" data-title="${id}" data-k="t-${id}" aria-label="${esc(label)}" maxlength="${MAX.title}" autocomplete="off" enterkeyhint="done">${esc(value)}</textarea></div>`;
const button = (attr: string, k: string, icon: string, label: string, off = false) =>
  `<button type="button" class="pm-b" ${attr} data-k="${k}"${off ? ' disabled' : ''}>${icon ? ic(icon) : ''}${esc(label)}</button>`;

/** A song, or the line where the encore starts: the handle, the title, the length; the rest inline when there is room, or under it. */
function row(s: Show, x: SongSet, r: Row, i: number, no: number, say: Say, out: Out) {
  const name = isSong(r) ? r.title : say('Encore'), open = out.open === r.id, n = s.sets.indexOf(x);
  const first = n === 0 && i === 0, end = n === s.sets.length - 1 && i === x.rows.length - 1, others = s.sets.filter((y) => y !== x);
  const len = isSong(r) && r.len ? clock(r.len) : '';
  const few = isSong(r) ? [r.key, r.bpm ? `${r.bpm} BPM` : '', r.note].filter(Boolean).join(' · ') : '';
  return `<li class="sl-row${isSong(r) ? '' : ' enc'}${open ? ' open' : ''}" data-row="${r.id}">` +
    `<button type="button" class="sl-h" data-h="${r.id}" data-k="h-${r.id}" aria-describedby="sl-how" aria-label="${esc(about(say, (it) => `${it}, place ${i + 1} of ${x.rows.length}`, name))}"><b>${no || ''}</b>${ic('grip')}</button>` +
    (isSong(r)
      ? `<div class="sl-t">${title(r.id, say(`Title, song ${no}`), r.title)}${few ? `<small aria-hidden="true">${esc(few)}</small>` : ''}</div>` +
        input(`data-len="${r.id}"`, `l-${r.id}`, say(`Length, song ${no}`), len, 8, ' inputmode="numeric" placeholder="m:ss"')
      : `<b class="sl-e">${esc(name)}</b>`) +
    `<button type="button" class="pm-x" data-more="${r.id}" data-k="o-${r.id}" aria-expanded="${open}" aria-label="${esc(about(say, (it) => `More: ${it}`, name))}">${ic('more')}</button>` +
    (isSong(r) ? `<div class="sl-f">${[
      ['key', 'Key', r.key, MAX.key], ['bpm', 'BPM', r.bpm ? String(r.bpm) : '', 3], ['note', 'Note', r.note, MAX.note],
    ].map(([k, label, v, max]) => `<label><span>${esc(say(String(label)))}</span>${input(`data-${k}="${r.id}"`, `${k}-${r.id}`, say(`${label}, song ${no}`), String(v), Number(max), ` placeholder="${esc(say(String(label)))}"${k === 'bpm' ? ' inputmode="numeric"' : ''}`)}</label>`).join('')}</div>` : '') +
    (open ? `<div class="sl-a">${button(`data-up="${r.id}"`, `u-${r.id}`, 'top', say('Up'), first)}${button(`data-dn="${r.id}"`, `d-${r.id}`, 'down', say('Down'), end)}` +
      (others.length ? `<select data-to="${r.id}" data-k="to-${r.id}" aria-label="${esc(about(say, (it) => `Move to another set: ${it}`, name))}"><option value="">${esc(say('Move to'))}</option>${others.map((y) => `<option value="${y.id}">${esc(nameOf(y, s.sets.indexOf(y), say))}</option>`).join('')}</select>` : '') +
      `${button(`data-off="${r.id}"`, `x-${r.id}`, 'x', say('Remove'))}</div>` : '') + '</li>';
}

/** Under a set's name: how long it is, against how long it should be. */
export function timeHtml(x: SongSet, gap: number, say: Say) {
  const t = timeOf(x, gap), a = against(x, gap), full = x.target ? Math.min(100, (t.secs / (x.target * 60)) * 100) : 0;
  if (!t.songs) return `<p>${esc(say('No songs yet.'))}</p>`;
  const over = !!a && a.left < 0;
  return `<p>${t.songs > t.missing ? `<b>${clock(t.secs)}</b> ` : ''}<span>${esc(say(t.songs === 1 ? '1 song' : `${t.songs} songs`))}</span>` +
    (a ? ` <strong class="${over ? 'over' : 'ok'}">${esc(say(`${clock(a.left)} ${over ? 'over' : 'to spare'}`))}</strong>` : '') +
    (t.missing ? ` <strong class="miss">${esc(missingOf(t.missing, say))}</strong>` : '') + `</p>${x.target ? `<i class="sl-bar${over ? ' over' : ''}"><i style="width:${full.toFixed(1)}%"></i></i>` : ''}`;
}
export function totalHtml(s: Show, say: Say) {
  const t = showTime(s);
  if (!t.songs) return '';
  return `<b>${clock(t.total)}</b> <span>${esc(say(t.breaks ? 'from the first song to the last, breaks included' : 'from the first song to the last'))}</span>${t.missing ? ` <strong class="miss">${esc(missingOf(t.missing, say))}</strong>` : ''}`;
}

const number = (attr: string, k: string, label: string, unit: string, v: number | null, say: Say) =>
  `<label class="sl-n"><span>${esc(say(label))}</span><input type="text" inputmode="numeric" autocomplete="off" ${attr} data-k="${k}" value="${v ?? ''}" maxlength="3" aria-label="${esc(say(`${label}, ${unit}`))}"><i>${esc(say(unit))}</i></label>`;

export function setsHtml(s: Show, say: Say, out: Out = SHUT) {
  return s.sets.map((x, n) => {
    let no = 0;
    const name = nameOf(x, n, say), paste = out.paste.includes(x.id);
    return `<section class="pm-card sl-set" data-set="${x.id}" aria-label="${esc(name)}"><header>${input(`data-name="${x.id}"`, `n-${x.id}`, say(`Name of set ${n + 1}`), x.name, MAX.name, ` placeholder="${esc(say(`Set ${n + 1}`))}"`)}${number(`data-target="${x.id}"`, `g-${x.id}`, 'Should last', 'min', x.target, say)}</header>` +
      `<div class="sl-time" data-time="${x.id}">${timeHtml(x, s.gap, say)}</div>` +
      `<div class="sl-cols" aria-hidden="true">${x.rows.some(isSong) ? `<span>${esc(say('Song'))}</span><span>${esc(say('Length'))}</span><div>${['Key', 'BPM', 'Note'].map((c) => `<span>${esc(say(c))}</span>`).join('')}</div>` : ''}</div><ol class="sl-rows" data-rows="${x.id}">${x.rows.map((r, i) => row(s, x, r, i, isSong(r) ? (no += 1) : 0, say, out)).join('')}</ol>` +
      `<form class="sl-add" data-add="${x.id}">${input('data-new-song', `a-${x.id}`, about(say, (it) => `Add a song to ${it}`, name), '', 400, ` placeholder="${esc(say('Add a song, then Enter'))}" enterkeyhint="done"`)}<button class="pm-b" data-k="ab-${x.id}">${ic('plus')}${esc(say('Add'))}</button></form>` +
      `<div class="sl-tools">${`<button type="button" class="pm-b" data-paste="${x.id}" data-k="p-${x.id}" aria-expanded="${paste}">${esc(say('Paste a list'))}</button>`}${button(`data-enc="${x.id}"`, `e-${x.id}`, '', say('Add an encore'), !x.rows.some(isSong) || x.rows.some((r) => !isSong(r)))}${s.sets.length > 1 ? button(`data-rmset="${x.id}"`, `rs-${x.id}`, '', say('Remove set')) : ''}</div>` +
      (paste ? `<div class="sl-paste"><label><span>${esc(say('One song on each line'))}</span><textarea data-box="${x.id}" data-k="box-${x.id}" rows="6" placeholder="Porch Light Season (G) 3:42">${esc(out.text[x.id] ?? '')}</textarea></label><p>${esc(say('A length like 3:42, a key like (G) and a tempo like 118 BPM go in their place. “Set 2” starts a new set, “Encore” marks the encore.'))}</p><div>${button(`data-pasted="${x.id}"`, `pasted-${x.id}`, 'plus', say('Add these songs'))}${button(`data-shut="${x.id}"`, `shut-${x.id}`, '', say('Close'))}</div></div>` : '') +
      '</section>' + (n < s.sets.length - 1 ? `<div class="sl-rest">${number(`data-rest="${x.id}"`, `r-${x.id}`, 'Break', 'min', x.rest, say)}</div>` : '');
  }).join('');
}
export const tabsHtml = (s: Show, at: number, say: Say) => (s.sets.length < 2 ? '' : s.sets.map((x, n) => `<button type="button" class="pm-c" data-page="${n}" data-k="pg-${n}" aria-pressed="${n === at}">${esc(nameOf(x, n, say))}</button>`).join(''));

const chips = (say: Say) => TEMPLATES.map((c) => `<button type="button" class="pm-c" data-t="${c.id}">${esc(say(c.name))}</button>`).join('');
const other = (attr: string, icon: string, name: string, what: string, say: Say) => `<li><button type="button" class="pm-b" ${attr}>${ic(icon)}${esc(say(name))}</button><p>${esc(say(what))}</p></li>`;
/** The whole tool, with a list in it, in the language of `say`. The songs are somebody's words: the page's translator never reads them (the build writes the tool again in each language, tools/i18n.ts). */
export const makerHtml = (s: Show, say: Say) => `<div class="pm sl" id="try-demo" data-sl data-i18n-skip>
<noscript><p class="pm-note">${esc(say('The maker needs JavaScript. Turn it on in your browser and load the page again.'))}</p></noscript>
<div class="pm-note" data-shared hidden></div>
<div class="pm-top"><div class="pm-cs" role="group" aria-label="${esc(say('Start from'))}"><span>${esc(say('Start from'))}</span>${chips(say)}</div></div>
<div class="sl-g"><div class="pm-l">
<div class="pm-two"><label><span>${esc(say('Band'))}</span><input type="text" data-f="band" data-k="f-band" maxlength="${MAX.line}" autocomplete="off" placeholder="${esc(say('Your band’s name'))}"></label><label><span>${esc(say('Event or date'))}</span><input type="text" data-f="event" data-k="f-event" maxlength="${MAX.line}" autocomplete="off" placeholder="${esc(say(EVENT))}"></label></div>
<p class="vh" id="sl-how">${esc(say('Drag it, or press the up and down arrows, to move it. Delete takes it off.'))}</p>
<div class="sl-sets" data-sets role="group" aria-label="${esc(say('Your sets'))}">${setsHtml(s, say)}</div>
<div class="sl-end"><button type="button" class="pm-b" data-addset>${ic('plus')}${esc(say('Add a set'))}</button>${number('data-gap', 'gap', 'Between songs', 'seconds', s.gap, say)}<p data-total>${totalHtml(s, say)}</p></div>
<details class="pm-mine" data-mine><summary>${esc(say('Your setlists here'))} <b data-count></b></summary><div data-list></div></details>
</div><div class="sl-r">
<section class="sl-sheet" aria-label="${esc(say('Stage sheet'))}"><div class="sl-head"><h3>${esc(say('Stage sheet'))}</h3><div role="group" aria-label="${esc(say('On the stage sheet'))}"><button type="button" class="pm-c" data-flag="keys" aria-pressed="${s.keys}">${esc(say('Key'))}</button><button type="button" class="pm-c" data-flag="notes" aria-pressed="${s.notes}">${esc(say('Notes'))}</button></div></div>
<div class="sl-tabs" data-tabs role="group" aria-label="${esc(say('Pages'))}"></div><div class="sl-paper" data-onpaper></div></section>
<div class="pm-next" data-next hidden></div>
</div></div>
<section class="pm-card sl-more"><h3>${esc(say('Other copies'))}</h3><ul>${other('data-band', 'down', 'Band sheet, PDF', 'Key, BPM, length and notes, for the band and the sound engineer.', say)}${other('data-blank', 'down', 'Empty template, PDF', 'A setlist template to fill in by hand.', say)}${other('data-text', 'copy', 'Copy as text', 'For the band’s chat.', say)}${other('data-table', 'copy', 'Copy as a table', 'For a document or a spreadsheet.', say)}</ul></section>
<p class="vh" data-where role="status"></p>
<div class="pm-dock"><p class="pm-say" data-say role="status"></p><div class="pm-bar"><button type="button" class="pm-b" data-undo disabled>${ic('undo')}<span>${esc(say('Undo'))}</span></button><button type="button" class="pm-b" data-link>${ic('link')}<span>${esc(say('Copy link'))}</span></button><button type="button" class="btn" data-pdf>${ic('down')}<span>${esc(say('Download PDF'))}</span></button></div></div>
</div>`;
