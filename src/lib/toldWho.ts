import { t as tr } from '@/lib/i18n';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Who hears of a cancel or a delete, counted the same way everywhere (B8): "4 musicians and 1 sub". '' for nobody. */
export function toldWho(musicians: number, subs: number, t: T = tr): string {
  const band = musicians === 1 ? t('1 musician') : musicians > 1 ? t('{n} musicians', { n: musicians }) : '';
  const others = subs === 1 ? t('1 sub') : subs > 1 ? t('{n} subs', { n: subs }) : '';
  return band && others ? t('{musicians} and {subs}', { musicians: band, subs: others }) : band || others;
}
