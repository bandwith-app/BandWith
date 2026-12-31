// /deputy.html — reply page for a deputy without the app (migration 084).
// The link carries a 64-character token; bw_deputy_request_view returns
// only what the deputy may see, bw_deputy_request_reply records the answer
// (Available / Not sure yet / Can't) and pushes the band's admins. Once
// available: address, map and calendar (one-off .ics, Google Calendar,
// or a subscription that follows changes). If the band changes the gig
// after the answer, the page shows what changed and asks "Still OK?".
// With ?stop=<token> instead: the sub's "Stop these emails" page (292).

import './styles/accidentals.css';
import { accidentalNodes } from './lib/accidentalNodes';
import { formatClock } from './lib/clockFormat';
import { deputyCalendarUrl, googleCalendarUrl } from './lib/deputyCalendar';
import { addressWithoutCity } from './lib/eventAddress';
import { APP_URL as WEB_APP_URL } from './lib/appUrl';
import { instrumentKeys } from './lib/instruments';
import './styles/geist-mono.css';
import { iconNode, type GlyphName } from './app/components/icons/glyphs';
import { bandWords } from './deputy/forBandWords';
import { subForBandRows, type SubForBand } from './lib/forBand';
import { playedKey } from './deputy/playedKey';
import { DEPUTY_STRINGS, closedCopy, fill, pickDeputyLang, repeatsText, roleLabel, type DeputyStrings, type Repeats } from './deputy/strings';
import { pageLargeText } from './lib/pageLargeText';
import { subOver } from './lib/subOver';
import { isPollDatePassed } from './lib/pollDates';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const APP_URL = `${WEB_APP_URL}/`;

type Answer = 'available' | 'maybe' | 'unavailable';
type ChangeKey = 'date' | 'load_in' | 'soundcheck' | 'start' | 'end' | 'venue' | 'city' | 'address';

interface View {
  status: 'pending' | Answer | 'cancelled';
  deputy_name: string;
  role: string | null;
  fee: number | null;
  currency: string | null;
  reply_note: string | null;
  band_name: string;
  event_title: string | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  load_in_time: string | null;
  soundcheck_time: string | null;
  venue_name: string | null;
  venue_city: string | null;
  venue_address: string | null;
  event_cancelled: boolean;
  event_updated_at: string | null;
  changes: ChangeKey[];
  before: Partial<Record<ChangeKey, string | null>>;
  closed: boolean;
  /** Read-only keys of the calendar subscription and of this gig's file (182). */
  calendar_token?: string | null;
  gig_calendar_token?: string | null;
  /** 182: the deputy was deleted from the band (only then sent). */
  removed?: boolean;
  /** 253 (bw_deputy_request_extras): another sub took the spot first. */
  covered?: boolean;
  /** 253: the gig's setlist, for the booked sub only. */
  setlist?: SetlistSong[];
  event_type?: string | null;
  /** 191 (bw_deputy_request_rehearsal): a rehearsal's gig. */
  for_title?: string | null;
  /** 291: a repeating rehearsal (event_date is its next date). */
  repeats?: Repeats;
  /** 291: asked again because the date or start changed since their answer (350: a yes too). */
  new_date?: boolean;
  /** 350: the same day, another start. */
  new_time?: boolean;
  /** 298 (b8 12-20 #280): the band's notes for the gig, to a sub who said yes or maybe. */
  notes?: string | null;
  /** 359: sets, dress code, meal, parking, what is there: to the same people. */
  for_band?: SubForBand | null;
}

/** 285 (bw_deputy_polls): a poll for the gig's rehearsal, answered by a booked sub. */
interface Poll {
  poll_id: string;
  title: string;
  options: { id: string; date: string; start: string | null; end: string | null }[];
  my_option_ids: string[];
  answered: boolean;
}
let polls: Poll[] = [];
const picked = new Map<string, Set<string>>();
const sentPolls = new Set<string>();

