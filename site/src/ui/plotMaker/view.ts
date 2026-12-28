/**
 * What the stage plot maker draws in the page: the stage, the item you picked,
 * the input list and the monitor mixes. Pure strings, so the build writes the
 * first plot in the page (content/guides/stagePlotMaker.ts) and the script
 * (index.ts) writes every one after it with the same code. All the words a
 * visitor or a link can bring go through esc().
 */
import { dayLabel, DEMO } from '../../content/demoDates';
import { ic } from '../../look/icons';
import { about, esc, type Say } from '../maker/about';
import { iconSvg } from '../stagePlotRules';
import { calledOf, GEAR, KINDS, MAX, mixes, mixNumber, MUSICIANS, RISER, TEMPLATES, type MakerKind, type PlotSheet, type PlotThing } from './model';

const TURNS: MakerKind[] = KINDS.filter((k) => k !== 'player' && k !== 'iem');
const isMix = (i: PlotThing) => i.kind === 'wedge' || i.kind === 'iem';

/** One mark: a circle with its instrument for a musician, a shape for gear, a number for a monitor mix. */
function mark(s: PlotSheet, i: PlotThing, say: Say, on: boolean) {
  const turn = i.rot ? ` style="transform:rotate(${i.rot * 45}deg)"` : '', name = calledOf(i, say), n = isMix(i) ? mixNumber(s, i.id) : 0;
  const shape = i.kind === 'player' ? `<span class="pmk-c${i.lead ? ' lead' : ''}">${iconSvg(i.key)}</span>`
    : i.kind === 'iem' ? `<span class="pmk-i">IE ${n}</span>`
    : `<span class="pmk-s"${turn}></span>${i.kind === 'wedge' ? `<b>${n}</b>` : i.kind === 'di' ? '<b>DI</b>' : i.kind === 'power' ? '<b>AC</b>' : i.kind === 'amp' ? `<b>${esc(say('Amp'))}</b>` : ''}`;
  const caption = i.kind === 'riser' ? i.label || say('Riser') : i.label;
  const size = i.kind === 'riser' ? `;width:${((RISER / s.width) * 100).toFixed(2)}%` : '';
  return `<button type="button" class="pmk pmk-${i.kind}${on ? ' on' : ''}" style="left:${(i.x * 100).toFixed(2)}%;top:${(i.y * 100).toFixed(2)}%${size}" data-id="${i.id}" data-k="m-${i.id}" aria-pressed="${on}" aria-label="${esc(about(say, (it) => `${it}. Drag it, or use the arrow keys, to move it.`, n ? `${name} ${n}` : name))}">${shape}${caption ? `<small>${esc(caption)}</small>` : ''}</button>`;
}
/** Risers first: whoever stands on one is drawn over it. */
export const stageHtml = (s: PlotSheet, say: Say, selected: string | null = null) =>
  [...s.items.filter((i) => i.kind === 'riser'), ...s.items.filter((i) => i.kind !== 'riser')].map((i) => mark(s, i, say, i.id === selected)).join('') ||
  `<p class="pm-none">${esc(say('An empty stage. Add the first musician below.'))}</p>`;

const input = (attr: string, k: string, label: string, value: string, max: number, hint = '') =>
  `<input type="text" ${attr} data-k="${k}" aria-label="${esc(label)}" value="${esc(value)}" maxlength="${max}" autocomplete="off"${hint ? ` placeholder="${esc(hint)}"` : ''}>`;
const cross = (attr: string, k: string, label: string) => `<button type="button" class="pm-x" ${attr} data-k="${k}" aria-label="${esc(label)}">${ic('x')}</button>`;

/** The item you picked: its name, what it can do, and the way off the stage. */
export function pickedHtml(s: PlotSheet, say: Say, id: string | null) {
  const i = s.items.find((x) => x.id === id);
  if (!i) return `<p>${esc(say('Drag to move. Tap one to rename it, turn it or take it off.'))}</p>`;
  const name = calledOf(i, say), field = isMix(i)
    ? input(`data-who="${i.id}"`, 'who', say('Who hears it'), i.who ?? '', MAX.text, say('Who hears it'))
    : input(`data-name="${i.id}"`, 'name', say('Name'), i.label, MAX.text, name);
  return `<b>${isMix(i) ? `${esc(name)} ${mixNumber(s, i.id)}` : i.kind === 'player' ? iconSvg(i.key) : esc(name)}</b>${field}` +
    (i.kind === 'player' && i.key !== 'vocals' ? `<button type="button" class="pm-b" data-sings data-k="sings" aria-pressed="${!!i.sings}">${ic(i.sings ? 'check' : 'mic')}${esc(say('Sings'))}</button>` : '') +
    (TURNS.includes(i.kind) ? `<button type="button" class="pm-b" data-turn data-k="turn">${ic('turn')}${esc(say('Turn'))}</button>` : '') +
    `<button type="button" class="pm-b" data-off data-k="off">${ic('x')}${esc(say('Remove'))}</button>`;
}

export const inputsHtml = (s: PlotSheet, say: Say, fresh: ReadonlySet<string> = new Set()) =>
  s.inputs.map((c, n) => `<li${fresh.has(c.id) ? ' class="new"' : ''}><span>${n + 1}</span>${input(`data-src="${c.id}"`, `s-${c.id}`, say(`Source, channel ${n + 1}`), c.source, MAX.text, say('Source'))}${input(`data-mic="${c.id}"`, `c-${c.id}`, say(`Mic or DI, channel ${n + 1}`), c.mic, MAX.text, say('Mic / DI'))}${cross(`data-ch="${c.id}"`, `x-${c.id}`, say(`Remove channel ${n + 1}`))}</li>`).join('') ||
  `<li class="none">${esc(say('No channels yet. Add a musician and theirs come along.'))}</li>`;

