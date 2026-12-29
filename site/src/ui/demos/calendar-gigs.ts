import { gsap } from 'gsap';
import { clock12 } from '../../core/time';
import { t, th } from '../../i18n/runtime';
import { dayLabel, dayOfMonth, DEMO, longDay, monthDay, monthOf, type DemoScene } from '../../content/demoDates';

/**
 * Try it: create a gig on one page as Leo (admin), then see what reaches
 * each musician. Labels and rules follow the app's New gig
 * (CreateEventModal, DatePicker, FreeHeat) and the Academy articles
 * create-a-gig, gig-lineup-and-fees, free-slots-and-conflicts and
 * answer-a-gig-invitation. The month is the demo gig's (content/demoDates.ts).
 */

export interface Musician { id: string; name: string; ini: string; inst: string; fee: number; you?: boolean }
export const ROSTER: Musician[] = [
  { id: 'leo', name: 'Leo M.', ini: 'LM', inst: 'Bass', fee: 480, you: true },
  { id: 'sara', name: 'Sara', ini: 'SA', inst: 'Vocals', fee: 400 },
  { id: 'nico', name: 'Nico', ini: 'NI', inst: 'Drums', fee: 420 },
  { id: 'tom', name: 'Tom', ini: 'TO', inst: 'Guitar', fee: 420 },
  { id: 'lena', name: 'Lena P.', ini: 'LP', inst: 'Keys', fee: 180 },
];
/** A preset always includes you, then the first people of the roster. */
export const PRESETS: [label: string, n: number][] = [['Solo', 1], ['Duo', 2], ['Trio', 3], ['Full band', ROSTER.length]];
export const presetIds = (n: number) => ROSTER.slice(0, n).map((m) => m.id);

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ALL = ROSTER.map((m) => m.id);
const BAND_BUT_TOM = ALL.filter((id) => id !== 'tom');
export const heat = (free: number, total = ROSTER.length) => (free >= total ? 4 : free / total >= 0.75 ? 3 : free / total >= 0.5 ? 2 : free > 0 ? 1 : 0);

/** The wedding's month (content/demoDates.ts) with the band's other days in it; today is the Tuesday before. */
export function calendarOf(scene: DemoScene) {
  const M = monthOf(scene.gig), W = dayOfMonth(scene.gig), today = W - 4;
  const inMonth = (d: number) => d >= 1 && d <= M.length;
  const mondays = [-5, 2, 9, 16, 23].map((n) => W + n).filter(inMonth);
  const everyone = (ids: string[], what: string) => Object.fromEntries(ids.map((id) => [id, what]));
  /** Band events already on the calendar (they get a dot in the picker). */
  const events: Record<number, ['gig' | 'rehearsal', string]> = {
    ...Object.fromEntries(mondays.map((d) => [d, ['rehearsal', 'Weekly rehearsal']])),
    [W - 6]: ['gig', 'Rooftop Session'], [W - 1]: ['gig', 'Tech Summit Afterparty'], [W + 7]: ['gig', 'Uptown Fest Opening'],
  };
  /** Who is busy on a day, and with what (each musician only ever sees their own). */
  const busy: Record<number, Record<string, string>> = {
    ...Object.fromEntries(mondays.filter((d) => d > today).map((d) => [d, everyone(BAND_BUT_TOM, 'Weekly rehearsal · 7:00 PM')])),
    [W - 3]: { tom: 'Session at Studio 4 · 7:00 PM' },
    [W - 1]: everyone(ALL, 'Tech Summit Afterparty · 9:00 PM'),
    [W]: { lena: 'Piano bar set · 9:00 PM' },
    [W + 4]: { sara: 'Choir concert · 8:00 PM', nico: 'Drum clinic · 6:00 PM' },
    [W + 6]: { sara: 'Choir concert · 8:00 PM' },
    [W + 7]: everyone(ALL, 'Uptown Fest Opening · 9:00 PM'),
  };
  /** Members with nothing else on that day (counts only, from today on). */
  const freeOn = (d: number): number | null => (d < today ? null : ROSTER.length - Object.keys(busy[d] ?? {}).length);
  /** "Apr 9 has a gig — Apr 10 is free." (DatePicker conflict hint). After the month's last day it goes on into the next one. */
  const conflict = (d: number) => {
    const ev = events[d];
    if (!ev) return null;
    let next = d + 1;
    while (events[next]) next++;
    return { text: `${monthDay(M.day(d))} has a ${ev[0]}`, next: next <= M.length ? next : null, nextLabel: monthDay(M.day(next)) };
  };
  return { M, today, events, busy, freeOn, conflict };
}
const { M: MONTH, today: TODAY, events: EVENTS, busy: BUSY, freeOn, conflict } = calendarOf(DEMO);
const label = (d: number) => dayLabel(MONTH.day(d));

