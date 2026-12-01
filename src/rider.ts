// /rider.html — the venue's read-only technical rider (migration 093).
// The link carries a 64-character token; bw_rider_view returns only the
// rider, the gig's times and venue, and the stage (plot, input list, who
// brings what) — never the client or the fee. Opening it marks the rider
// as seen for the band; `&preview=1` (the band checking its own link)
// does not.

import { asStageData, channelLabel, channelNumbers, mixBadge, type PlotItem, type StageData, type StagePlot } from './lib/stagePlot';
import { stageSizeIn, unitsFromLocale, type StageUnits } from './lib/stageUnits';
import { detailOf, inputListCsv } from './lib/inputDetails';
import { contactLine, monitorsLine, powerLine, powerText, riserText, scheduleCells, versionLabel, type ShowTimes } from './lib/showSchedule';
import { RIDER_STRINGS, fill, pickRiderLang, type RiderStrings } from './rider/strings';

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
}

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
const BOLT = 'M7 0.5 2 7h3.4L4.6 11.5 10 4.8H6.5L7 0.5z';
const STAND = 'M6 1.2a1.6 1.6 0 1 1 0 3.2a1.6 1.6 0 1 1 0-3.2zM6 4.4V8M6 8 2.6 11.2M6 8l3.4 3.2';
/** "+1 (914) 555-0142" → "tel:+19145550142" */
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
const longDate = (v?: string | null) => {
  if (!v) return '';
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
};

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    // Publishable keys go on `apikey` only: they are not JWTs.
    headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY as string },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

function simpleCard(kicker: string, title: string, body: string) {
  return h('section', { class: 'card lime' }, h('div', { class: 'kicker' }, kicker), h('h2', { style: 'margin-top:12px' }, title), body ? h('p', {}, body) : null);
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
          ? h('a', { class: 'call', href: telHref(info.contactPhone), 'aria-label': fill(S.call, { name: who }) }, fill(S.call, { name: '' }).trim() || '☎')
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

function plotEl(plot: StagePlot, st: StageData) {
  const ratio = plot.widthM && plot.depthM ? Math.min(2.1, Math.max(1.3, plot.widthM / plot.depthM)) : 1.6;
  const box = h('div', { class: 'stage', role: 'img', 'aria-label': `${S.stagePlot}: ${plot.name}`, style: `aspect-ratio:${ratio}` });
  const chs = (it: PlotItem) => {
    const n = channelNumbers(it.id, st.inputs);
    return n ? h('span', { class: 'chs' }, n) : null;
  };
  // The mix a wedge or IEM pack carries (plan R7): "M2".
  const mix = (it: PlotItem) => {
    const m = mixBadge(it.id, st.monitorMixes);
    return m ? h('span', { class: 'chs mix' }, m) : null;
  };
  // Risers first: they sit under the musicians on them (plan R5, as in the app and the PDF).
  const items = [...plot.items].sort((a, b) => Number(b.kind === 'riser') - Number(a.kind === 'riser'));
  for (const it of items) {
    const pos = `left:${it.x * 100}%;top:${it.y * 100}%`;
    if (it.kind === 'riser') {
      // To scale when both sizes are known, never past the stage's edges.
      const w = plot.widthM && it.widthM ? Math.min(1, it.widthM / plot.widthM) : 0.3;
      const d = plot.depthM && it.depthM ? Math.min(1, it.depthM / plot.depthM) : 0.3;
      const left = Math.min(1 - w, Math.max(0, it.x - w / 2));
      const top = Math.min(1 - d, Math.max(0, it.y - d / 2));
      box.append(
        h(
          'div',
          { class: 'riser', style: `left:${left * 100}%;top:${top * 100}%;width:${w * 100}%;height:${d * 100}%` },
          h('span', {}, riserText(it, units, tr)),
        ),
      );
    } else if (it.kind === 'player') {
      box.append(
        h('div', { class: 'mark', style: pos }, h('div', { class: `p${it.lead ? ' lead' : ''}` }, it.code ?? ''), chs(it), it.label ? h('span', { class: 'cap' }, it.label) : null),
      );
    } else if (it.kind === 'power') {
      box.append(h('div', { class: 'mark pw', style: pos, title: S.powerDrop }, icon(BOLT, 11, '#fff'), h('span', { class: 'cap' }, powerText(it))));
    } else if (it.kind === 'stand') {
      box.append(h('div', { class: 'mark stand', style: pos, title: S.micStand }, icon(STAND, 16, 'none'), it.label ? h('span', { class: 'cap' }, it.label) : null));
    } else if (it.kind === 'iem') {
      box.append(h('div', { class: 'mark iem', style: pos, title: S.iemPack }, 'IEM', mix(it), it.label ? h('span', { class: 'cap' }, it.label) : null));
    } else {
      box.append(
        h(
          'div',
          { class: `mark ${it.kind === 'wedge' ? 'w' : it.kind === 'speaker' ? 'sp' : 'di'}`, style: pos, 'aria-hidden': it.kind === 'di' ? 'false' : 'true' },
          it.kind === 'di' ? 'DI' : '',
          it.kind === 'di' ? chs(it) : null,
          it.kind === 'wedge' ? mix(it) : null,
        ),
      );
    }
  }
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
    summary.length ? h('dl', { class: 'sum' }, ...summary.flatMap(([k, x]) => [h('dt', {}, k), h('dd', {}, x)])) : null,
  );
}

