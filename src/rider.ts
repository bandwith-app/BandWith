// /rider.html — the venue's read-only technical rider (migration 093).
// The link carries a 64-character token; bw_rider_view returns only the
// rider, the gig's times and venue, and the stage (plot, input list, who
// brings what) — never the client or the fee. Opening it marks the rider
// as seen for the band; `&preview=1` (the band checking its own link)
// does not.

import { readable } from '@/lib/fileName';
import { asStageData, channelLabel, channelNumbers, mixBadge, mixBadgeSide, type PlotItem, type StageData, type StagePlot } from './lib/stagePlot';
import { placePlotText, type PlotMarkBox, type PlotTextPlaces, type Rect } from './lib/plotText';
import { stageSizeIn, unitsFromLocale, type StageUnits } from './lib/stageUnits';
import { detailOf, inputListCsv } from './lib/inputDetails';
import { contactLine, monitorsLine, powerLine, powerText, riserText, scheduleCells, versionLabel, type ShowTimes } from './lib/showSchedule';
import { dayIn } from './lib/dayName';
import { RIDER_STRINGS, fill, pickRiderLang, type RiderStrings } from './rider/strings';
import './styles/geist-mono.css';
import { iconNode } from './app/components/icons/glyphs';
import { INSTRUMENT_GLYPHS, instrumentIconKey } from './app/components/icons/instrumentGlyphs';
import { roomOf } from './lib/stageLayout';
import { pageLargeText } from './lib/pageLargeText';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

interface View {
  title: string;
  version: number | null;
  notes: string | null;
  band_name: string;
  event_title: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  load_in_time: string | null;
  soundcheck_time: string | null;
  venue_name: string | null;
  venue_city: string | null;
  /** The band's stage units (migration 209); absent on a database before it. */
  stage_units?: string | null;
  stage: Record<string, unknown> | null;
  /** 344: the band cancelled the gig; absent on a database before it. */
  called_off?: boolean;
}

/** The venue's answer to the rider (migration 210, plan R8). */
interface Answer {
  answer: 'ok' | 'changes';
  name: string;
  role: string;
  note: string | null;
  version: number;
  at: string;
}
/** bw_rider_answer_view / bw_rider_answer: the answer on this version and whether answering is open. */
interface AnswerState {
  version: number;
  /** Until the day after the gig. */
  open: boolean;
  answer: Answer | null;
  /** An older version the venue answered: the rider changed since. */
  answered_version: number | null;
  /** The key of what the page shows, sent back with the answer (not from a database before 300). */
  seen?: string;
  stale?: boolean;
  closed?: boolean;
}
const isAnswerState = (x: unknown): x is AnswerState => !!x && typeof x === 'object' && typeof (x as AnswerState).open === 'boolean';
let answerState: AnswerState | null = null;
/** Why the venue is asked to look again: the rider changed while it was answering. */
let staleNotice = '';
/** What the venue had typed when the page was redrawn under it. */
let kept: { choice: Answer['answer']; name: string; role: string; note: string } | null = null;

const params = new URL(window.location.href).searchParams;
const token = (params.get('t') ?? '').toLowerCase();
const preview = params.get('preview') === '1';
const lang = pickRiderLang([params.get('l') ?? '', ...(navigator.languages ?? []), navigator.language ?? '']);
const S: RiderStrings = RIDER_STRINGS[lang];
// The band's units (decision D1): what the band wrote is what the venue reads,
// whoever opens the page. The reader's locale only decides until the rider is
// loaded, or when the database does not say (before migration 209).
let units: StageUnits = unitsFromLocale([...(navigator.languages ?? []), navigator.language ?? '']);
document.documentElement.lang = lang;