interface SetlistSong {
  title: string;
  artist: string | null;
  key: string | null;
  /** 337: the song's own key, sent only where the setlist keeps another. */
  own_key?: string | null;
  bpm: number | null;
  set: number | null;
  /** 366: the set's own name, and whether these are the Spares. */
  set_name?: string | null;
  spare?: boolean | null;
}

const params = new URL(window.location.href).searchParams;
const token = (params.get('t') ?? '').toLowerCase();
const lang = pickDeputyLang([params.get('l') ?? '', ...(navigator.languages ?? []), navigator.language ?? '']);
const S: DeputyStrings = DEPUTY_STRINGS[lang];
document.documentElement.lang = lang;

const app = document.getElementById('app') as HTMLElement;

// ---------------------------------------------------------------- DOM

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}
/** A button's icon, before its word, as in the app. */
const ico = (name: GlyphName) => iconNode(name, { size: 20 });

// ---------------------------------------------------------------- formatting

/** A gig's show; a rehearsal has only its time. */
const timeLabel = (v: Pick<View, 'event_type'>) => (v.event_type === 'rehearsal' ? S.rhTime : S.show);
/** "7 PM" in English, "19:00" in the other languages, as the client's page and the app. */
const hhmm = (v?: string | null) => formatClock(v?.slice(0, 5), lang === 'en');
const longDate = (v?: string | null) => {
  if (!v) return '';
  const [y, m, d] = v.split('-').map(Number);
  return new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, d),
  );
};
const money = (n: number | null, cur: string | null) => {
  if (n == null) return '';
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency: cur || 'EUR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  } catch {
    return `${n} ${cur ?? ''}`.trim();
  }
};
const vars = (v: View) => ({ band: v.band_name, name: v.deputy_name.split(' ')[0] || v.deputy_name });

// ---------------------------------------------------------------- data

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

let view: View | null = null;
let busy = false;
let failed = false;
// The page could not be loaded (no signal, server down): not a bad link.
let offline = false;

async function answer(a: Answer) {
  if (busy || !view) return;
  // Left open until after the gig: drawn again as past, and nothing is sent.
  if (subOver(view)) return render();
  // Read the note before re-rendering replaces the field.
  const note = (document.getElementById('note') as HTMLTextAreaElement | null)?.value ?? view.reply_note ?? '';
  busy = true;
  failed = false;
  render();
  try {
    const next = await rpc<View | null>('bw_deputy_request_reply', { p_token: token, p_answer: a, p_note: note || null });
    // NULL: the link was replaced meanwhile (unlink, new invite), so the
    // answer was not recorded: say the link no longer works.
    view = next;
  } catch {
    failed = true;
  }
  busy = false;
  render();
  app.querySelector<HTMLElement>('[data-focus]')?.focus();
}

// ---------------------------------------------------------------- views

function simpleCard(kicker: string, title: string, body: string) {
  return h('section', { class: 'card ink' }, h('div', { class: 'kicker' }, kicker), title ? h('h1', {}, title) : null, h('p', {}, body));
}

// The calendar links use the request's read-only keys (182), never the reply
// token of this page: a calendar is easily shared, and this token shows the
// fee and changes the answer. The file has its own key (this gig only).
function feedUrl(v: View, one: boolean) {
  return one ? deputyCalendarUrl(SUPABASE_URL, v.gig_calendar_token, lang, 'gig') : deputyCalendarUrl(SUPABASE_URL, v.calendar_token, lang, 'feed');
}

