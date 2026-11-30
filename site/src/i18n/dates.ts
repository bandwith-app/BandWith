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
/** An English day label, as a regular expression source (no groups). */
export const EN_DAY_SRC = `(?:${EN_WEEKDAYS.join('|')}), (?:${EN_MONTHS.join('|')}) \\d{1,2}`;
const EN_DAY_RE = new RegExp(`^(${EN_WEEKDAYS.join('|')}), (${EN_MONTHS.join('|')}) (\\d{1,2})$`);

const names = new Map<Lang, { wd: string[]; mo: string[] }>();
function namesOf(lang: Lang) {
  let n = names.get(lang);
  if (!n) {
    const clean = (s: string) => s.replace(/[.,]/g, '').trim();
    const wdFmt = new Intl.DateTimeFormat(INTL_LOCALE[lang], { weekday: 'short', timeZone: 'UTC' });
    const moFmt = new Intl.DateTimeFormat(INTL_LOCALE[lang], { month: 'short', timeZone: 'UTC' });
    // Nov 1, 2026 is a Sunday.
    n = {
      wd: [0, 1, 2, 3, 4, 5, 6].map((i) => clean(wdFmt.format(Date.UTC(2026, 10, 1 + i)))),
      mo: EN_MONTHS.map((_, i) => clean(moFmt.format(Date.UTC(2026, i, 1)))),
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

/**
 * A day already in `lang`: a label ("mar 8 dic") or a weekday in any case ("MIÉ", the poll's pads). The build
 * writes them into the page and the demo writes them, so the browser meets them without having produced them.
 */
export function isLocalDay(s: string, lang: Lang): boolean {
  if (lang === 'en') return false;
  const n = namesOf(lang);
  const low = s.toLocaleLowerCase(INTL_LOCALE[lang]);
  if (n.wd.includes(low)) return true;
  const m = /^(\S+) (\d{1,2}) (\S+)$/u.exec(low);
  return !!m && n.wd.includes(m[1]) && n.mo.includes(m[3]) && Number(m[2]) >= 1 && Number(m[2]) <= 31;
}

/** An English label ("Tue, Dec 8") in `lang` ("mar 8 dic"); null when `s` is not one. */
export function localDay(s: string, lang: Lang): string | null {
  const m = EN_DAY_RE.exec(s);
  if (!m) return null;
  if (lang === 'en') return s;
  const n = namesOf(lang);
  return `${n.wd[EN_WEEKDAYS.indexOf(m[1])]} ${Number(m[3])} ${n.mo[EN_MONTHS.indexOf(m[2])]}`;
}