const app = document.getElementById('app') as HTMLElement;

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | ((e: Event) => void)> = {}, ...children: Child[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

// The words the shared tech pack helpers (src/lib/showSchedule.ts) ask for, from this page's dictionary.
const TR: Record<string, string> = {
  'Load-in': S.loadIn,
  Soundcheck: S.soundcheck,
  Doors: S.doors,
  Show: S.show,
  Curfew: S.curfew,
  'v{version} · replaces v{previous}': S.replaces,
  '1 wedge': S.wedge1,
  '{count} wedges': S.wedges,
  '1 IEM pack': S.iem1,
  '{count} IEM packs': S.iems,
  '1 drop': S.drop1,
  '{count} drops': S.drops,
  '1 outlet': S.outlet1,
  '{count} outlets': S.outlets,
  RISER: S.riser,
};
const tr = (source: string, vars?: Record<string, string | number>) =>
  fill(TR[source] ?? source, Object.fromEntries(Object.entries(vars ?? {}).map(([k, x]) => [k, String(x)])));
const timesOf = (v: View): ShowTimes => ({ loadIn: v.load_in_time, soundcheck: v.soundcheck_time, show: v.start_time, end: v.end_time });
const SVG = 'http://www.w3.org/2000/svg';
/** A small inline drawing (power bolt, mic stand), no external files. */
function icon(d: string, size: number, fill = 'currentColor') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  if (fill === 'none') {
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.3');
  } else path.setAttribute('fill', fill);
  svg.append(path);
  return svg;
}
/** An instrument's icon, as in the app. */
function instrumentIcon(instrument: string | undefined) {
  const g: { d?: string; bold?: string; boldScale?: number; solid?: [number, number, number][] } = INSTRUMENT_GLYPHS[instrumentIconKey(instrument)];
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'inst');
  const line = (d: string, weight: number) => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke-width', String(weight));
    svg.append(path);
  };
  if (g.d) line(g.d, 2);
  if (g.bold) line(g.bold, 2 * (g.boldScale ?? 2));
  // A disc is a dot as wide as itself.
  for (const [x, y, r] of g.solid ?? []) line(`M${x} ${y}h0`, r * 2 + 2);
  return svg;
}
const BOLT = 'M7 0.5 2 7h3.4L4.6 11.5 10 4.8H6.5L7 0.5z';
const STAND = 'M6 1.2a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2zM6 4.4V8M6 8 2.6 11.2M6 8l3.4 3.2';
/** "+1 (914) 555-0142" → "tel:+19145550142" */
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const longDate = (v?: string | null) => {
  if (!v) return '';
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
};

// Local development only: /rider.html?t=demo&state=ok|changes|changed|closed|called_off shows the page without a database.
const demo = import.meta.env.DEV && token === 'demo';

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  if (import.meta.env.DEV && demo) return (await import('./rider/demo')).demoRiderRpc(fn, body, params.get('state') ?? '') as T;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    // Publishable keys go on `apikey` only: they are not JWTs.
    headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY as string },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // The status, with the database's error code when there is one (54000: too many answers).
    const err = new Error(String(res.status)) as Error & { code?: string };
    err.code = await res.json().then((j) => String(j?.code ?? ''), () => '');
    throw err;
  }
  return (await res.json()) as T;
}

function simpleCard(kicker: string, title: string, body: string) {
  return h('section', { class: 'card ink' }, h('div', { class: 'kicker' }, kicker), title ? h('h1', {}, title) : null, body ? h('p', {}, body) : null);
}

function headerCard(v: View, st: StageData) {
  const tiles: [string, string][] = [
    [S.version, versionLabel(v.version ?? 1, tr)],
    [S.date, v.event_date ? longDate(v.event_date) : '—'],
    [S.venue, [v.venue_name, v.venue_city].filter(Boolean).join(' · ') || '—'],
  ];
  // Load-in, soundcheck, doors, show, curfew in the reader's clock (plan R5).
  const times = scheduleCells(timesOf(v), st.showInfo, lang, tr);
  const info = st.showInfo;
  const who = info?.contactName || info?.contactPhone;
  const contact = who
    ? h(
        'div',
        { class: 'contact' },
        h(
          'div',
          {},
          h('div', { class: 'kicker mute' }, S.dayOfShow),
          info?.contactName ? h('b', {}, info.contactName) : null,
          h('div', { class: 'mute' }, [info?.contactRole, info?.contactPhone].filter(Boolean).join(' · ')),
        ),
        info?.contactPhone
          ? h('a', { class: 'call', href: telHref(info.contactPhone), 'aria-label': fill(S.call, { name: who }) }, iconNode('phone'), fill(S.call, { name: '' }).trim() || null)
          : null,
      )
    : null;
  return h(
    'section',
    { class: 'card ink' },
    h('div', { class: 'kicker' }, `${S.kicker} · ${fill(S.from, { band: v.band_name })}`),
    h('h1', {}, v.event_title || v.title),
    h('div', { class: 'tiles' }, ...tiles.map(([k, x]) => h('div', { class: 'tile' }, h('div', { class: 'kicker mute' }, k), h('b', {}, x)))),
    contact,
    times.length ? h('dl', { style: 'margin-top:20px' }, ...times.flatMap(([k, x]) => [h('dt', {}, k), h('dd', {}, x)])) : null,
  );
}