function detailRows(v: View) {
  const rows: [string, string, ChangeKey | null][] = [];
  rows.push([S.date, longDate(v.event_date), 'date']);
  if (v.repeats) rows.push([S.repeats, repeatsText(S, v.repeats, longDate), null]);
  if (v.load_in_time) rows.push([S.loadIn, hhmm(v.load_in_time), 'load_in']);
  if (v.soundcheck_time) rows.push([S.soundcheck, hhmm(v.soundcheck_time), 'soundcheck']);
  if (v.start_time) rows.push([timeLabel(v), `${hhmm(v.start_time)}${v.end_time ? `–${hhmm(v.end_time)}` : ''}`, 'start']);
  if (v.venue_name) rows.push([S.venue, v.venue_name, 'venue']);
  if (v.venue_city) rows.push([S.city, v.venue_city, 'city']);
  if (v.venue_address) rows.push([S.address, v.venue_address, 'address']);
  const role = roleLabel(v.role, lang, instrumentKeys);
  if (role) rows.push([S.role, role, null]);
  if (v.fee != null && v.event_type !== 'rehearsal') rows.push([S.fee, money(v.fee, v.currency), null]);
  return rows;
}

function gigCard(v: View) {
  const dl = h('dl');
  for (const [label, value, key] of detailRows(v)) {
    const changed = key && v.changes.includes(key) || (key === 'start' && v.changes.includes('end'));
    dl.append(h('dt', {}, label), h('dd', {}, changed ? h('strong', {}, value) : value));
  }
  const place = [v.venue_name, v.venue_address, v.venue_city].filter(Boolean).join(', ');
  const rehearsal = v.event_type === 'rehearsal';
  return h(
    'section',
    // Black, as the client's quote and contract: lime is the answer's button.
    { class: 'card ink' },
    h('div', { class: 'kicker' }, `BandWith · ${rehearsal ? S.rhKicker : S.kicker}`),
    h('h1', {}, rehearsal ? (v.status === 'pending' ? S.rhTitle : v.event_title || S.rhKicker) : v.event_title || v.band_name),
    rehearsal && v.for_title ? h('p', { class: 'mute' }, fill(S.rhFor, { gig: v.for_title })) : null,
    h('p', {}, `${fill(S.hello, vars(v))} ${fill(rehearsal ? S.rhAsks : S.asks, vars(v))}`),
    h('div', { style: 'margin-top:22px' }, dl),
    v.status === 'available' && place
      ? h(
          'a',
          { class: 'row-link', href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`, target: '_blank', rel: 'noopener' },
          S.openMap,
          iconNode('arrowUpRight', { className: 'inline-ico', size: 16 }),
        )
      : null,
  );
}

function changesCard(v: View) {
  const dl = h('dl');
  const label: Record<ChangeKey, string> = {
    date: S.date, load_in: S.loadIn, soundcheck: S.soundcheck, start: timeLabel(v), end: timeLabel(v), venue: S.venue, city: S.city, address: S.address,
  };
  const now: Record<ChangeKey, string> = {
    date: longDate(v.event_date), load_in: hhmm(v.load_in_time), soundcheck: hhmm(v.soundcheck_time), start: hhmm(v.start_time),
    end: hhmm(v.end_time), venue: v.venue_name ?? '', city: v.venue_city ?? '', address: v.venue_address ?? '',
  };
  for (const k of v.changes) {
    const was = v.before[k];
    const old = k === 'date' ? longDate(was) : ['venue', 'city', 'address'].includes(k) ? was ?? '' : hhmm(was);
    dl.append(
      h('dt', {}, label[k], k === 'end' ? iconNode('arrowRight', { className: 'inline-ico', size: 12 }) : null),
      h('dd', {}, old ? h('s', {}, old) : null, now[k] || S.removed),
    );
  }
  const same = v.status as Answer;
  return h(
    'section',
    { class: 'card ink', role: 'status' },
    h('div', { class: 'kicker' }, S.changedTitle),
    h('p', { style: 'margin:10px 0 16px' }, fill(S.changedBody, vars(v))),
    dl,
    h(
      'div',
      { class: 'stack' },
      h('button', { class: 'btn lime', type: 'button', disabled: busy, onclick: () => answer(same) }, ico('check'), S.stillOk),
      h('button', { class: 'btn light', type: 'button', disabled: busy, onclick: () => answer('unavailable') }, ico('x'), S.cantNow),
    ),
  );
}

function noteField(v: View) {
  return h(
    'label',
    { class: 'field' },
    h('span', { class: 'kicker' }, S.note),
    h('textarea', { id: 'note', maxlength: '500', placeholder: S.notePlaceholder }, v.reply_note ?? ''),
  );
}

/** Not sure yet has none: it is neither the yes nor the no. */
const ANSWER_ICON: Partial<Record<Answer, GlyphName>> = { available: 'check', unavailable: 'x' };

function answerButtons(options: Answer[], primary: Answer | null) {
  const text: Record<Answer, string> = { available: S.yes, maybe: S.maybe, unavailable: S.no };
  return h(
    'div',
    { class: 'stack' },
    ...options.map((a) =>
      h('button', { class: `btn ${a === primary ? 'lime' : 'light'}`, type: 'button', disabled: busy, onclick: () => answer(a) }, ANSWER_ICON[a] ? ico(ANSWER_ICON[a]) : null, text[a]),
    ),
  );
}

/** Why they are asked again: another day, or another start (291, 350). */
const askedAgain = (v: View) => (v.new_date ? h('p', {}, S.rhNewDate) : v.new_time ? h('p', {}, S.rhNewTime) : null);

function rehearsalAnswerCard(v: View) {
  const card = h('section', { class: 'card' });
  const buttons = (options: Answer[], primary: Answer | null) =>
    h(
      'div',
      { class: 'stack' },
      ...options.map((a) =>
        h('button', { class: `btn ${a === primary ? 'lime' : 'light'}`, type: 'button', disabled: busy, onclick: () => answer(a) }, ico(a === 'available' ? 'check' : 'x'), a === 'available' ? S.yes : S.no),
      ),
    );
  if (v.status === 'pending') {
    card.append(h('h2', { 'data-focus': true, tabindex: '-1' }, S.rhQuestion));
    const said = askedAgain(v);
    if (said) card.append(said);
    card.append(noteField(v), buttons(['available', 'unavailable'], 'available'));
    return card;
  }
  const yes = v.status === 'available';
  card.append(h('h2', { 'data-focus': true, tabindex: '-1' }, yes ? S.rhYesTitle : S.rhNoTitle), h('p', {}, fill(yes ? S.rhYesBody : S.rhNoBody, vars(v))));
  if (v.reply_note) card.append(h('p', { class: 'mute' }, `“${v.reply_note}”`));
  card.append(h('details', {}, h('summary', {}, S.change), noteField(v), buttons([yes ? 'unavailable' : 'available'], null)));
  return card;
}

/** 285: tap the dates you can make, send. A passed one is not offered; what was said of it stays in the answer. */
function pollCard(p: Poll) {
  const left = p.options.filter((o) => !isPollDatePassed({ proposed_date: o.date }));
  if (!left.length) return '';
  const set = picked.get(p.poll_id) ?? new Set(p.my_option_ids);
  picked.set(p.poll_id, set);
  const list = h('div', { class: 'stack', role: 'group', 'aria-label': S.pollTitle });
  for (const o of left) {
    list.append(
      h(
        'button',
        {
          class: `btn ${set.has(o.id) ? '' : 'light'}`,
          type: 'button',
          'aria-pressed': String(set.has(o.id)),
          disabled: busy,
          onclick: () => {
            if (set.has(o.id)) set.delete(o.id);
            else set.add(o.id);
            sentPolls.delete(p.poll_id);
            render();
          },
        },
        [longDate(o.date), o.start ? `${hhmm(o.start)}${o.end ? `–${hhmm(o.end)}` : ''}` : ''].filter(Boolean).join(' · '),
      ),
    );
  }
  const sent = sentPolls.has(p.poll_id) || (p.answered && set.size === p.my_option_ids.length && p.my_option_ids.every((x) => set.has(x)));
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, S.pollTitle),
    list,
    sent
      ? h('p', { class: 'mute', role: 'status' }, S.pollSent)
      : h('button', { class: 'btn', type: 'button', disabled: busy, onclick: () => void sendPoll(p) }, ico('send'), S.pollSend),
  );
}

async function sendPoll(p: Poll) {
  if (busy) return;
  busy = true;
  failed = false;
  render();
  try {
    await rpc('bw_deputy_poll_answer', { p_token: token, p_poll_id: p.poll_id, p_option_ids: [...(picked.get(p.poll_id) ?? [])] });
    sentPolls.add(p.poll_id);
  } catch {
    failed = true;
  }
  busy = false;
  render();
}

function answerCard(v: View) {
  if (v.event_type === 'rehearsal') return rehearsalAnswerCard(v);
  const card = h('section', { class: 'card' });
  if (v.status === 'pending') {
    card.append(
      h('h2', { 'data-focus': true, tabindex: '-1' }, S.question),
      askedAgain(v) ?? '',
      // 253: several subs may be asked; the first yes is booked (audit 12-15 D-13).
      h('p', { class: 'mute' }, S.firstYes),
      noteField(v),
      answerButtons(['available', 'maybe', 'unavailable'], 'available'),
    );
    return card;
  }
  const title = v.status === 'available' ? S.yesTitle : v.status === 'maybe' ? S.maybeTitle : S.noTitle;
  const body = v.status === 'available' ? S.yesBody : v.status === 'maybe' ? S.maybeBody : S.noBody;
  card.append(h('h2', { 'data-focus': true, tabindex: '-1' }, title), h('p', {}, fill(body, vars(v))));
  if (v.reply_note) card.append(h('p', { class: 'mute' }, `“${v.reply_note}”`));
  const others = (['available', 'maybe', 'unavailable'] as Answer[]).filter((a) => a !== v.status);
  if (v.status === 'maybe') {
    card.append(noteField(v), answerButtons(['available', 'unavailable'], 'available'));
  } else {
    card.append(h('details', {}, h('summary', {}, S.change), noteField(v), answerButtons(others, null)));
  }
  return card;
}

/** The booked sub's setlist (253, audit 12-15 D-16): titles, artist, key (and how far it is from the song's own, 337), BPM. */
function setlistCard(songs: SetlistSong[], title: string) {
  const sets = new Set(songs.map((x) => x.set ?? 1));
  const list = h('ol', { class: 'setlist' });
  let current: number | null = null;
  for (const song of songs) {
    const n = song.set ?? 1;
    if (n !== current) {
      current = n;
      // One set has a head only when it has a name; the Spares are always said, and aren't counted as a set.
      const said = song.spare ? S.spares : song.set_name || (sets.size > 1 ? fill(S.setNumber, { n: String(1 + new Set(songs.filter((x) => !x.spare && (x.set ?? 1) < n).map((x) => x.set ?? 1)).size) }) : '');
      if (said) list.append(h('li', { class: 'kicker set' }, said));
    }
    // The order of every list of songs: title, artist, then the key with its tempo.
    const key = playedKey(song, S);
    const bpm = song.bpm ? `${song.bpm} BPM` : '';
    list.append(
      h('li', {},
        h('strong', {}, song.title),
        song.artist ? h('span', { class: 'mute' }, song.artist) : null,
        key || bpm
          ? h('span', { class: 'mute' },
              key?.by
                ? h('span', { class: 'moved' }, h('span', { 'aria-hidden': 'true' }, ...accidentalNodes(key.key), h('small', {}, ` ${key.by}`)), h('span', { class: 'said' }, key.spoken!))
                : key ? h('span', {}, ...accidentalNodes(key.key)) : null,
              key && bpm ? ' · ' : '', bpm)
          : null),
    );
  }
  return h('section', { class: 'card' }, h('h2', {}, title), list);
}

/** What the band wrote for who plays (359), then its notes for the gig (b8 12-20 #280). */
function notesCard(rows: { label: string; value: string }[], notes: string) {
  const dl = h('dl');
  for (const r of rows) dl.append(h('dt', {}, r.label), h('dd', {}, r.value));
  return h('section', { class: 'card' }, h('h2', {}, S.notesTitle), rows.length > 0 ? dl : null, notes ? h('p', { class: rows.length > 0 ? 'notes after' : 'notes' }, ...accidentalNodes(notes)) : null);
}

/** The band changed the gig and waits for the answer: that is the page's main action. */
const changing = (v: View) => v.changes.length > 0 && (v.status === 'available' || v.status === 'maybe');

function calendarCard(v: View) {
  const sub = feedUrl(v, false);
  const file = feedUrl(v, true);
  const webcal = sub ? sub.replace(/^https?:/, 'webcal:') : null;
  // No url: this page's address is the reply link.
  const gig = {
    title: v.event_title || 'Gig', bandName: v.band_name, date: v.event_date as string, loadIn: v.load_in_time,
    soundcheck: v.soundcheck_time, start: v.start_time, end: v.end_time, venue: v.venue_name, city: v.venue_city,
    address: v.venue_address, role: roleLabel(v.role, lang, instrumentKeys),
  };
  return h(
    'section',
    { class: 'card' },
    h('h2', {}, S.calTitle),
    h(
      'div',
      { class: 'stack' },
      file ? h('a', { class: 'btn light', href: file }, ico('calendar'), S.calApple) : null,
      // A one-date Google entry would miss the other dates: the subscription has them.
      v.repeats ? null : h('a', { class: 'btn light', href: googleCalendarUrl(gig, { loadIn: S.loadIn, soundcheck: S.soundcheck, show: timeLabel(v), role: S.role, h12: lang === 'en' }), target: '_blank', rel: 'noopener' }, ico('calendar'), S.calGoogle),
      webcal ? h('a', { class: `btn ${changing(v) ? 'light' : 'lime'}`, href: webcal }, ico('calendar'), S.calSubscribe) : null,
    ),
    webcal
      ? h(
          'p',
          { class: 'mute small' },
          fill(S.calSubscribeNote, vars(v)),
          ' ',
          h('a', { href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`, target: '_blank', rel: 'noopener', style: 'color:inherit' }, S.calSubscribeGoogle),
        )
      : null,
  );
}

