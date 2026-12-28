/** 2.0: every text that says where something is starts from the menu item's own name, so one line changes both. */
import { afterEach, describe, expect, it } from 'vitest';
import { BAND_TAB_NAME, bandTabWord, placeOf, setTabHasNoBand } from '../bandTab';
import { translate, type Locale } from '../i18n';

const say = (l: Locale) => (s: string, v?: Record<string, string | number>) => translate(l, s, v);

describe('where something is', () => {
  afterEach(() => setTabHasNoBand(false));

  it('starts from the menu item, as it is written there', () => {
    expect(bandTabWord()).toBe(BAND_TAB_NAME);
    expect(placeOf('offline')).toBe(`${BAND_TAB_NAME} › App settings › Offline & sync`);
    expect(placeOf('blocked')).toBe(`${BAND_TAB_NAME} › Privacy & account › Blocked people`);
    expect(placeOf('prices')).toBe(`${BAND_TAB_NAME} › Prices & quotes`);
  });

  it('with no band the item is Settings, and the texts follow', () => {
    setTabHasNoBand(true);
    expect(placeOf('privacy')).toBe('Settings › Privacy & account');
    // One word for "Settings" and "App settings": written once.
    expect(placeOf('offline', say('it'))).toBe('Impostazioni › Offline e sincronia');
  });
});
