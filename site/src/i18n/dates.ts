/**
 * Days as the app writes them: "Tue, Dec 8" in English, "mar 8 dic" in
 * Italian and Spanish (Intl's short weekday and month, without the comma
 * Spanish puts after the weekday). The English label is what the site's
 * copy and scripts write; the translator turns it into the page's language
 * ({d} in the dictionaries, see translate.ts), so a day can change without
 * a dictionary key for it.
 */
import { INTL_LOCALE, type Lang } from './langs';

const EN_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EN_MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The four ways the examples write a day, and their place in a dictionary key (translate.ts):
 * {d} "Sat, Dec 5", {dl} "Saturday, December 5", {md} "Dec 5", {mo} "December" (a month on its own, as a heading).
 */
export type DaySlot = 'd' | 'dl' | 'md' | 'mo';
export const DAY_SLOTS: DaySlot[] = ['d', 'dl', 'md', 'mo'];
/** Each of them in English, as a regular expression source (no groups). */
export const EN_DAY_SRC: Record<DaySlot, string> = {
  d: `(?:${EN_WEEKDAYS.join('|')}), (?:${EN_MONTHS.join('|')}) \\d{1,2}`,
  dl: `(?:${EN_WEEKDAYS_LONG.join('|')}), (?:${EN_MONTHS_LONG.join('|')}) \\d{1,2}`,
  md: `(?:${EN_MONTHS.join('|')}) \\d{1,2}`,
  mo: `(?:${EN_MONTHS_LONG.join('|')})`,
};
const EN_DAY_RE = new RegExp(`^(?:(${EN_WEEKDAYS.join('|')}), )?(${EN_MONTHS.join('|')}) (\\d{1,2})$`);
const EN_LONG_RE = new RegExp(`^(${EN_WEEKDAYS_LONG.join('|')}), (${EN_MONTHS_LONG.join('|')}) (\\d{1,2})$`);

type Names = { wd: string[]; mo: string[]; wdLong: string[]; moLong: string[] };
const names = new Map<Lang, Names>();
function namesOf(lang: Lang) {
  let n = names.get(lang);
  if (!n) {
    const clean = (s: string) => s.replace(/[.,]/g, '').trim();
    const wdFmt = new Intl.DateTimeFormat(INTL_LOCALE[lang], { weekday: 'short', timeZone: 'UTC' });
    const moFmt = new Intl.DateTimeFormat(INTL_LOCALE[lang], { month: 'short', timeZone: 'UTC' });
    const wdLong = new Intl.DateTimeFormat(INTL_LOCALE[lang], { weekday: 'long', timeZone: 'UTC' });
    const moLong = new Intl.DateTimeFormat(INTL_LOCALE[lang], { month: 'long', timeZone: 'UTC' });
    // Nov 1, 2026 is a Sunday.
    n = {
      wd: [0, 1, 2, 3, 4, 5, 6].map((i) => clean(wdFmt.format(Date.UTC(2026, 10, 1 + i)))),
      mo: EN_MONTHS.map((_, i) => clean(moFmt.format(Date.UTC(2026, i, 1)))),
      wdLong: [0, 1, 2, 3, 4, 5, 6].map((i) => wdLong.format(Date.UTC(2026, 10, 1 + i))),
      moLong: EN_MONTHS.map((_, i) => moLong.format(Date.UTC(2026, i, 1))),
    };
    names.set(lang, n);
  }
  return n;
}

const partsOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { mo: m - 1, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};

/** The short weekday of an ISO day: "Tue", "mar", "mié". */
export const weekdayOf = (iso: string, lang: Lang = 'en') =>
  lang === 'en' ? EN_WEEKDAYS[partsOf(iso).wd] : namesOf(lang).wd[partsOf(iso).wd];

