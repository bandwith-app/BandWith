// The words printed on the pads, in the page's language: "~" marks a dim line, "@name" an icon (never words).
import { t } from '../i18n/runtime';

type Face = string[] & { plain?: number; size?: number };
export const faceTr = (d: Face): Face =>
  Object.assign(d.map((x) => (!x || x[0] === '@' ? x : x[0] === '~' ? '~' + t(x.slice(1)) : t(x))), { plain: d.plain, size: d.size });
