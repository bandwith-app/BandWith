/**
 * Draws the public page of a gig (/g/<code>) into its card. Every value from
 * the database goes in as text (textContent), never as HTML.
 */
import type { Lang } from '../i18n/langs';
import { GIG_TEXT, gigFileName, gigIcs, gigPlace, gigSummary, gigWhen, googleCalendarUrl, mapsUrl, type GigView } from '../core/publicGig';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

/** The BandWith mark, with its empty top-middle cell as the spot that holds the date. */
function mark(month?: string, day?: string): HTMLElement {
  const m = el('div', 'gig__mark');
  m.setAttribute('aria-hidden', 'true');
  for (const pos of ['a1', 'a2', 'a3', 'b2', 'c1', 'c2', 'c3']) m.appendChild(el('i', `gig__cell gig__cell--${pos}`));
  const spot = el('div', `gig__spot${month ? '' : ' gig__spot--empty'}`);
  if (month && day) {
    spot.appendChild(el('span', 'gig__month', month));
    spot.appendChild(el('span', 'gig__day', day));
  }
  m.appendChild(spot);
  return m;
}

function message(card: HTMLElement, title: string, body: string, retry?: { label: string; run: () => void }) {
  card.appendChild(mark());
  card.appendChild(el('h1', 'gig__title gig__title--note', title));
  card.appendChild(el('p', 'gig__note', body));
  if (retry) {
    const b = el('button', 'btn btn--ghost gig__retry', retry.label);
    b.type = 'button';
    b.addEventListener('click', retry.run);
    card.appendChild(b);
  }
}

export interface GigPageOptions {
  lang: Lang;
  code: string | null;
  /** Reads the gig again (the "Try again" button). */
  retry?: () => void;
}

export function renderGig(card: HTMLElement, view: GigView | null, { lang, code, retry }: GigPageOptions): void {
  const t = GIG_TEXT[lang];
  card.replaceChildren();
  card.dataset.state = view?.state ?? 'loading';
  card.setAttribute('aria-busy', view ? 'false' : 'true');
  document.title = `${t.pageTitle} · BandWith`;

  if (!view) {
    card.appendChild(mark());
    card.appendChild(el('p', 'gig__note', t.loading));
    return;
  }
  const again = retry ? { label: t.retry, run: retry } : undefined;
  if (view.state === 'closed') return message(card, t.closed[0], t.closed[1]);
  if (view.state === 'past') return message(card, t.past[0], view.band ? t.past[1].replace('{band}', view.band) : t.past[2]);
  if (view.state === 'busy') return message(card, t.busy[0], t.busy[1], again);
  if (view.state === 'error') return message(card, t.error[0], t.error[1], again);
  if (view.state === 'unknown' || !code) return message(card, t.unknown[0], t.unknown[1]);

  const gig = view.gig;
  const when = gigWhen(gig, lang);
  document.title = `${gigSummary(gig)} · BandWith`;

  card.appendChild(mark(when.month, when.dayOfMonth));

  const label = el('p', 'gig__label');
  if (gig.band) label.appendChild(el('b', undefined, gig.band));
  if (gig.band && gig.city) label.appendChild(document.createTextNode(' · '));
  if (gig.city) label.appendChild(document.createTextNode(gig.city));
  if (label.childNodes.length) card.appendChild(label);

  card.appendChild(el('h1', 'gig__title', gig.title));

  const date = el('time', 'gig__when', when.time ? `${when.day} · ${when.time}` : when.day);
  date.dateTime = gig.start ? `${gig.date}T${gig.start}` : gig.date;
  card.appendChild(date);
  const place = gigPlace(gig);
  if (place) card.appendChild(el('p', 'gig__where', place));

  const actions = el('div', 'gig__actions');
  const ics = el('a', 'btn btn--lime gig__add', t.addToCalendar);
  ics.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(gigIcs(gig, code))}`;
  ics.download = gigFileName(gig);
  ics.dataset.track = 'gig_add_calendar';
  actions.appendChild(ics);
  const google = el('a', 'btn btn--ghost', t.google);
  google.href = googleCalendarUrl(gig, code);
  google.target = '_blank';
  google.rel = 'noopener';
  actions.appendChild(google);
  card.appendChild(actions);

  const map = mapsUrl(gig);
  if (map) {
    const a = el('a', 'gig__map', t.maps);
    a.href = map;
    a.target = '_blank';
    a.rel = 'noopener';
    card.appendChild(a);
  }
}

/** The line under the card: what BandWith is, in the visitor's language. */
export function renderGigFoot(foot: HTMLElement, lang: Lang): void {
  const t = GIG_TEXT[lang];
  const lead = foot.querySelector<HTMLElement>('[data-gig-foot-lead]');
  const link = foot.querySelector<HTMLElement>('[data-gig-foot-link]');
  if (lead) lead.textContent = t.footLead;
  if (link) link.textContent = t.foot;
}
