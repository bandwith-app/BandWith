/**
 * The last item of the bottom menu: "Band" (2.0, a proposal the owner decides on) or "Settings", as before.
 * This one line turns it back, in the menu and in every text that says where something is (`placeOf`).
 */
import { t as now, type TranslateVars } from '@/lib/i18n';

export const BAND_TAB_NAME: 'Band' | 'Settings' = 'Band';

type T = (source: string, vars?: TranslateVars) => string;

/** With no band the item is "Settings" either way: there is no band behind it. */
let noBand = false;
export const setTabHasNoBand = (value: boolean) => { noBand = value; };

/** The menu item's name, as it is written on screen. */
export const bandTabWord = (t: T = now, solo = noBand): string => (BAND_TAB_NAME === 'Band' && !solo ? t('Band') : t('Settings'));

export type PlaceName = 'offline' | 'privacy' | 'blocked' | 'help' | 'plan' | 'prices';

/**
 * Where something is, from the bottom menu on ("Band › You & settings › App settings › Offline & sync"), for texts
 * that send a person there. The Band page opens on The band: what is on the other tab says so. With no band the
 * page has no tabs.
 */
export function placeOf(name: PlaceName, t: T = now): string {
  const you = noBand ? [] : [t('You & settings')];
  const rows: Record<PlaceName, string[]> = {
    offline: [...you, t('App settings'), t('Offline & sync')],
    privacy: [...you, t('Privacy & account')],
    blocked: [...you, t('Privacy & account'), t('Blocked people')],
    help: [...you, t('Help & support')],
    plan: [t('Plan')],
    prices: [t('Prices & quotes')],
  };
  // Where a language says "Settings" and "App settings" with one word, it is written once.
  return [bandTabWord(t), ...rows[name]].filter((word, i, all) => word !== all[i - 1]).join(' › ');
}
