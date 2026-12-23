// The words printed on the pads, in the page's language: "~" marks a dim line, "@name" an icon (never words).
import { LANG, t } from '../i18n/runtime';

type Face = string[] & { plain?: number; size?: number };
// "Free" is also a plan's name, never translated (i18n/same.ts): on a pad it says a player or a band has the day free.
// "Pay" is a button in the demos ("Paga"): in a list on a pad it is the musicians' pay.
const word = (x: string) => (x === 'Free' && LANG !== 'en' ? t('Is free') : x === 'Pay' && LANG !== 'en' ? t('The pay') : t(x));
export const faceTr = (d: Face): Face =>
  Object.assign(d.map((x) => (!x || x[0] === '@' ? x : x[0] === '~' ? '~' + word(x.slice(1)) : word(x))), { plain: d.plain, size: d.size });
