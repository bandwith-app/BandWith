/**
 * The public page of a gig (bandwith.fun/g/<code>): what a band shared from
 * the app. The page reads the gig with bw_public_gig(code) (migration 226),
 * which answers only the public fields: title, date, start and end time,
 * venue (when the band shows it), town and band. Everything here is pure.
 */
import type { Lang } from '../i18n/langs';

/** A gig's code: 16 hex characters made by the database. */
export const GIG_CODE = /^[0-9a-f]{16}$/;

/** The code in a page path: /g/<code> or /g/<code>/. */
export function gigCodeOf(pathname: string): string | null {
  const m = /^\/g\/([^/?#]+)\/?$/.exec(pathname);
  return m && GIG_CODE.test(m[1]) ? m[1] : null;
}

export interface PublicGig {
  title: string;
  band: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  start: string | null;
  end: string | null;
  venue: string | null;
  city: string | null;
}

export type GigView =
  | { state: 'public'; gig: PublicGig }
  | { state: 'past'; band: string | null }
  | { state: 'closed' }
  | { state: 'busy' }
  | { state: 'unknown' }
  | { state: 'error' };

const text = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const time = (v: unknown): string | null => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);

/** What the page shows for an answer of bw_public_gig. Anything unexpected reads as "unknown". */
export function gigViewOf(body: unknown): GigView {
  if (!body || typeof body !== 'object') return { state: 'unknown' };
  const b = body as Record<string, unknown>;
  if (b.status === 'busy') return { state: 'busy' };
  if (b.status === 'closed') return { state: 'closed' };
  if (b.status === 'past') return { state: 'past', band: text(b.band) };
  const title = text(b.title);
  if (b.status !== 'public' || !title || typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return { state: 'unknown' };
  return {
    state: 'public',
    gig: { title, band: text(b.band), date: b.date, start: time(b.start_time), end: time(b.end_time), venue: text(b.venue), city: text(b.city) },
  };
}

/** The visitor's language among the site's three; English for anyone else. */
export function gigLang(languages: readonly string[]): Lang {
  for (const l of languages) {
    const two = l.toLowerCase().slice(0, 2);
    if (two === 'it' || two === 'es' || two === 'en') return two;
  }
  return 'en';
}

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const clock = (d: Date) => `${stamp(d)}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
/** A local date; midnight without a time. */
const at = (date: string, hhmm?: string | null) => {
  const [y, m, d] = date.split('-').map(Number);
  const [h = 0, min = 0] = hhmm ? hhmm.split(':').map(Number) : [];
  return new Date(y, m - 1, d, h, min);
};

/**
 * Start and end for a calendar, as local "floating" times: 9 PM at the venue
 * is 9 PM in every visitor's calendar. No start time = an all-day event; no
 * end time = two hours; an end before the start is after midnight.
 */
export function gigTimes(gig: PublicGig): { allDay: boolean; start: string; end: string } {
  if (!gig.start) {
    const day = at(gig.date);
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return { allDay: true, start: stamp(day), end: stamp(next) };
  }
  const start = at(gig.date, gig.start);
  let end = gig.end ? at(gig.date, gig.end) : new Date(start.getTime() + 2 * 3600_000);
  if (end <= start) end = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, end.getHours(), end.getMinutes());
  return { allDay: false, start: clock(start), end: clock(end) };
}

export const gigSummary = (gig: PublicGig) => (gig.band && gig.band.toLowerCase() !== gig.title.toLowerCase() ? `${gig.title} · ${gig.band}` : gig.title);
export const gigPlace = (gig: PublicGig) => [gig.venue, gig.city].filter(Boolean).join(', ');
export const gigUrl = (code: string) => `https://bandwith.fun/g/${code}`;

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545: lines of 75 octets at most, continued with a leading space. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
};

/** The gig as a calendar file (.ics) for Apple Calendar, Outlook and the rest. */
export function gigIcs(gig: PublicGig, code: string, now: Date = new Date()): string {
  const t = gigTimes(gig);
  const place = gigPlace(gig);
  const utc = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BandWith//Public gig//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${code}@bandwith.fun`,
    `DTSTAMP:${utc}`,
    t.allDay ? `DTSTART;VALUE=DATE:${t.start}` : `DTSTART:${t.start}`,
    t.allDay ? `DTEND;VALUE=DATE:${t.end}` : `DTEND:${t.end}`,
    `SUMMARY:${icsText(gigSummary(gig))}`,
    ...(place ? [`LOCATION:${icsText(place)}`] : []),
    `URL:${gigUrl(code)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(gig: PublicGig, code: string): string {
  const t = gigTimes(gig);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: gigSummary(gig), dates: `${t.start}/${t.end}`, details: gigUrl(code) });
  const place = gigPlace(gig);
  if (place) q.set('location', place);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** A map search for the venue; none when the band keeps the venue off. */
export function mapsUrl(gig: PublicGig): string | null {
  if (!gig.venue) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(gigPlace(gig))}`;
}

const INTL: Record<Lang, string> = { en: 'en-US', it: 'it-IT', es: 'es-ES' };

/** The day and the time written for the visitor, and the date for the spot. */
export function gigWhen(gig: PublicGig, lang: Lang): { day: string; time: string | null; month: string; dayOfMonth: string } {
  const d = at(gig.date, gig.start);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return {
    day: cap(d.toLocaleDateString(INTL[lang], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })),
    time: gig.start ? d.toLocaleTimeString(INTL[lang], { hour: 'numeric', minute: '2-digit' }) : null,
    month: d.toLocaleDateString(INTL[lang], { month: 'short' }).replace(/\.$/, '').toUpperCase(),
    dayOfMonth: String(d.getDate()),
  };
}