/** Puts the words of each plot on the page where there is room (again: another width, another font, paper). */
let plots: ((paperWidth?: number) => void)[] = [];
// Paper is wider than the phone it is printed from: the letter's width, less its margins and the card's own room.
window.addEventListener('beforeprint', () => plots.forEach((place) => place(670)));
window.addEventListener('afterprint', () => plots.forEach((place) => place()));

const RULER = '0000000000';
/** As in the app's plot: a channel or a mix takes a free corner of its mark; the names of a kind that don't all fit are read under it. */
function placeWords(box: HTMLElement, under: HTMLElement, marks: Map<HTMLElement, { it: PlotItem; badge?: HTMLElement | null; caption?: HTMLElement | null; name: string }>, ratio: number, plot: StagePlot) {
  const capRuler = h('span', { class: 'cap ruler', 'aria-hidden': 'true' }, RULER);
  const badgeRuler = h('span', { class: 'chs ruler', 'aria-hidden': 'true' }, RULER);
  box.append(capRuler, badgeRuler);
  const place = (paperWidth?: number) => {
    const stage = paperWidth ? { width: paperWidth, height: paperWidth / ratio } : { width: box.clientWidth, height: box.clientHeight };
    if (!stage.width || !capRuler.offsetWidth) return;
    const at = new Map<HTMLElement, Rect>();
    const drawn: PlotMarkBox[] = [];
    /** The room of a musician, as it is drawn under them. */
    const floor = (it: PlotItem): Rect | undefined => {
      if (it.kind !== 'player' || !plot.widthM || !plot.depthM) return undefined;
      const [w, d] = roomOf(it);
      const [width, height] = [(w / plot.widthM) * stage.width, (d / plot.depthM) * stage.height];
      return { left: it.x * stage.width - width / 2, top: it.y * stage.height - height / 2, width, height };
    };
    for (const [el, m] of marks) {
      let rect: Rect;
      if (m.it.kind === 'riser') {
        const share = (v: string) => parseFloat(v) / 100;
        rect = { left: share(el.style.left) * stage.width, top: share(el.style.top) * stage.height, width: share(el.style.width) * stage.width, height: share(el.style.height) * stage.height };
      } else {
        // On paper the circles are the wide page's.
        const [width, height] = paperWidth && m.it.kind === 'player' ? [40, 40] : [el.offsetWidth, el.offsetHeight];
        rect = { left: m.it.x * stage.width - width / 2, top: m.it.y * stage.height - height / 2, width, height };
      }
      at.set(el, rect);
      drawn.push({
        id: m.it.id,
        kind: m.it.kind,
        box: rect,
        area: floor(m.it),
        badge: m.badge?.textContent || undefined,
        side: m.it.kind === 'wedge' || m.it.kind === 'iem' ? mixBadgeSide(m.it) : undefined,
        caption: m.caption?.textContent || undefined,
      });
    }
    const words: PlotTextPlaces = placePlotText(
      drawn,
      stage,
      { width: capRuler.offsetWidth / RULER.length, height: capRuler.offsetHeight },
      // Its own padding and border are counted apart.
      { width: (badgeRuler.offsetWidth - 10) / RULER.length, height: badgeRuler.offsetHeight - 2 },
    );
    const left = new Map<string, PlotItem>();
    for (const [el, m] of marks) {
      const from = at.get(el)!;
      const edge = parseFloat(getComputedStyle(el).borderLeftWidth) || 0;
      const put = (word: HTMLElement | null | undefined, r: Rect | null | undefined) => {
        if (!word) return;
        word.hidden = r === null;
        if (r) word.style.cssText = `left:${r.left - from.left - edge}px;top:${r.top - from.top - edge}px;right:auto;bottom:auto;margin:0;transform:none`;
      };
      const away = words.badges[m.it.id] === null;
      put(m.badge, words.badges[m.it.id]);
      put(m.caption, words.captions[m.it.id]);
      const unread = words.captions[m.it.id] === null;
      if (unread || away) left.set([m.name || (m.it.kind === 'player' ? m.caption?.textContent : ''), unread && m.it.kind !== 'player' && m.caption?.textContent, away && m.badge?.textContent].filter(Boolean).join(' '), m.it);
    }
    box.classList.add('placed');
    under.hidden = !left.size;
    under.replaceChildren(...[...left].map(([x, it]) => h('span', {}, it.kind === 'player' ? instrumentIcon(it.instrument) : null, x)));
  };
  plots.push(place);
  if (typeof ResizeObserver === 'undefined') {
    requestAnimationFrame(() => place());
    return;
  }
  const watch = new ResizeObserver(() => place());
  watch.observe(box);
  watch.observe(capRuler);
}