/** An ISO day as the app writes it: "Tue, Dec 8", "mar 8 dic". */
export function dayLabel(iso: string, lang: Lang = 'en'): string {
  const p = partsOf(iso);
  if (lang === 'en') return `${EN_WEEKDAYS[p.wd]}, ${EN_MONTHS[p.mo]} ${p.d}`;
  const n = namesOf(lang);
  return `${n.wd[p.wd]} ${p.d} ${n.mo[p.mo]}`;
}

/** An ISO day in full, no year: "Saturday, December 5" (English; the translator writes the others). */
export const longDay = (iso: string) => { const p = partsOf(iso); return `${EN_WEEKDAYS_LONG[p.wd]}, ${EN_MONTHS_LONG[p.mo]} ${p.d}`; };
/** An ISO day as month and day: "Dec 5". */
export const monthDay = (iso: string) => { const p = partsOf(iso); return `${EN_MONTHS[p.mo]} ${p.d}`; };
/** An ISO day's month: "December". */
export const monthName = (iso: string) => EN_MONTHS_LONG[partsOf(iso).mo];

const capital = (s: string, lang: Lang) => s.charAt(0).toLocaleUpperCase(INTL_LOCALE[lang]) + s.slice(1);
const longOf = (lang: Lang) => (lang === 'es' ? ' de ' : ' ');
/** The same four in `lang`, as regular expression sources: what the build wrote, met again in the browser. */
export function localDaySrc(slot: DaySlot, lang: Lang): string {
  if (lang === 'en') return EN_DAY_SRC[slot];
  const n = namesOf(lang), md = `\\d{1,2} (?:${n.mo.join('|')})`;
  if (slot === 'md') return md;
  if (slot === 'd') return `(?:${n.wd.join('|')}) ${md}`;
  if (slot === 'dl') return `(?:${n.wdLong.join('|')}) \\d{1,2}${longOf(lang)}(?:${n.moLong.join('|')})`;
  return `(?:${n.moLong.map((m) => capital(m, lang)).join('|')})`;
}
const localRes = new Map<Lang, RegExp>();

/**
 * A day already in `lang`: a label ("mar 8 dic") or a weekday in any case ("MIÉ", the poll's pads). The build
 * writes them into the page and the demo writes them, so the browser meets them without having produced them.
 */
export function isLocalDay(s: string, lang: Lang): boolean {
  if (lang === 'en') return false;
  const n = namesOf(lang);
  const low = s.toLocaleLowerCase(INTL_LOCALE[lang]);
  if (n.wd.includes(low)) return true;
  let re = localRes.get(lang);
  if (!re) localRes.set(lang, (re = new RegExp(`^(?:${DAY_SLOTS.map((x) => localDaySrc(x, lang)).join('|')})$`, 'iu')));
  if (!re.test(s)) return false;
  const day = /\d{1,2}/.exec(s);
  return !day || (Number(day[0]) >= 1 && Number(day[0]) <= 31);
}

/** An English day, in any of the four ways, in `lang` ("mar 8 dic", "8 dic", "martedì 8 dicembre", "Dicembre"); null when `s` is not one. */
export function localDay(s: string, lang: Lang): string | null {
  const mo = EN_MONTHS_LONG.indexOf(s);
  if (mo >= 0) return lang === 'en' ? s : capital(namesOf(lang).moLong[mo], lang);
  const m = EN_DAY_RE.exec(s), l = m ? null : EN_LONG_RE.exec(s);
  if (!m && !l) return null;
  if (lang === 'en') return s;
  const n = namesOf(lang);
  if (l) return `${n.wdLong[EN_WEEKDAYS_LONG.indexOf(l[1])]} ${Number(l[3])}${longOf(lang)}${n.moLong[EN_MONTHS_LONG.indexOf(l[2])]}`;
  return `${m![1] ? `${n.wd[EN_WEEKDAYS.indexOf(m![1])]} ` : ''}${Number(m![3])} ${n.mo[EN_MONTHS.indexOf(m![2])]}`;
}