export const gigFileName = (gig: PublicGig) =>
  `${
    gig.title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'gig'
  }.ics`;

export interface GigText {
  loading: string;
  addToCalendar: string;
  google: string;
  maps: string;
  retry: string;
  closed: [string, string];
  past: [string, string, string];
  busy: [string, string];
  unknown: [string, string];
  error: [string, string];
  footLead: string;
  foot: string;
  pageTitle: string;
}

/** The page's own words. `past[1]` has {band}; `past[2]` is used when the band is not known. */
export const GIG_TEXT: Record<Lang, GigText> = {
  en: {
    loading: 'Loading the gig…',
    addToCalendar: 'Add to calendar',
    google: 'Google Calendar',
    maps: 'Open in Maps',
    retry: 'Try again',
    closed: ['This gig is not public.', 'The band switched this page off. Ask them for the details.'],
    past: ['This gig has already happened.', '{band} has already played this one.', 'The date of this gig has passed.'],
    busy: ['Too many visits right now.', 'Try again in a minute.'],
    unknown: ['We can’t find this gig.', 'Check the link, or ask the band for a new one.'],
    error: ['This page couldn’t load.', 'Check your connection and try again.'],
    footLead: 'Gigs, rehearsals, setlists and money in one app.',
    foot: 'Run your band with BandWith',
    pageTitle: 'A gig on BandWith',
  },
  it: {
    loading: 'Carico il gig…',
    addToCalendar: 'Aggiungi al calendario',
    google: 'Google Calendar',
    maps: 'Apri in Mappe',
    retry: 'Riprova',
    closed: ['Questo gig non è pubblico.', 'La band ha spento questa pagina. Chiedi a loro i dettagli.'],
    past: ['Questo gig c’è già stato.', '{band} ha già suonato questa data.', 'La data di questo gig è passata.'],
    busy: ['Troppe visite in questo momento.', 'Riprova tra un minuto.'],
    unknown: ['Non troviamo questo gig.', 'Controlla il link o chiedine uno nuovo alla band.'],
    error: ['Impossibile caricare la pagina.', 'Controlla la connessione e riprova.'],
    footLead: 'Gig, prove, scalette e conti in un’unica app.',
    foot: 'Gestisci la tua band con BandWith',
    pageTitle: 'Un gig su BandWith',
  },
  es: {
    loading: 'Cargando el concierto…',
    addToCalendar: 'Añadir al calendario',
    google: 'Google Calendar',
    maps: 'Abrir en Mapas',
    retry: 'Reintentar',
    closed: ['Este concierto no es público.', 'La banda ha desactivado esta página. Pídeles los detalles.'],
    past: ['Este concierto ya pasó.', '{band} ya tocó esta fecha.', 'La fecha de este concierto ya pasó.'],
    busy: ['Demasiadas visitas ahora mismo.', 'Inténtalo de nuevo en un minuto.'],
    unknown: ['No encontramos este concierto.', 'Revisa el enlace o pide uno nuevo a la banda.'],
    error: ['No se pudo cargar la página.', 'Revisa tu conexión e inténtalo de nuevo.'],
    footLead: 'Conciertos, ensayos, repertorios y cuentas en una sola app.',
    foot: 'Gestiona tu banda con BandWith',
    pageTitle: 'Un concierto en BandWith',
  },
};