function plotEl(plot: StagePlot, st: StageData) {
  const ratio = plot.widthM && plot.depthM ? Math.min(2.1, Math.max(1.3, plot.widthM / plot.depthM)) : 1.6;
  const box = h('div', { class: 'stage', 'data-drawn': '', role: 'img', 'aria-label': `${S.stagePlot}: ${plot.name}`, style: `aspect-ratio:${ratio}` });
  const chs = (it: PlotItem) => {
    const n = channelNumbers(it.id, st.inputs);
    return n ? h('span', { class: 'chs' }, n) : null;
  };
  // The mix a wedge or IEM pack carries (plan R7): "M2".
  const mix = (it: PlotItem) => {
    const m = mixBadge(it.id, st.monitorMixes);
    // On the outer side of the monitor, clear of the lead vocal's caption (mixBadgeSide).
    return m ? h('span', { class: mixBadgeSide(it) === 'left' ? 'chs mix l' : 'chs mix' }, m) : null;
  };
  // Risers first: they sit under the musicians on them (plan R5, as in the app and the PDF).
  const items = [...plot.items].sort((a, b) => Number(b.kind === 'riser') - Number(a.kind === 'riser'));
  const marks: Parameters<typeof placeWords>[2] = new Map();
  /** A mark with its number and its words, each kept to be given a place. */
  const mark = (it: PlotItem, name: string, attrs: Record<string, string>, inside: Child, badge: HTMLElement | null, words = '') => {
    const caption = words ? h('span', { class: 'cap' }, words) : null;
    const el = h('div', { ...attrs, style: `left:${it.x * 100}%;top:${it.y * 100}%;${attrs.style ?? ''}` }, inside, badge, caption);
    marks.set(el, { it, name, badge, caption });
    return el;
  };
  // Monitors and the PA at their real size on this stage, and the room each musician takes under them.
  const share = (it: PlotItem) => (plot.widthM && plot.depthM ? `width:${(roomOf(it)[0] / plot.widthM) * 100}%;height:${(roomOf(it)[1] / plot.depthM) * 100}%` : '');
  if (plot.widthM && plot.depthM) for (const it of items.filter((i) => i.kind === 'player')) box.append(h('div', { class: 'room', style: `left:${it.x * 100}%;top:${it.y * 100}%;${share(it)}` }));
  for (const it of items) {
    if (it.kind === 'riser') {
      // To scale when both sizes are known, never past the stage's edges.
      const w = plot.widthM && it.widthM ? Math.min(1, it.widthM / plot.widthM) : 0.3;
      const d = plot.depthM && it.depthM ? Math.min(1, it.depthM / plot.depthM) : 0.3;
      const left = Math.min(1 - w, Math.max(0, it.x - w / 2));
      const top = Math.min(1 - d, Math.max(0, it.y - d / 2));
      const caption = h('span', {}, riserText(it, units, tr));
      const el = h('div', { class: 'riser', style: `left:${left * 100}%;top:${top * 100}%;width:${w * 100}%;height:${d * 100}%` }, caption);
      marks.set(el, { it, name: '', caption });
      box.append(el);
    } else if (it.kind === 'player') {
      const name = it.label || (it.instrument ? '' : it.code ?? '');
      box.append(mark(it, '', { class: 'mark' }, h('div', { class: `p${it.lead ? ' lead' : ''}` }, instrumentIcon(it.instrument)), chs(it), name));
    } else if (it.kind === 'power') {
      box.append(mark(it, S.powerDrop, { class: 'mark pw', title: S.powerDrop }, icon(BOLT, 11, '#fff'), null, powerText(it)));
    } else if (it.kind === 'stand') {
      box.append(mark(it, S.micStand, { class: 'mark stand', title: S.micStand }, icon(STAND, 16, 'none'), null, it.label));
    } else if (it.kind === 'iem') {
      box.append(mark(it, 'IEM', { class: 'mark iem', title: S.iemPack }, 'IEM', mix(it), it.label));
    } else {
      const di = it.kind === 'di';
      const pa = it.kind === 'speaker';
      box.append(mark(it, di ? 'DI' : pa ? 'PA' : '', { class: `mark ${it.kind === 'wedge' ? 'w' : pa ? 'sp' : 'di'}`, 'aria-hidden': it.kind === 'wedge' ? 'true' : 'false', ...(di ? {} : { style: share(it) }) }, di ? 'DI' : pa ? 'PA' : '', di ? chs(it) : it.kind === 'wedge' ? mix(it) : null));
    }
  }
  const under = h('p', { class: 'under', hidden: '' });
  placeWords(box, under, marks, ratio, plot);
  // The reader's convention: feet for a US venue, meters elsewhere.
  const size = stageSizeIn(plot, units);
  const monitors = monitorsLine(plot.items, tr);
  const power = powerLine(plot.items, tr);
  const summary: [string, string][] = ([[S.monitors, monitors], [S.power, power]] as [string, string][]).filter(([, x]) => !!x);
  return h(
    'div',
    {},
    h('div', { class: 'kicker', style: 'margin-top:18px' }, plot.name),
    box,
    // Stage right / left as the band sees it, facing the audience.
    h(
      'div',
      { class: 'kicker mute aud' },
      h('abbr', { title: S.stageRight }, S.sr),
      h('span', {}, [S.audience, size ? fill(S.stage, { size }) : ''].filter(Boolean).join(' · ')),
      h('abbr', { title: S.stageLeft }, S.sl),
    ),
    under,
    summary.length ? h('dl', { class: 'sum' }, ...summary.flatMap(([k, x]) => [h('dt', {}, k), h('dd', {}, x)])) : null,
  );
}

