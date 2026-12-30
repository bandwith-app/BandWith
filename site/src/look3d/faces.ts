// The words printed on the pads, in the page's language: "~" marks a dim line, "@name" an icon (never words).
import { LANG, t } from '../i18n/runtime';

type Face = string[] & { plain?: number; size?: number };
// "Free" is also a plan's name, never translated (i18n/same.ts): on a pad it says a player or a band has the day free.
// "Pay" is a button in the demos ("Paga"): in a list on a pad it is the musicians' pay.
const word = (x: string) => (x === 'Free' && LANG !== 'en' ? t('Is free') : x === 'Pay' && LANG !== 'en' ? t('The pay') : t(x));
// A pad has no room for "PM": its call times are all in the afternoon, and Italian and Spanish write them 16:30.
const CALLS = ['Load-in', 'Check', 'Show'];
const call = (x: string) => (LANG === 'en' ? x : x.replace(/^(\d{1,2})(?=:\d\d$)/, (h) => String((Number(h) % 12) + 12)));
export const faceTr = (d: Face): Face =>
  Object.assign(d.map((x, i) => (!x || x[0] === '@' ? x : x[0] === '~' ? '~' + word(x.slice(1)) : i === 1 && CALLS.includes(d[0]) ? call(word(x)) : word(x))), { plain: d.plain, size: d.size });