export const mixesHtml = (s: PlotSheet, say: Say) =>
  mixes(s).map((i, n) => `<li><span>${n + 1}</span>${input(`data-who="${i.id}"`, `w-${i.id}`, say(`Mix ${n + 1}, who hears it`), i.who ?? '', MAX.text, say(i.kind === 'iem' ? 'IEM pack' : 'Wedge'))}${input(`data-wants="${i.id}"`, `n-${i.id}`, say(`Mix ${n + 1}, what they want in it`), i.wants ?? '', MAX.line, say('Kick, own voice'))}</li>`).join('') ||
  `<li class="none">${esc(say('Add a wedge or in-ears and the mix shows up here.'))}</li>`;

const chips = (list: { attr: string; name: string }[], say: Say) => list.map((c) => `<button type="button" class="pm-c" ${c.attr}>${esc(say(c.name))}</button>`).join('');
/** The whole tool, with a plot in it. Its fields for the stage's size are filled by the script, in the reader's unit. */
export const makerHtml = (s: PlotSheet, say: Say) => `<div class="pm" id="try-demo" data-pm>
<noscript><p class="pm-note">${esc(say('The maker needs JavaScript. Turn it on in your browser and load the page again.'))}</p></noscript>
<div class="pm-note" data-shared hidden></div>
<div class="pm-top"><div class="pm-cs" role="group" aria-label="${esc(say('Start from'))}"><span>${esc(say('Start from'))}</span>${chips(TEMPLATES.map((t) => ({ attr: `data-t="${t.id}"`, name: t.name })), say)}</div></div>
<div class="pm-g"><div class="pm-l">
<div class="pm-two"><label><span>${esc(say('Band'))}</span><input type="text" data-f="band" data-k="f-band" maxlength="${MAX.line}" autocomplete="off" placeholder="${esc(say('Your band’s name'))}"></label><label><span>${esc(say('Event or date'))}</span><input type="text" data-f="event" data-k="f-event" maxlength="${MAX.line}" autocomplete="off" placeholder="${esc(say(`${dayLabel(DEMO.gig)} · Glenwood Manor`))}"></label></div>
<div class="pm-stw"><div class="pm-st" data-stage style="--r:${(s.width / s.depth).toFixed(4)}" role="group" aria-label="${esc(say('The stage, seen from above. The audience is at the bottom.'))}">${stageHtml(s, say)}</div></div>
<div class="pm-au"><b>${esc(say('Audience'))}</b><div><label>${esc(say('Width'))}<input type="text" inputmode="decimal" autocomplete="off" data-dim="width" data-k="d-w"></label><label>${esc(say('Depth'))}<input type="text" inputmode="decimal" autocomplete="off" data-dim="depth" data-k="d-d"></label><button type="button" class="pm-c" data-unit data-k="d-u" aria-label="${esc(say('Show the stage in meters'))}">ft</button></div></div>
<div class="pm-next" data-next hidden></div>
<div class="pm-pick" data-pick>${pickedHtml(s, say, null)}</div>
<div class="pm-cs" role="group" aria-label="${esc(say('Add musicians'))}"><span>${esc(say('Add musicians'))}</span>${chips(MUSICIANS.map(([k, name]) => ({ attr: `data-add="${k}"`, name })), say)}</div>
<div class="pm-cs" role="group" aria-label="${esc(say('Add gear'))}"><span>${esc(say('Add gear'))}</span>${chips(GEAR.map(([k, name]) => ({ attr: `data-gear="${k}"`, name })), say)}</div>
<details class="pm-mine" data-mine><summary>${esc(say('Your plots here'))} <b data-count></b></summary><div data-list></div></details>
</div><div class="pm-r">
<section class="pm-card"><h3>${esc(say('Input list'))}</h3><ol class="pm-in" data-inputs>${inputsHtml(s, say)}</ol><button type="button" class="pm-b" data-newch>${ic('plus')}${esc(say('Add a channel'))}</button></section>
<section class="pm-card"><h3>${esc(say('Monitor mixes'))}</h3><ol class="pm-in pm-mx" data-mixes>${mixesHtml(s, say)}</ol></section>
<section class="pm-card"><h3>${esc(say('For the sound engineer'))}</h3><label><span>${esc(say('Contact'))}</span><input type="text" data-f="contact" data-k="f-contact" maxlength="${MAX.line}" autocomplete="off" placeholder="${esc(say('Name and phone'))}"></label><label><span>${esc(say('Notes'))}</span><textarea data-f="notes" data-k="f-notes" rows="3" maxlength="${MAX.notes}" placeholder="${esc(say('We bring our own mics. Sax changes to flute on two songs.'))}"></textarea></label></section>
</div></div>
<p class="vh" data-where role="status"></p>
<div class="pm-dock"><div class="pm-bar"><button type="button" class="pm-b" data-undo disabled>${ic('undo')}<span>${esc(say('Undo'))}</span></button><button type="button" class="pm-b" data-png>${ic('down')}<span>PNG</span></button><button type="button" class="pm-b" data-link>${ic('link')}<span>${esc(say('Copy link'))}</span></button><button type="button" class="btn" data-pdf>${ic('down')}<span>${esc(say('Download PDF'))}</span></button></div><p class="pm-say" data-say role="status"></p></div>
</div>`;