function stageCards(st: StageData): HTMLElement[] {
  plots = [];
  const out: HTMLElement[] = [];
  if (st.plots.length) {
    out.push(h('section', { class: 'card' }, h('h2', {}, S.stagePlot), ...st.plots.map((p) => plotEl(p, st))));
  }
  if (st.inputs.length) {
    out.push(
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'head' }, h('h2', {}, S.inputList), h('span', { class: 'kicker mute' }, [fill(S.channels, { count: String(st.inputs.length) }), st.mixer].filter(Boolean).join(' · '))),
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('th', {}, S.ch), h('th', {}, S.source), h('th', {}, S.mic), h('th', {}, S.stand), h('th', { style: 'text-align:right' }, S.who))),
          h(
            'tbody',
            {},
            ...st.inputs.map((c, i) => {
              // Plan R2: stand and 48 V (defaults until the band changes them), notes under the source.
              const d = detailOf(c, st.inputDetails);
              const stand = { tall: S.standTall, short: S.standShort, clip: S.standClip, none: '' }[d.stand];
              return h(
                'tr',
                {},
                h('td', { class: 'mono' }, channelLabel(i)),
                h('td', {}, c.source, d.notes ? h('div', { class: 'note' }, d.notes) : null),
                h('td', { class: 'mono' }, c.mic),
                h('td', { class: 'mono' }, stand, d.phantom ? h('span', { class: 'v48' }, '48V') : null),
                h('td', { class: 'who' }, c.who),
              );
            }),
          ),
        ),
      ),
    );
  }
  // Who hears what (plan R7): mix #, wedge or IEM, who, what they want.
  const mixes = st.monitorMixes ?? [];
  if (mixes.length) {
    out.push(
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'head' }, h('h2', {}, S.monitorMixes)),
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('th', {}, S.mix), h('th', {}, S.monitors), h('th', {}, S.who), h('th', {}, S.mixWants))),
          h(
            'tbody',
            {},
            ...mixes.map((m, i) =>
              h('tr', {}, h('td', { class: 'mono' }, String(i + 1)), h('td', { class: 'mono' }, m.kind === 'iem' ? S.mixIem : S.mixWedge), h('td', {}, m.who), h('td', {}, m.wants)),
            ),
          ),
        ),
      ),
    );
  }
  if (st.bandBrings.length || st.venueProvides.length) {
    const list = (title: string, items: string[], ink: boolean) =>
      h('section', { class: `card${ink ? ' ink' : ''}` }, h('div', { class: 'kicker mute' }, title), h('ul', { class: 'check' }, ...items.map((x) => h('li', {}, x))));
    out.push(
      h('div', { class: 'head', style: 'padding:12px 8px 0' }, h('h2', {}, S.whoBrings), st.venueAgreed ? h('span', { class: 'said-so' }, iconNode('check'), S.venueAgreed) : null),
      h('div', { class: 'cols' }, list(S.bandBrings, st.bandBrings, true), list(S.venueProvides, st.venueProvides, false)),
    );
  }
  return out;
}