function appCard(v: View) {
  return h(
    'section',
    { class: 'card ink' },
    h('h2', {}, fill(S.appTitle, vars(v))),
    h('p', {}, fill(S.appBody, vars(v))),
    // The app links this account to the band's deputy entry (bw_deputy_claim, 086).
    h('div', { class: 'stack' }, h('a', { class: 'btn light', href: `${APP_URL}?deputy=${token}`, target: '_blank', rel: 'noopener' }, ico('arrowUpRight'), S.appCta)),
  );
}

function render() {
  app.replaceChildren();
  if (offline) {
    const card = simpleCard('BandWith', S.offlineTitle, S.offlineBody);
    card.append(h('div', { class: 'stack' }, h('button', { class: 'btn lime', type: 'button', onclick: () => void load() }, ico('rotateCw'), S.retry)));
    app.append(card);
    return;
  }
  if (!view) {
    app.append(simpleCard('BandWith', S.invalidTitle, S.invalidBody));
    return;
  }
  // Older saves repeated the city in the address: show the street once.
  const street = addressWithoutCity(view.venue_address, view.venue_city);
  const v: View = { ...view, venue_address: street && street.toLocaleLowerCase() !== (view.venue_city ?? '').toLocaleLowerCase() ? street : null };
  const rehearsal = v.event_type === 'rehearsal';
  // Played is past, before the server says so (subOver.ts).
  if (v.closed || subOver(v)) {
    const [t, b] = rehearsal && (v.event_cancelled || v.status !== 'cancelled') && v.covered !== true && v.removed !== true
      ? v.event_cancelled ? [S.rhCancelledTitle, S.rhCancelledBody] : [S.rhPastTitle, '']
      : closedCopy(v, S);
    app.append(simpleCard(`BandWith · ${v.band_name}`, t, fill(b, vars(v))));
    return;
  }
  if (changing(v)) app.append(changesCard(v));
  app.append(gigCard(v), answerCard(v));
  if (v.status === 'available' || v.status === 'maybe') {
    const rows = subForBandRows(v.for_band, bandWords(lang), hhmm);
    const notes = v.notes?.trim() ?? '';
    if (rows.length > 0 || notes) app.append(notesCard(rows, notes));
  }
  if (rehearsal ? !!v.setlist?.length : v.status === 'available' && !!v.setlist?.length) app.append(setlistCard(v.setlist!, rehearsal ? S.songsTitle : S.setlistTitle));
  if (!rehearsal && v.status === 'available') for (const p of polls) app.append(pollCard(p));
  if (v.status === 'available' && v.event_date) app.append(calendarCard(v));
  if (failed) app.append(h('p', { class: 'note', role: 'alert' }, S.error));
  app.append(appCard(v));
}

