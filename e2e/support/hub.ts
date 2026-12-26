import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe } from './flows';
import { lastTabName, pressItself, tabScreenUp } from './tabs';

/**
 * The Account hub (Settings tab): identity, band, band assets and app
 * settings, and the pages it opens (Gear, Members, Contracts, Pricing…).
 */

/** Settings tab → the Account hub. */
export async function openHub(app: App) {
  // Phones: the Settings tab. The Duo's rail has no Settings tab; its
  // avatar (also on phones' Home header) opens the same hub.
  const settings = app.page.getByRole('button', { name: lastTabName(app.t) }).filter({ visible: true });
  if (await settings.count()) await app.tab('Settings');
  else
    // Pressed itself, as the tabs are: the urgent pop-up comes up a moment after
    // launch, and when its backdrop landed between the mouse going down and up
    // the browser sent the click to neither (CI 12-21, ipad-landscape: Members).
    await pressItself(
      app.page
        // Their names start with the initials on their face ("LM, Open profile"), and end with ", offline" while it is.
        .getByRole('button', { name: new RegExp(`(^|, )${escapeRe(app.t('Open Identity and Account Hub'))}(,|$)`) })
        .or(app.page.getByRole('button', { name: new RegExp(`(^|, )${escapeRe(app.t('Open profile'))}(,|$)`) }))
        .filter({ visible: true })
        .first(),
    );
  // Phones: a layer with a close button. Duo/tablet: a pane, with its search on top.
  await expect(
    app.page
      .getByRole('button', { name: app.t('Close Account Hub'), exact: true })
      .or(app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') }))
      .first(),
  ).toBeVisible();
}

/**
 * A hub row by the start of its accessible name ("Gear & inventory: 16 items…"). Looked up inside
 * the hub: Home's Band tools tiles carry the same names (UX audit 12-15), under the hub on phones.
 */
export const hubRow = (app: App, source: string): Locator =>
  app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(`^${escapeRe(app.t(ROW_NOW[source] ?? source))}`, 'i') }).first();

/** The Band page (2.0) names some rows anew; the pages behind them are the same. */
export const ROW_NOW: Record<string, string> = {
  'Gear & inventory': 'Gear',
  'To-do lists': 'To-dos',
  'Settings & account': 'App settings',
  'Band settings': 'Prices & quotes',
  'PRICING, FEES & SERVICES': 'Prices & quotes',
};

/** Settings tab → hub → one of its pages. */
export async function openHubPage(app: App, source: string) {
  await openHub(app);
  await hubRow(app, source).click();
  await app.settle();
  // The ready lists are one row further, under the band's to-dos.
  if (source === 'To-do lists') {
    await app.page.getByTestId('band-todos').getByRole('button', { name: new RegExp(`^${escapeRe(app.t('To-do lists'))}`, 'i') }).click();
    await app.settle();
  }
  // Gear opens on what goes to the next gig; its list is the second tab.
  if (source === 'Gear & inventory' || source === 'Gear') {
    await app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Items'))}`, 'i') }).first().click();
    await app.settle();
  }
}

/** The "Go back" of a hub page (top-most one). */
export async function goBack(app: App) {
  await app.page.getByRole('button', { name: app.t('Go back'), exact: true }).last().click();
  await app.settle();
}

/** A filter/category chip by its label, whatever its count or letter case. */
export const chip = (app: App, label: string): Locator =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(label)}(\\s+\\d+)?$`, 'i') });

/**
 * The Chat tab. Its name carries the unread count ("Chat, 2 unread"), so
 * `app.tab('Chat')` (exact name) misses it.
 */
export async function openChatTab(app: App) {
  await pressItself(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Chat'))}(,|$)`) }).first());
  await tabScreenUp(app.page, app.t, 'Chat');
  await app.settle();
}

/**
 * The way to Analytics: Home's Band tools row ("Analytics", then its line), its tile on a phone
 * ("Analytics: " and the same line) or, in the Duo Laptop pose, the Band desk's "View Analytics".
 */
export const analyticsName = (app: App): RegExp =>
  new RegExp(`^(${escapeRe(app.t('View Analytics'))}|${escapeRe(app.t('Analytics'))}(:?\\s.*)?)$`, 'i');