/** What the venue reads and answers, notes included; its own "Venue agreed" tick is not a change of it. */
const readsAs = (v: View) => JSON.stringify([v.version, v.notes, v.stage && { ...v.stage, venue_agreed: null }]);
/** A name or role as the database stores it. */
const oneLine = (s: string) => s.replace(/\s+/g, ' ');

const shortDay = (iso: string) => dayIn(lang, new Date(iso), { day: 'numeric', month: 'short' });

/** While the page asks the venue, its answer is the main action and the PDF an outlined one; then the PDF is. */
let oneMain = () => {};

/**
 * The venue's answer (plan R8): "Looks good" / "Needs changes" with a name, a
 * role and a note, no account. Shown once sent; it can be changed until the
 * gig. Null when there is nothing to show (older database, gig over with no answer).
 */
function answerCard(v: View): HTMLElement | null {
  const state = answerState;
  // Called off (344): nothing to answer any more; an answer given stays.
  const open = !!state?.open && !v.called_off;
  if (!state || (!open && !state.answer)) return null;
  const card = h('section', {});
  const given = state.answer;
  let editing = !given || (!!kept && open);
  let choice: Answer['answer'] | null = kept?.choice ?? null;
  let busy = false;
  /** The last send got no reply: it may have landed, and the rider may have moved on. */
  let unsure = false;
  const draft = { name: kept?.name ?? given?.name ?? '', role: kept?.role ?? given?.role ?? '', note: kept?.note ?? '' };
  kept = null;

  const draw = () => {
    card.replaceChildren();
    if (given && !editing) {
      card.className = 'card answer noprint';
      card.append(
        h('div', { class: 'kicker mute' }, S.answerKicker),
        h('div', { class: 'said-so' }, iconNode(given.answer === 'ok' ? 'check' : 'pencil'), given.answer === 'ok' ? S.looksGood : S.needsChanges),
        h('p', { class: 'who' }, fill(S.answeredBy, { name: given.name, role: given.role, date: shortDay(given.at) })),
        ...[given.note ? h('p', { class: 'pre quote' }, given.note) : null, h('p', { class: 'mute small' }, fill(S.sentToBand, { band: v.band_name }))].filter((x) => !!x),
      );
      if (open && !preview) {
        card.append(
          h(
            'div',
            { class: 'stack' },
            h('button', { class: 'btn light', type: 'button', onclick: () => { editing = true; redraw(); } }, iconNode('pencil', { size: 20 }), S.changeAnswer),
            h('p', { class: 'note' }, S.changeUntil),
          ),
        );
      } else if (!state.open) card.append(h('p', { class: 'mute small' }, S.answersClosed));
      return;
    }

    card.className = 'card answer noprint';
    const pick = (a: Answer['answer'], label: string) =>
      h(
        'button',
        {
          // Two answers to choose from: the first is the way on until one is picked, then the picked one is black and Send is lime.
          class: `btn ${choice ? (choice === a ? '' : 'light') : a === 'ok' && !preview ? 'lime' : 'light'}`,
          type: 'button',
          'aria-pressed': String(choice === a),
          ...(preview ? { disabled: '' } : {}),
          // Not while an answer is being sent: what was pressed is what goes.
          onclick: () => { if (!busy) { choice = a; redraw(); } },
        },
        iconNode(a === 'ok' ? 'check' : 'pencil', { size: 20 }),
        label,
      );
    const changed = staleNotice ? staleNotice : state.answered_version ? fill(S.riderChanged, { version: String(state.answered_version) }) : '';
    card.append(
      h('div', { class: 'kicker' }, S.answerKicker),
      h('h2', {}, S.answerTitle),
      h('p', {}, fill(S.answerLead, { band: v.band_name })),
      changed ? h('p', { class: 'small' }, changed) : '',
      h('div', { class: 'stack' }, pick('ok', S.looksGood), pick('changes', S.needsChanges)),
      preview ? h('p', { class: 'note', style: 'margin-top:12px' }, S.previewNote) : '',
    );
    if (!choice) return;

    const alert = h('p', { class: 'err', role: 'alert' });
    const input = (key: 'name' | 'role', label: string, extra: Record<string, string>) => {
      const el = h('input', { class: 'text', type: 'text', maxlength: '80', value: draft[key], ...extra });
      el.addEventListener('input', () => { draft[key] = el.value; });
      return h('label', { class: 'field' }, h('span', { class: 'kicker' }, label), el);
    };
    const note = h('textarea', { maxlength: '1000', rows: '3' });
    note.value = draft.note;
    note.addEventListener('input', () => { draft.note = note.value; });
    const send = h('button', { class: 'btn lime', type: 'submit', ...(busy ? { disabled: '' } : {}) }, iconNode('send', { size: 20 }), busy ? S.sending : S.send);
    const submit = async (e: Event) => {
      e.preventDefault();
      if (busy || !choice) return;
      const name = draft.name.trim();
      const role = draft.role.trim();
      const text = draft.note.trim();
      const missing = name.length < 2 ? S.needName : role.length < 2 ? S.needRole : choice === 'changes' && !text ? S.needNote : '';
      alert.textContent = missing;
      if (missing) return;
      busy = true;
      send.setAttribute('disabled', '');
      try {
        // Look before every send: an answer must be for the page the venue is
        // reading, and the stage changes without a new version. The key first,
        // then the rider: a change in between shows here, or the server refuses it.
        const latest = await rpc<unknown>('bw_rider_answer_view', { p_token: token });
        const now = await rpc<View | null>('bw_rider_view', { p_token: token });
        if (!now || !isAnswerState(latest)) {
          render(null);
          return;
        }
        const changed = readsAs(now) !== readsAs(v);
        const a = latest.answer;
        // Recorded by the lost send, not the same answer the page already had.
        const landed = unsure && !!a && a.at !== given?.at && a.answer === choice && a.name === oneLine(name) && a.role === oneLine(role) && (a.note ?? '') === text;
        if (changed || landed) {
          staleNotice = !changed ? '' : now.version !== v.version ? S.riderStale : S.riderEdited;
          if (changed) kept = { choice, ...draft };
          answerState = latest;
          render(now);
          document.querySelector<HTMLElement>('.answer')?.scrollIntoView?.({ block: 'center' });
          return;
        }
        const res = await rpc<AnswerState | null>('bw_rider_answer', {
          p_token: token,
          p_answer: choice,
          p_name: name,
          p_role: role,
          p_note: text || null,
          p_version: state.version,
          ...(latest.seen ? { p_seen: latest.seen } : {}),
        });
        if (!isAnswerState(res)) {
          // The link stopped working (the rider was deleted).
          render(null);
          return;
        }
        if (res.stale) {
          // The band changed the rider this very moment: show it as it is before any answer.
          staleNotice = res.version !== state.version ? S.riderStale : S.riderEdited;
          kept = { choice, ...draft };
          await load();
          return;
        }
        staleNotice = '';
        answerState = res;
        render(v);
        // The page was redrawn: keep the answer in view.
        document.querySelector<HTMLElement>('.answer')?.scrollIntoView?.({ block: 'center' });
      } catch (err) {
        busy = false;
        send.removeAttribute('disabled');
        const refused = (err as { code?: string }).code === '54000';
        if (!refused) unsure = true;
        alert.textContent = refused ? S.tooMany : S.sendFailed;
      }
    };
    card.append(
      h(
        'form',
        { onsubmit: (e: Event) => void submit(e), novalidate: '' },
        input('name', S.yourName, { autocomplete: 'name' }),
        input('role', S.yourRole, { placeholder: S.rolePlaceholder, autocomplete: 'organization-title' }),
        h('label', { class: 'field' }, h('span', { class: 'kicker' }, choice === 'changes' ? S.noteChanges : S.noteOptional), note),
        alert,
        h(
          'div',
          { class: 'stack' },
          send,
          h('button', { class: 'btn light', type: 'button', onclick: () => { if (!busy) { choice = null; editing = !given; redraw(); } } }, iconNode('x', { size: 20 }), S.cancel),
        ),
      ),
    );
  };
  const redraw = () => {
    draw();
    oneMain();
  };
  draw();
  return card;
}