type Answer = 'pending' | 'in' | 'out';
type Fold = 'who' | 'needs';
interface S { nudge: boolean; pick: boolean; venue: string | null; open: Fold | null; needs: string[]; picked: string[]; fees: Record<string, number>; tbd: boolean; day: number | null; created: boolean; answers: Record<string, Answer> }
/** Plain text into markup: every character that means something in HTML. */
export const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** What this gig needs, by its kind: a wedding asks for both, as in the app. */
const NEEDS = ['Rider & stage', 'Contract'];
const initial = (): S => ({ nudge: false, pick: true, venue: null, open: null, needs: [...NEEDS], picked: presetIds(ROSTER.length), fees: Object.fromEntries(ROSTER.map((m) => [m.id, m.fee])), tbd: false, day: null, created: false, answers: {} });

const TITLE = 'Hudson Valley Wedding';
/** Extra band fee / services on top of the musicians' fees: Full band $1,900 + $500 = band fee $2,400. */
const EXTRA = 500;
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
const VENUE = 'Glenwood Manor';
const ADDRESS = '14 Orchard Rd, Rhinebeck, NY';
/** Who plays in words, as the app says it (lib/lineupWords.ts). */
export const lineupWords = (n: number, total = ROSTER.length) => {
  const people = `${n} musician${n === 1 ? '' : 's'}`;
  const kind = n === 1 ? 'Solo' : n === 2 ? 'Duo' : n === 3 ? 'Trio' : n >= total ? 'Full band' : '';
  return n === 0 ? 'Nobody yet' : kind ? `${kind} · ${people}` : people;
};

