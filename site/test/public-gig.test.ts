/**
 * /g/<code>: the public page of a gig shared from the app.
 *
 * - it shows only what bw_public_gig answers (226): title, date, times, venue, town, band;
 * - every value goes in as text, never as HTML;
 * - "Add to calendar" is a calendar file made in the browser, at the venue's local time;
 * - one page serves every code, and it is never indexed.
 */
import { describe, test, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { GIG_TEXT, gigCodeOf, gigIcs, gigLang, gigTimes, gigViewOf, gigWhen, googleCalendarUrl, mapsUrl, type PublicGig } from '../src/core/publicGig';
import { renderGig } from '../src/ui/gigPage';
import { GIG_PAGE, INDEXED, hostingConfig, sitemapXml } from '../tools/seo';
import { englishPage } from '../tools/pages';
import { finalizePage } from '../tools/i18n';

const CODE = '0123456789abcdef';
const answer = { status: 'public', title: 'Rooftop Session', band: 'Velvet Static', date: '2026-12-12', start_time: '21:00', end_time: '23:30', venue: 'Aurora Rooftop', city: 'Brooklyn' };
const gig = (over: Partial<PublicGig> = {}): PublicGig => ({ title: 'Rooftop Session', band: 'Velvet Static', date: '2026-12-12', start: '21:00', end: '23:30', venue: 'Aurora Rooftop', city: 'Brooklyn', ...over });

describe('the code in the link', () => {
  test('16 hex characters after /g/', () => {
    expect(gigCodeOf(`/g/${CODE}`)).toBe(CODE);
    expect(gigCodeOf(`/g/${CODE}/`)).toBe(CODE);
  });
  test.each(['/g/', '/g/rooftop-session', `/g/${CODE.toUpperCase()}`, `/g/${CODE}0`, `/g/${CODE}/more`, '/g/index.html', `/it/g/${CODE}`])('%s is not a gig', (p) => {
    expect(gigCodeOf(p)).toBeNull();
  });
});

describe('what the page makes of the answer', () => {
  test('a public gig', () => {
    expect(gigViewOf(answer)).toEqual({ state: 'public', gig: gig() });
  });
  test('no end time, no venue', () => {
    expect(gigViewOf({ ...answer, end_time: null, venue: null })).toEqual({ state: 'public', gig: gig({ end: null, venue: null }) });
  });
  test('closed, past, busy', () => {
    expect(gigViewOf({ status: 'closed' })).toEqual({ state: 'closed' });
    expect(gigViewOf({ status: 'past', band: 'Velvet Static' })).toEqual({ state: 'past', band: 'Velvet Static' });
    expect(gigViewOf({ status: 'busy' })).toEqual({ state: 'busy' });
  });
  test.each([null, 'public', [], {}, { status: 'public' }, { ...answer, title: '' }, { ...answer, date: '12/12/2026' }, { ...answer, status: 'draft' }])('anything else is an unknown gig: %j', (body) => {
    expect(gigViewOf(body)).toEqual({ state: 'unknown' });
  });
  test('a field the page does not know is dropped', () => {
    const view = gigViewOf({ ...answer, fee: 1800, notes: 'Parking in the back', client_name: 'Aurora Events' });
    expect(JSON.stringify(view)).not.toMatch(/1800|Parking|Aurora Events/);
  });
  test('a start time that is not a time is no time', () => {
    expect(gigViewOf({ ...answer, start_time: '25:99', end_time: '<b>' })).toEqual({ state: 'public', gig: gig({ start: null, end: null }) });
  });
});

describe('add to calendar', () => {
  test('the venue’s local time, as written: 9 PM is 9 PM in any calendar', () => {
    expect(gigTimes(gig())).toEqual({ allDay: false, start: '20261212T210000', end: '20261212T233000' });
  });
  test('no end time: two hours', () => {
    expect(gigTimes(gig({ end: null }))).toEqual({ allDay: false, start: '20261212T210000', end: '20261212T230000' });
  });
  test('an end after midnight is the next day', () => {
    expect(gigTimes(gig({ end: '01:00' })).end).toBe('20261213T010000');
    expect(gigTimes(gig({ date: '2026-12-31', start: '22:00', end: '02:00' })).end).toBe('20270101T020000');
  });
  test('no start time: the whole day', () => {
    expect(gigTimes(gig({ start: null, end: null }))).toEqual({ allDay: true, start: '20261212', end: '20261213' });
  });

  test('the calendar file', () => {
    const ics = gigIcs(gig(), CODE, new Date(Date.UTC(2026, 11, 6, 22, 30, 5)));
    const lines = ics.split('\r\n');
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines).toContain(`UID:${CODE}@bandwith.fun`);
    expect(lines).toContain('DTSTAMP:20261206T223005Z');
    expect(lines).toContain('DTSTART:20261212T210000');
    expect(lines).toContain('DTEND:20261212T233000');
    expect(lines).toContain('SUMMARY:Rooftop Session · Velvet Static');
    expect(lines).toContain('LOCATION:Aurora Rooftop\\, Brooklyn');
    expect(lines).toContain(`URL:https://bandwith.fun/g/${CODE}`);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    // No time zone on purpose, and nothing but the public fields.
    expect(ics).not.toMatch(/TZID|DESCRIPTION|ATTENDEE|ORGANIZER/);
  });
  test('an all-day gig, a title with commas, and long lines folded at 75 bytes', () => {
    const ics = gigIcs(gig({ start: null, end: null, title: 'Soul, funk; and more — the long night of the Velvet Static winter tour, part two', venue: null }), CODE);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261212');
    expect(ics).toContain('DTEND;VALUE=DATE:20261213');
    expect(ics.replace(/\r\n /g, '')).toContain('SUMMARY:Soul\\, funk\; and more — the long night of the Velvet Static winter tour\\, part two · Velvet Static');
    expect(ics).toContain('LOCATION:Brooklyn');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  test('Google Calendar', () => {
    const url = new URL(googleCalendarUrl(gig(), CODE));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('text')).toBe('Rooftop Session · Velvet Static');
    expect(url.searchParams.get('dates')).toBe('20261212T210000/20261212T233000');
    expect(url.searchParams.get('location')).toBe('Aurora Rooftop, Brooklyn');
    expect(url.searchParams.get('details')).toBe(`https://bandwith.fun/g/${CODE}`);
  });
  test('a map only when the band shows the venue', () => {
    expect(mapsUrl(gig())).toBe('https://www.google.com/maps/search/?api=1&query=Aurora%20Rooftop%2C%20Brooklyn');
    expect(mapsUrl(gig({ venue: null }))).toBeNull();
  });
});

describe('the visitor’s language', () => {
  test('Italian, Spanish or English; English for anyone else', () => {
    expect(gigLang(['it-IT', 'en'])).toBe('it');
    expect(gigLang(['es-419'])).toBe('es');
    expect(gigLang(['de-DE', 'fr'])).toBe('en');
    expect(gigLang(['de-DE', 'it'])).toBe('it');
    expect(gigLang([])).toBe('en');
  });
  test('the day and the time are written for them', () => {
    expect(gigWhen(gig(), 'en')).toMatchObject({ day: 'Saturday, December 12, 2026', month: 'DEC', dayOfMonth: '12' });
    expect(gigWhen(gig(), 'en').time?.replace(/ /g, ' ')).toBe('9:00 PM');
    expect(gigWhen(gig(), 'it')).toMatchObject({ day: 'Sabato 12 dicembre 2026', time: '21:00', month: 'DIC' });
    expect(gigWhen(gig({ start: null }), 'es').time).toBeNull();
  });
  test('the three languages have the same texts', () => {
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(GIG_TEXT.it)).toEqual(keys(GIG_TEXT.en));
    expect(keys(GIG_TEXT.es)).toEqual(keys(GIG_TEXT.en));
    for (const l of ['it', 'es'] as const) expect(GIG_TEXT[l].past[1]).toContain('{band}');
  });
});