function render(v: View | null, offline = false) {
  app.replaceChildren();
  if (offline) {
    const card = simpleCard('BandWith', S.offlineTitle, S.offlineBody);
    card.append(
      h('div', { class: 'stack' }, h('button', { class: 'btn lime', type: 'button', onclick: () => void load() }, iconNode('rotateCw', { size: 20 }), S.retry)),
    );
    app.append(card);
    return;
  }
  if (!v) {
    app.append(simpleCard('BandWith', S.invalidTitle, S.invalidBody));
    return;
  }
  if (v.stage_units === 'metric' || v.stage_units === 'imperial') units = v.stage_units;
  const st = asStageData(v.stage as any);
  if (v.called_off) {
    app.append(h('section', { class: 'card', role: 'status', 'data-testid': 'called-off' }, h('h2', {}, S.offTitle), h('p', {}, fill(S.offBody, { band: v.band_name }))));
  }
  app.append(headerCard(v, st));
  const cards = stageCards(st);
  if (cards.length) app.append(...cards);
  else app.append(h('section', { class: 'card' }, h('p', { class: 'mute', style: 'margin:0' }, S.empty)));
  if (v.notes?.trim()) app.append(h('section', { class: 'card' }, h('h2', {}, S.notes), h('p', { class: 'pre' }, v.notes)));
  const answer = answerCard(v);
  if (answer) app.append(answer);
  const status = h('p', { class: 'note', role: 'status' });
  const button = (label: string, onclick: () => void) =>
    h('button', { class: 'btn light', type: 'button', onclick }, iconNode('download', { size: 20 }), label);
  const pdf = button(S.downloadPdf, () => void downloadPdf(v, st, status));
  app.append(
    h(
      'div',
      { class: 'stack noprint' },
      pdf,
      st.inputs.length ? button(S.downloadCsv, () => downloadCsv(v, st)) : null,
      button(S.print, () => window.print()),
      status,
    ),
  );
  oneMain = () => {
    pdf.className = `btn ${app.querySelector('.answer .btn.lime') ? 'light' : 'lime'}`;
  };
  oneMain();
}