export function initCalendarGigsDemo(root: HTMLElement | null, reduce: boolean) {
  if (!root) return;
  const phone = root.querySelector<HTMLElement>('[data-cg-phone]');
  const log = root.querySelector<HTMLElement>('[data-cg-log]');
  const note = root.querySelector<HTMLElement>('[data-cg-note]');
  const cards = new Map(Array.from(root.querySelectorAll<HTMLElement>('[data-cg-member]')).map((el) => [el.dataset.cgMember!, el.querySelector<HTMLElement>('.cgm')!]));
  if (!phone) return;
  root.classList.add('is-live');
  let s = initial();
  let minute = 0;

  const say = (msg: string) => {
    if (!log) return;
    const li = document.createElement('li');
    const at = 10 * 60 + 12 + minute++;
    li.innerHTML = `<time>${clock12(at)}</time><span>${msg}</span>`;
    log.prepend(li);
    while (log.children.length > 4) log.lastElementChild?.remove();
    if (!reduce) gsap.fromTo(li, { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.4 });
  };
  const lineup = () => ROSTER.filter((m) => s.picked.includes(m.id));
  const total = () => (s.tbd ? 0 : lineup().reduce((a, m) => a + (s.fees[m.id] || 0), 0));
  const bandFee = () => total() + EXTRA;
  const presetOn = (n: number) => s.picked.length === n && presetIds(n).every((id) => s.picked.includes(id));

  /* ── Leo's phone ─────────────────────────────────────────────── */
  const row = (label: string, body: string, side = '') => `<div class="cgf"><p class="cgf__l"><span>${label}</span>${side}</p>${body}</div>`;
  const val = (text: string, skip = false) => `<p class="cgf__v"${skip ? ' data-i18n-skip' : ''}>${text}</p>`;
  // Its three texts are units of their own: translated here, not as one sentence.
  const fold = (id: Fold, label: string, value: string, side: string, body: string) => {
    const open = s.open === id;
    return `<div class="cgf cgf--fold${open ? ' is-open' : ''}"><button type="button" class="cgf__b" data-k="o-${id}" data-act="fold" data-f="${id}" aria-expanded="${open}"><span class="cgf__l" data-i18n-skip>${t(label)}</span><span class="cgf__v" data-i18n-skip>${t(value)}</span>${side ? `<span class="cgf__s" data-cg-total data-i18n-skip>${t(side)}</span>` : ''}<i class="cgf__c" aria-hidden="true"></i></button>${open ? `<div class="cgf__in">${body}</div>` : ''}</div>`;
  };

  const dayCell = (d: number) => {
    const free = freeOn(d);
    const ev = EVENTS[d];
    const sel = s.day === d;
    const tab = (s.day ?? TODAY) === d ? 0 : -1;
    const said = `${longDay(MONTH.day(d))}${ev ? `, has a ${ev[0]}` : ''}${free != null ? `, ${free} of ${ROSTER.length} free` : ''}`;
    return `<button type="button" class="cgd${sel ? ' is-sel' : ''}${d === TODAY ? ' is-today' : ''}${d < TODAY ? ' is-past' : ''}" data-heat="${free != null ? heat(free) : ''}" data-day="${d}" data-k="d${d}" data-act="day" tabindex="${tab}" aria-pressed="${sel}" aria-label="${said}"${d === TODAY ? ' aria-current="date"' : ''}>` +
      `<span>${d}</span>${free != null ? `<small aria-hidden="true">${free}/${ROSTER.length}</small>` : ''}${ev ? `<i class="cgd__dot" data-kind="${ev[0]}" aria-hidden="true"></i>` : ''}</button>`;
  };
  const monthGrid = (cell: (d: number) => string) => {
    const pad = (n: number, from: number) => Array.from({ length: n }, (_, i) => `<span class="cgd cgd--out" aria-hidden="true">${from + i}</span>`).join('');
    return `<div class="cgm__wd" aria-hidden="true">${WD.map((w) => `<span>${w[0]}</span>`).join('')}</div>` +
      `<div class="cgm__grid">${pad(MONTH.before, MONTH.last - MONTH.before + 1)}${Array.from({ length: MONTH.length }, (_, i) => cell(i + 1)).join('')}${pad(MONTH.after, 1)}</div>`;
  };

  const dateRow = () => {
    const free = s.day ? freeOn(s.day) : null;
    const c = s.day ? conflict(s.day) : null;
    const status = free == null ? '' : `<p class="cgp__free" data-heat="${heat(free)}" role="status"><i aria-hidden="true"></i>${free >= ROSTER.length ? `${free} of ${ROSTER.length} free · no conflicts` : `${free} of ${ROSTER.length} free`}</p>`;
    const warn = c ? `<p class="cgp__warn" role="status"><svg class="ico" aria-hidden="true"><use href="#i-zap"/></svg><span data-i18n-skip>${th(`${c.text}${c.next ? ` — <button type="button" data-k="nf" data-act="day" data-day="${c.next}">${c.nextLabel}</button> is free.` : ` — ${c.nextLabel} is free.`}`)}</span></p>` : '';
    const month = `<div class="cgm cgm--pick" role="group" aria-label="${MONTH.name}, pick a day"><p class="cgm__h" data-month>${MONTH.name}</p>${monthGrid(dayCell)}` +
      `<p class="cgm__leg"><span>Free in band calendars · ${ROSTER.length} members</span><span class="cgm__scale" aria-hidden="true">${[0, 1, 2, 3, 4].map((l) => `<i data-heat="${l}"></i>`).join('')}</span></p></div>`;
    const picked = s.day ? `<button type="button" class="cgf__v cgf__pick" data-k="date" data-act="date" aria-expanded="${s.pick}">${label(s.day)}</button>` : '';
    return row('Date', picked + (s.pick ? month : '') + status + warn);
  };

  const placeRow = () =>
    row('Place', s.venue === VENUE
      ? `<button type="button" class="cgf__v cgf__pick" data-k="place" data-act="place" data-v="">${VENUE}</button><p class="cgf__sub" data-i18n-skip>${ADDRESS}</p>`
      : `<div class="cgp__pre" role="group" aria-label="Recent venues"><button type="button" data-k="v-0" data-act="place" data-v="${VENUE}" aria-pressed="false">${VENUE}</button></div>`);

  const whoFold = () => {
    const rows = ROSTER.map((m) => {
      const on = s.picked.includes(m.id);
      return `<li class="cgr${on ? ' is-on' : ''}"><button type="button" class="cgr__tick" role="checkbox" aria-checked="${on}" data-k="t-${m.id}" data-act="tick" data-m="${m.id}" aria-label="${m.name}${m.you ? ' (you)' : ''}"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg></button>` +
        `<span class="cgr__av" aria-hidden="true">${m.ini}</span><span class="cgr__n"><b>${m.name}</b><em>${m.you ? `You · ${m.inst}` : m.inst}</em></span>` +
        (on && !s.tbd ? `<label class="cgr__fee"><span aria-hidden="true">$</span><input data-k="f-${m.id}" data-fee="${m.id}" inputmode="numeric" maxlength="5" value="${s.fees[m.id] || ''}" aria-label="Fee for ${m.name}" /></label>` : '') +
        `</li>`;
    }).join('');
    return fold('who', 'Who plays', lineupWords(s.picked.length), s.tbd ? 'Fee TBD' : usd(bandFee()),
      `<p class="cgp__lbl">Who’s playing</p><div class="cgp__pre" role="group" aria-label="Who’s playing">${PRESETS.map(([l, n]) => `<button type="button" data-k="p-${n}" data-act="preset" data-i="${n}" aria-pressed="${presetOn(n)}">${l}</button>`).join('')}</div>` +
      `<ul class="cgp__roster">${rows}</ul>` +
      `<div class="cgp__pre"><button type="button" data-k="tbd" data-act="tbd" aria-pressed="${s.tbd}">Fee to be discussed (TBD)</button></div>` +
      (s.tbd ? '' : `<p class="cgp__extra"><span>Extra band fee / services</span><b>${usd(EXTRA)}</b></p>`));
  };

  const needsFold = () => {
    const kept = NEEDS.filter((n) => s.needs.includes(n));
    return fold('needs', 'What this gig needs', kept.length ? esc(kept.join(', ')) : 'No rider, no contract', '',
      `<div class="cgp__pre" role="group" aria-label="What does this gig need?">${NEEDS.map((n, i) => `<button type="button" data-k="n-${i}" data-act="need" data-i="${i}" aria-pressed="${s.needs.includes(n)}">${esc(n)}</button>`).join('')}</div>` +
      `<p class="cgp__hint">The rider tells the venue what you need on stage. Your next gig of this kind starts the same way.</p>`);
  };

  /** One page, as in the app: the day, the times, the place, the name, who plays; the rest waits below. */
  const page = () =>
    `<p class="cgp__h">New gig</p>` +
    `<div class="cgp__form">${dateRow()}` +
    `<div class="cgf cgf--two"><div><p class="cgf__l"><span>Starts</span></p>${val('8:30 PM')}</div><div><p class="cgf__l"><span>Ends</span></p>${val('12:30 AM')}</div></div>` +
    placeRow() + row('Name', val(TITLE)) + whoFold() + `</div>` +
    `<p class="cgp__lbl">Add only if you need it</p>` +
    `<div class="cgp__form cgp__form--more">${row('Client', val('Emma Parker', true))}${row('Kind of gig', val('Wedding'))}${row('Load-in and soundcheck', val('Load-in 3:00 PM · Soundcheck 4:30 PM'))}${needsFold()}</div>`;

  const done = () => {
    const d = s.day!;
    const cell = (x: number) => {
      const ev = x === d ? 'gig' : EVENTS[x]?.[0];
      return `<span class="cgd cgd--cal${x === TODAY ? ' is-today' : ''}${x === d ? ' is-new' : ''}"${ev ? ` data-kind="${ev}"` : ''}>${x}</span>`;
    };
    const team = lineup().filter((m) => (m.you ? 'in' : s.answers[m.id]) !== 'out');
    const yes = team.filter((m) => m.you || s.answers[m.id] === 'in').length;
    return `<p class="cgp__kick"><span class="cgp__dot cgp__dot--pink"></span>Velvet Static</p><p class="cgp__h cgp__h--cal">Calendar</p>` +
      `<div class="cgm" aria-label="${MONTH.name}: ${label(d)} is now a gig" role="img"><p class="cgm__h" data-month>${MONTH.name}</p>${monthGrid(cell)}` +
      `<p class="cgm__leg cgm__leg--kinds"><span data-kind="gig">gig</span><span data-kind="rehearsal">rehearsal</span></p></div>` +
      `<div class="cgp__card"><p class="cgp__kick"><span class="cgp__dot"></span>Gig · Confirmed</p><p class="cgp__title">${TITLE}</p><p class="cgp__meta">${label(d)} · 8:30 PM · ${s.venue ?? 'Venue TBD'}</p>` +
      `<p class="cgp__meters"><span><em>Lineup</em>${yes} of ${team.length} confirmed</span><span><em>Fee</em>${s.tbd ? 'To be discussed' : usd(bandFee())}</span></p></div>`;
  };

  /** What is still missing, never in the way: only the day is needed. */
  const missing = () => {
    if (s.day == null) return `<p class="cgp__miss${s.nudge ? ' is-on' : ''}"${s.nudge ? ' role="alert"' : ''}>Pick the day to create the gig. The rest can wait.</p>`;
    if (!s.venue && !s.picked.length) return `<p class="cgp__miss">Still missing: the place and who plays. You can add them later.</p>`;
    if (!s.venue) return `<p class="cgp__miss">Still missing: the place. You can add it later.</p>`;
    if (!s.picked.length) return `<p class="cgp__miss">Still missing: who plays. You can add them later.</p>`;
    return '';
  };
  const foot = () => (s.created ? '' : `<div class="cgp__foot">${missing()}<button type="button" class="cgp__b cgp__b--go" data-k="create" data-act="create">Create gig</button></div>`);

  /* ── The musicians' phones ───────────────────────────────────── */
  const memberHtml = (m: Musician) => {
    if (!s.created) return `<p class="cgm__wait"><svg class="ico" aria-hidden="true"><use href="#i-bell"/></svg>No notification yet</p>`;
    if (!s.picked.includes(m.id)) return `<p class="cgm__wait">Not on this gig · nothing sent</p>`;
    const d = s.day!;
    const a = s.answers[m.id] ?? 'pending';
    const fee = s.fees[m.id] || 0;
    const clash = BUSY[d]?.[m.id];
    const feeRow = s.tbd ? `<p class="cgi__kv"><span>Fee</span><b>to be discussed</b></p>` : fee > 0 ? `<p class="cgi__kv"><span>Your fee</span><b class="cgi__fee">${usd(fee)}</b></p>` : '';
    const answer = a === 'pending'
      ? `<div class="cgi__acts"><button type="button" class="cgi__b cgi__b--yes" data-k="a-${m.id}" data-act="accept" data-m="${m.id}">Going</button><button type="button" class="cgi__b" data-k="x-${m.id}" data-act="decline" data-m="${m.id}">Can’t make it</button></div>`
      : `<p class="cgi__done" data-a="${a}">${a === 'in' ? 'You’re confirmed' : 'Declined'}</p>`;
    return `<div class="cgi"><p class="cgi__tag"><span class="cgp__dot"></span>Gig invitation</p><p class="cgi__t">${TITLE}</p>` +
      `<p class="cgi__kv"><span>Date</span><b>${label(d)}</b></p><p class="cgi__kv"><span>Timings</span><b>Load-in 3:00 PM · Show 8:30 PM</b></p><p class="cgi__kv"><span>Venue</span><b>${s.venue ?? 'Venue TBD'}</b></p>${feeRow}` +
      `<p class="cgi__clash${clash ? ' is-on' : ''}">${clash ? `<b>Schedule conflict</b>${clash}` : 'No schedule conflicts in your calendar'}</p>${answer}</div>`;
  };

  const render = (anim?: 'fresh' | 'create') => {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.k;
    const body = s.created ? done() : page();
    phone.innerHTML = `<div class="cgp__screen"><div class="cgp__body">${body}</div>${foot()}</div>`;
    ROSTER.filter((m) => !m.you).forEach((m) => { const c = cards.get(m.id); if (c) { c.innerHTML = memberHtml(m); c.classList.toggle('is-in', s.created && s.picked.includes(m.id)); } });
    root.classList.toggle('is-created', s.created);
    if (note) note.textContent = s.created
      ? 'Each invitation carries only that musician’s own fee, or to be discussed. Accept or decline on their phones.'
      : s.pick ? 'Every day counts the members with nothing else on it, in any of their calendars: counts only, never who or why.' : '';
    if (focusKey) root.querySelector<HTMLElement>(`[data-k="${focusKey}"]:not([disabled])`)?.focus({ preventScroll: true });
    if (reduce || !anim) return;
    if (anim === 'fresh') gsap.fromTo(phone.querySelector('.cgp__body'), { autoAlpha: 0, x: 18 }, { autoAlpha: 1, x: 0, duration: 0.45, ease: 'power3.out' });
    if (anim === 'create') {
      gsap.fromTo(phone.querySelector('.is-new'), { scale: 0.4 }, { scale: 1, duration: 0.6, ease: 'back.out(2.4)', delay: 0.2 });
      gsap.fromTo(Array.from(root.querySelectorAll('.cg__m.is-in .cgi')), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.09, delay: 0.35, ease: 'power3.out' });
    }
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    const id = b.dataset.m ?? '';
    const m = ROSTER.find((x) => x.id === id);
    switch (b.dataset.act) {
      case 'date': s = { ...s, pick: !s.pick }; break;
      case 'place': s = { ...s, venue: b.dataset.v || null }; break;
      case 'fold': { const f = b.dataset.f as Fold; s = { ...s, open: s.open === f ? null : f }; break; }
      case 'preset': {
        const n = Number(b.dataset.i);
        s = { ...s, picked: presetIds(n) };
        say(`Lineup <b>${PRESETS.find((p) => p[1] === n)![0]}</b> · ${lineup().map((x) => x.name).join(', ')}`);
        break;
      }
      case 'need': { const n = NEEDS[Number(b.dataset.i)]; s = { ...s, needs: NEEDS.filter((x) => (x === n) !== s.needs.includes(x)) }; break; }
      case 'tick': s = { ...s, picked: s.picked.includes(id) ? s.picked.filter((x) => x !== id) : ROSTER.map((x) => x.id).filter((x) => x === id || s.picked.includes(x)) }; break;
      case 'tbd':
        s = { ...s, tbd: !s.tbd };
        say(s.tbd ? 'Fee to be discussed · the date is confirmed now, the money later' : `Fees back on · ${usd(bandFee())}`);
        break;
      case 'day': {
        const d = Number(b.dataset.day);
        s = { ...s, day: d, pick: false, nudge: false };
        const c = conflict(d);
        const free = freeOn(d);
        say(c ? `${c.text} · pick ${c.nextLabel} instead` : free == null ? `<b>${label(d)}</b> · in the past` : `<b>${label(d)}</b> · ${free} of ${ROSTER.length} free`);
        render();
        phone.querySelector<HTMLElement>('[data-act="date"]')?.focus({ preventScroll: true });
        return;
      }
      case 'create': {
        // Without a day it asks for the day, and opens the month: never a dead button.
        if (s.day == null) {
          s = { ...s, nudge: true, pick: true };
          render();
          phone.querySelector<HTMLElement>('.cgd.is-today')?.focus();
          return;
        }
        s = { ...s, created: true };
        const others = lineup().filter((x) => !x.you).length;
        say(`Gig created · <b>${label(s.day!)}</b> on everyone’s calendar`);
        if (others) say(`Inbox · “${TITLE}” is pending. Waiting for ${others} member${others > 1 ? 's' : ''} to confirm.`);
        render('create');
        return;
      }
      case 'accept': case 'decline': {
        const yes = b.dataset.act === 'accept';
        s = { ...s, answers: { ...s.answers, [id]: yes ? 'in' : 'out' } };
        say(yes ? `Gig confirmed by ${m?.name} · Leo is told` : `${m?.name} dropped out · every admin hears a replacement is needed`);
        render();
        cards.get(id)?.querySelector<HTMLElement>('.cgi__done')?.setAttribute('tabindex', '-1');
        return;
      }
    }
    render();
  });

  // Fees are typed in place: no re-render, so the caret stays.
  root.addEventListener('input', (e) => {
    const inp = e.target as HTMLInputElement;
    if (!inp.dataset.fee) return;
    inp.value = inp.value.replace(/\D/g, '').slice(0, 5);
    s = { ...s, fees: { ...s.fees, [inp.dataset.fee]: Number(inp.value) || 0 } };
    const sum = root.querySelector('[data-cg-total]');
    if (sum) sum.textContent = t(usd(bandFee()));
  });

  // Arrow keys move through the days of the month (one tab stop).
  root.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    if (!el.matches('button.cgd[data-day]')) return;
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    const d = Math.min(MONTH.length, Math.max(1, Number(el.dataset.day) + step));
    const next = phone.querySelector<HTMLElement>(`button.cgd[data-day="${d}"]`);
    if (!next) return;
    phone.querySelectorAll<HTMLElement>('button.cgd').forEach((x) => (x.tabIndex = -1));
    next.tabIndex = 0;
    next.focus();
  });

  root.querySelector('[data-cg-reset]')?.addEventListener('click', () => {
    s = initial();
    minute = 0;
    if (log) log.innerHTML = '';
    render('fresh');
    say('New gig');
  });

  render();
  say('New gig');
}