function stageCards(st: StageData): HTMLElement[] {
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
      h('div', { class: 'head', style: 'padding:12px 8px 0' }, h('h2', {}, S.whoBrings), st.venueAgreed ? h('span', { class: 'tag' }, S.venueAgreed) : null),
      h('div', { class: 'cols' }, list(S.bandBrings, st.bandBrings, true), list(S.venueProvides, st.venueProvides, false)),
    );
  }
  return out;
}

function render(v: View | null, offline = false) {
  app.replaceChildren();
  if (offline) {
    const card = simpleCard('BandWith', S.offlineTitle, S.offlineBody);
    card.append(
      h('div', { class: 'stack' }, h('button', { class: 'btn light', type: 'button', onclick: () => void load() }, S.retry, h('span', { class: 'arrow', 'aria-hidden': 'true' }, '↻'))),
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
  app.append(headerCard(v, st));
  const cards = stageCards(st);
  if (cards.length) app.append(...cards);
  else app.append(h('section', { class: 'card' }, h('p', { class: 'mute', style: 'margin:0' }, S.empty)));
  if (v.notes?.trim()) app.append(h('section', { class: 'card' }, h('h2', {}, S.notes), h('p', { class: 'pre' }, v.notes)));
  const status = h('p', { class: 'note', role: 'status' });
  const button = (label: string, onclick: () => void, lime = false) =>
    h('button', { class: `btn ${lime ? 'lime' : 'light'}`, type: 'button', onclick }, label, h('span', { class: 'arrow', 'aria-hidden': 'true' }, '↓'));
  app.append(
    h(
      'div',
      { class: 'stack noprint' },
      button(S.downloadPdf, () => void downloadPdf(v, st, status), true),
      st.inputs.length ? button(S.downloadCsv, () => downloadCsv(v, st)) : null,
      button(S.print, () => window.print()),
      status,
    ),
  );
}

const fileBase = (v: View) => (v.event_title || v.title).trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 60) || 'Rider';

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
  if (!/^[0-9a-f]{64}$/.test(token) || !SUPABASE_URL || !PUBLISHABLE_KEY) {
    render(null);
    return;
  }
  app.replaceChildren(simpleCard('BandWith', S.loading, ''));
  let view: View | null = null;
  let offline = false;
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
  document.title = view ? `${S.kicker} · ${view.event_title || view.title} · ${view.band_name}` : `${S.kicker} · BandWith`;
  render(view, offline);
}

void load();