const fileBase = (v: View) => readable(v.event_title || v.title).trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 60) || 'Rider';

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The tech pack PDF, made here in the reader's language (loaded only when asked for). */
async function downloadPdf(v: View, st: StageData, status: HTMLElement) {
  status.textContent = '';
  try {
    const { buildContractPdfReady } = await import('./lib/services/contracts');
    const blob = await buildContractPdfReady(
      {
        id: 'venue',
        band_id: '',
        title: v.title,
        type: 'rider',
        status: 'sent',
        event_name: v.event_title,
        event_date: v.event_date,
        client_name: [v.venue_name, v.venue_city].filter(Boolean).join(', ') || null,
        version: v.version ?? undefined,
        content: v.notes,
        created_at: new Date().toISOString(),
      },
      { bandName: v.band_name, lang, stage: st, stageUnits: units, times: timesOf(v) },
    );
    saveBlob(blob, `${fileBase(v)}.pdf`);
  } catch {
    status.textContent = S.pdfFailed;
  }
}

/** The input list for the console (same columns as the band's CSV). */
function downloadCsv(v: View, st: StageData) {
  const csv = inputListCsv(st.inputs, st.inputDetails, {
    ch: S.ch,
    source: S.source,
    mic: S.mic,
    stand: S.stand,
    phantom: '48V',
    who: S.who,
    notes: S.csvNotes,
    yes: S.yes,
    stands: { tall: S.standTall, short: S.standShort, clip: S.standClip, none: '' },
  });
  saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${fileBase(v)}_inputs.csv`);
}

async function load() {
  if (!demo && (!/^[0-9a-f]{64}$/.test(token) || !SUPABASE_URL || !PUBLISHABLE_KEY)) {
    render(null);
    return;
  }
  app.replaceChildren(simpleCard('BandWith', '', S.loading));
  let view: View | null = null;
  let offline = false;
  // The venue's answer comes on its own call: a database before migration 210 just shows no answer card.
  const answering = rpc<unknown>('bw_rider_answer_view', { p_token: token }).catch(() => null);
  try {
    try {
      view = await rpc<View | null>('bw_rider_view', preview ? { p_token: token, p_preview: true } : { p_token: token });
    } catch (e) {
      // A database before migration 105 has no preview flag yet.
      if (!preview || (e as Error).message !== '404') throw e;
      view = await rpc<View | null>('bw_rider_view', { p_token: token });
    }
  } catch {
    // No signal or the server is down: not a bad link.
    offline = true;
  }
  const state = await answering;
  answerState = view && isAnswerState(state) ? state : null;
  document.title = view ? `${S.kicker} · ${view.event_title || view.title} · ${view.band_name}` : `${S.kicker} · BandWith`;
  render(view, offline);
}

pageLargeText();
void load();