// ---------------------------------------------------------------- stop
// ?stop=<token>, from "Stop these emails" in an email to a sub (292). Opening
// it changes nothing (mail scanners follow links): only the button does. The
// page names no address and no band.

const stopToken = params.get('stop')?.toLowerCase() ?? null;
let demoStopped = false;

interface StopState {
  found: boolean;
  stopped: boolean;
}

/** `stop` absent: read; true / false: stop, or turn back on. */
async function stopRpc(stop?: boolean): Promise<StopState> {
  if (import.meta.env.DEV && stopToken === 'demo') {
    if (stop !== undefined) demoStopped = stop;
    return { found: true, stopped: demoStopped };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(stopToken ?? '') || !SUPABASE_URL || !PUBLISHABLE_KEY) {
    return { found: false, stopped: false };
  }
  return stop === undefined
    ? rpc<StopState>('bw_sub_email_stop_state', { p_token: stopToken })
    : rpc<StopState>('bw_sub_email_stop', { p_token: stopToken, p_stop: stop });
}

function renderStop(state: StopState | null, error = false, waiting = false) {
  app.replaceChildren();
  const card = h('section', { class: 'card' }, h('div', { class: 'kicker' }, 'BandWith'));
  if (!state) {
    card.append(
      h('h2', {}, S.offlineTitle),
      h('p', {}, S.offlineBody),
      h('div', { class: 'stack' }, h('button', { class: 'btn lime', type: 'button', onclick: () => void loadStop() }, ico('rotateCw'), S.retry)),
    );
  } else if (!state.found) {
    card.append(h('h2', {}, S.stopTitle), h('p', {}, S.stopInvalid));
  } else {
    const press = async () => {
      renderStop(state, false, true);
      try {
        renderStop(await stopRpc(!state.stopped));
      } catch {
        renderStop(state, true);
      }
      app.querySelector<HTMLElement>('[data-focus]')?.focus();
    };
    card.append(
      h('h2', { 'data-focus': true, tabindex: '-1' }, S.stopTitle),
      h('p', {}, state.stopped ? S.stopOffBody : S.stopOnBody),
      h(
        'div',
        { class: 'stack' },
        h('button', { class: `btn ${state.stopped ? 'light' : 'lime'}`, type: 'button', disabled: waiting, onclick: () => void press() }, ico(state.stopped ? 'bell' : 'bellOff'), state.stopped ? S.stopResume : S.stopButton),
      ),
    );
    if (error) card.append(h('p', { class: 'mute', role: 'alert' }, S.error));
  }
  app.append(card);
}