describe('the page', () => {
  let card: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<section data-gig></section>';
    card = document.querySelector<HTMLElement>('[data-gig]')!;
  });

  test('a public gig: date in the spot, band, title, when, where, and the calendar buttons', () => {
    renderGig(card, gigViewOf(answer), { lang: 'en', code: CODE });
    expect(card.dataset.state).toBe('public');
    expect(card.querySelector('.gig__month')?.textContent).toBe('DEC');
    expect(card.querySelector('.gig__day')?.textContent).toBe('12');
    expect(card.querySelector('.gig__label')?.textContent).toBe('Velvet Static · Brooklyn');
    expect(card.querySelector('h1')?.textContent).toBe('Rooftop Session');
    expect(card.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-12T21:00');
    expect(card.querySelector('.gig__where')?.textContent).toBe('Aurora Rooftop, Brooklyn');
    const add = card.querySelector<HTMLAnchorElement>('.gig__add')!;
    expect(add.textContent).toBe('Add to calendar');
    expect(add.download).toBe('rooftop-session.ics');
    expect(decodeURIComponent(add.href)).toContain('DTSTART:20261212T210000');
    const links = [...card.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')];
    expect(links.map((a) => a.textContent)).toEqual(['Google Calendar', 'Open in Maps']);
    for (const a of links) expect(a.rel).toBe('noopener');
    expect(document.title).toBe('Rooftop Session · Velvet Static · BandWith');
  });

  test('the venue hidden: the town only, and no map', () => {
    renderGig(card, gigViewOf({ ...answer, venue: null }), { lang: 'en', code: CODE });
    expect(card.querySelector('.gig__where')?.textContent).toBe('Brooklyn');
    expect(card.querySelector('.gig__map')).toBeNull();
  });

  test('in Italian', () => {
    renderGig(card, gigViewOf(answer), { lang: 'it', code: CODE });
    expect(card.querySelector('.gig__add')?.textContent).toBe('Aggiungi al calendario');
    expect(card.querySelector('time')?.textContent).toBe('Sabato 12 dicembre 2026 · 21:00');
  });

  test('a title written as HTML stays text', () => {
    renderGig(card, gigViewOf({ ...answer, title: '<img src=x onerror=alert(1)>', band: '<script>alert(1)</script>' }), { lang: 'en', code: CODE });
    expect(card.querySelector('img, script')).toBeNull();
    expect(card.querySelector('h1')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  test.each([
    ['closed', { status: 'closed' }, 'This gig is not public.'],
    ['past', { status: 'past', band: 'Velvet Static' }, 'This gig has already happened.'],
    ['unknown', null, 'We can’t find this gig.'],
  ])('%s: a line that says so, and nothing to add to a calendar', (state, body, title) => {
    renderGig(card, gigViewOf(body), { lang: 'en', code: CODE });
    expect(card.dataset.state).toBe(state);
    expect(card.querySelector('h1')?.textContent).toBe(title);
    expect(card.querySelector('a')).toBeNull();
  });
  test('past: the band is named', () => {
    renderGig(card, gigViewOf({ status: 'past', band: 'Velvet Static' }), { lang: 'en', code: CODE });
    expect(card.querySelector('.gig__note')?.textContent).toBe('Velvet Static has already played this one.');
  });
  test('busy and offline offer "Try again"', () => {
    let tries = 0;
    renderGig(card, { state: 'busy' }, { lang: 'en', code: CODE, retry: () => tries++ });
    card.querySelector<HTMLButtonElement>('button')!.click();
    expect(tries).toBe(1);
    renderGig(card, { state: 'error' }, { lang: 'es', code: CODE, retry: () => tries++ });
    expect(card.querySelector('button')?.textContent).toBe('Reintentar');
  });
  test('a link without a valid code is an unknown gig, whatever came back', () => {
    renderGig(card, gigViewOf(answer), { lang: 'en', code: null });
    expect(card.querySelector('h1')?.textContent).toBe('We can’t find this gig.');
  });
  test('while it loads the card says so', () => {
    renderGig(card, null, { lang: 'en', code: CODE });
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.textContent).toBe('Loading the gig…');
  });
});

describe('one page for every code, never indexed', () => {
  const doc = new JSDOM(finalizePage(englishPage(GIG_PAGE), GIG_PAGE, 'en')).window.document;

  test('noindex, no canonical, no language copies, no schema', () => {
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
    expect(doc.querySelector('link[rel="canonical"]')).toBeNull();
    expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0);
    expect(doc.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(doc.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe('no-referrer');
  });
  test('out of the sitemap and of the indexed pages', () => {
    expect(INDEXED).not.toContain(GIG_PAGE);
    expect(sitemapXml()).not.toContain('/g/');
  });
  test('the host serves it for /g/<code> and tells crawlers to stay out', () => {
    const cfg = hostingConfig();
    expect(cfg.rewrites).toEqual([{ source: '/g/:code', destination: '/g/index.html' }]);
    const head = cfg.headers.find((h) => h.source === '/g/(.*)');
    expect(head?.headers).toEqual(expect.arrayContaining([{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Referrer-Policy', value: 'no-referrer' }]));
  });
  test('the page links home with the share campaign, and to nothing else', () => {
    const hrefs = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(new Set(hrefs)).toEqual(new Set(['/?utm_source=share&utm_medium=gig_page&utm_campaign=gig']));
  });
});
