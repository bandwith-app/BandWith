/** 2.0: every text that says where something is starts from the menu item's own name, so one line changes both. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BAND_TAB_NAME, bandTabWord, placeOf, setTabHasNoBand } from '../bandTab';
import { translate, type Locale } from '../i18n';

const say = (l: Locale) => (s: string, v?: Record<string, string | number>) => translate(l, s, v);

describe('where something is', () => {
  afterEach(() => setTabHasNoBand(false));

  it('starts from the menu item, as it is written there', () => {
    expect(bandTabWord()).toBe(BAND_TAB_NAME);
    expect(placeOf('offline')).toBe(`${BAND_TAB_NAME} › You & settings › App settings › Offline & sync`);
    expect(placeOf('privacy')).toBe(`${BAND_TAB_NAME} › You & settings › Privacy & account`);
    expect(placeOf('blocked')).toBe(`${BAND_TAB_NAME} › You & settings › Privacy & account › Blocked people`);
    expect(placeOf('help')).toBe(`${BAND_TAB_NAME} › You & settings › Help & support`);
  });

  it('what is on the tab the page opens on needs no tab in its path', () => {
    expect(placeOf('prices')).toBe(`${BAND_TAB_NAME} › Prices & quotes`);
    expect(placeOf('plan')).toBe(`${BAND_TAB_NAME} › Plan`);
  });

  it.each([
    ['en', 'Band › You & settings › App settings › Offline & sync'],
    ['it', 'Band › Tu e impostazioni › Impostazioni › Offline e sincronia'],
    ['es', 'Banda › Tú y ajustes › '],
    ['fr', 'Groupe › Toi et réglages › '],
    ['de', 'Band › Du & Einstellungen › '],
    ['pt', 'Banda › Você e ajustes › '],
  ] as Array<[Locale, string]>)('names the tab as the page writes it (%s)', (l, start) => {
    expect(placeOf('offline', say(l)).startsWith(start)).toBe(true);
    expect(placeOf('offline', say(l)).split(' › ')).toHaveLength(4);
  });

  // The path is only true as long as each row stays on that tab of the page.
  it('each row is on the tab the path says', () => {
    const hub = readFileSync(resolve(process.cwd(), 'src/app/components/layout/IdentityHub.tsx'), 'utf8');
    const group = (name: string) => hub.slice(hub.indexOf(`const ${name} = `), hub.indexOf('\n  );\n', hub.indexOf(`const ${name} = `)));
    for (const row of ['App settings', 'Privacy & account', 'Help & support']) {
      expect(group('appGroup')).toContain(`t('${row}')`);
      expect(group('bandGroup')).not.toContain(`t('${row}')`);
    }
    expect(group('bandGroup')).toContain("t('Prices & quotes')");
    expect(group('bandGroup')).toContain('planRow');
  });

  it('with no band the item is Settings, and the texts follow', () => {
    setTabHasNoBand(true);
    expect(placeOf('privacy')).toBe('Settings › Privacy & account');
    // One word for "Settings" and "App settings": written once.
    expect(placeOf('offline', say('it'))).toBe('Impostazioni › Offline e sincronia');
  });
});