async function loadStop() {
  document.title = 'BandWith';
  app.replaceChildren(simpleCard('BandWith', '', S.loading));
  try {
    renderStop(await stopRpc());
  } catch {
    renderStop(null);
  }
}

/** Dev and e2e only (/deputy.html?t=demo): a weekly rehearsal, asked again. */
function demoSeries(): View {
  const day = (k: number) => new Date(Date.now() + k * 86_400_000).toLocaleDateString('sv-SE');
  return {
    status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: null, currency: 'USD', reply_note: null, responded_at: null,
    band_name: 'The Hudson Line', event_title: 'Rehearsal', event_type: 'rehearsal', event_date: day(7), start_time: '19:00:00',
    end_time: '21:00:00', load_in_time: null, soundcheck_time: null, venue_name: 'Blackbox Studios', venue_city: 'Queens',
    venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false, for_title: 'Rooftop Session', setlist: [],
    repeats: { freq: 'weekly', every: 1, until: day(63) }, new_date: true, event_updated_at: null,
  } as View;
}

/** Dev and e2e only (/deputy.html?t=demo&state=booked): a gig said yes to, with its setlist. */
function demoBooked(): View {
  return {
    ...demoSeries(), status: 'available', fee: 180, event_title: 'Rooftop Session', event_type: 'gig', end_time: '23:00:00', load_in_time: '17:00:00', soundcheck_time: '18:00:00',
    venue_name: 'Harbor Hall', venue_city: 'Brooklyn', for_title: null, repeats: undefined, new_date: false, notes: 'The opener is in E♭ tonight.',
    for_band: { set_count: 2, performance_minutes: 90, dress_code: 'All black', meal_included: true, meal_time: '18:30:00', arrival_notes: 'Lot behind, side door', on_site: ['pa', 'drums'] },
    setlist: [
      { title: 'Paper Boats', artist: 'June Calloway', key: 'Eb', bpm: 96, set: 1 },
      { title: 'Harbor Lights', artist: 'Nora Whitfield', key: 'F#m', bpm: 88, set: 1 },
      { title: 'Lantern Street', artist: 'Marlowe & Pine', key: 'Bbm', bpm: 104, set: 2 },
      { title: 'Late Bus Home', artist: null, key: 'G', bpm: null, set: 2 },
    ],
  } as View;
}

async function load() {
  if (import.meta.env.DEV && token === 'demo') {
    view = params.get('state') === 'booked' ? demoBooked() : demoSeries();
    document.title = `${view.event_title} · ${view.band_name}`;
    render();
    return;
  }
  if (!/^[0-9a-f]{64}$/.test(token) || !SUPABASE_URL || !PUBLISHABLE_KEY) {
    render();
    return;
  }
  app.replaceChildren(simpleCard('BandWith', '', S.loading));
  offline = false;
  try {
    const [v, extras] = await Promise.all([
      rpc<View | null>('bw_deputy_request_view', { p_token: token }),
      // 253: covered + the booked sub's setlist. A database without it still shows the page.
      rpc<Partial<View> | null>('bw_deputy_request_extras', { p_token: token }).catch(() => null),
    ]);
    view = v ? { ...v, ...(extras ?? {}) } : null;
    polls = [];
    if (view?.event_type === 'rehearsal') {
      // 191: the gig it is for and its songs. A database without them still shows the page.
      const r = await rpc<{ for_title?: string | null; songs?: SetlistSong[] } | null>('bw_deputy_request_rehearsal', { p_token: token }).catch(() => null);
      if (r) view = { ...view, for_title: r.for_title ?? null, setlist: Array.isArray(r.songs) ? r.songs : [] };
    } else if (view?.status === 'available' && !view.closed) {
      // 285: the open polls for this gig's rehearsal.
      polls = await rpc<Poll[]>('bw_deputy_polls', { p_token: token }).catch(() => []);
      if (!Array.isArray(polls)) polls = [];
    }
  } catch {
    view = null;
    offline = true;
  }
  document.title = view ? `${view.event_title || S.kicker} · ${view.band_name}` : `${S.kicker} · BandWith`;
  render();
}

pageLargeText();
void (stopToken === null ? load() : loadStop());
