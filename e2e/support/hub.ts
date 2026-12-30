import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { escapeRe } from './flows';
import { lastTabName, pressItself, tabScreenUp } from './tabs';

/**
 * The Account hub (Settings tab): identity, band, band assets and app
 * settings, and the pages it opens (Gear, Members, Contracts, Pricing…).
 */

/** The Band page's two tabs. */
export type BandHalf = 'band' | 'you';

/** The rows of "You & settings"; every other row is on "The band". */
const YOUR_ROWS = ['Sub gigs', 'Settings & account', 'App settings', 'Notifications', 'Calendar sync', 'Privacy & account', 'Help & support', 'My money', 'My songs', 'Edit profile'];
export const halfOf = (row: string): BandHalf => (YOUR_ROWS.includes(row) ? 'you' : 'band');

/** One of the Band page's tabs; with no band there are none, and nothing to pick. */
export async function showHalf(app: App, half: BandHalf) {
  const tab = app.page.locator('.bw-pane-hub').getByRole('tab', { name: app.t(half === 'band' ? 'The band' : 'You & settings') });
  if (!(await tab.count()) || (await tab.getAttribute('aria-selected')) === 'true') return;
  await pressItself(tab);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await app.settle();
}

/** Band in the menu → the Band page, on "The band" (or on the tab asked for). */
export async function openHub(app: App, half: BandHalf = 'band') {
  // Phones: the Band tab. The Duo's rail has no Band tab; its
  // face is the way in (also on phones' Home header, which opens "You & settings").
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
        .or(app.page.getByRole('button', { name: new RegExp(`(^|, )${escapeRe(app.t('Open Band'))}(,|$)`) }))
        .filter({ visible: true })
        .first(),
    );
  // Its search is on top everywhere (no X: the tabs are the way out, 2.0).
  await expect(app.page.getByRole('searchbox', { name: app.t('Find a tool or a setting') }).first()).toBeVisible();
  await showHalf(app, half);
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
  await openHub(app, halfOf(source));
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

/** Two columns (a tablet on its side, a computer): what is open stands beside its list, so Back and Escape leave the page, not it. */
export const besideList = async (app: App) => (await app.page.locator('[data-bw-hub-shell="rail"], [data-bw-hub-shell="book"]').filter({ visible: true }).count()) > 0;

/** A filter over a hub's list: on its row, or (a mouse, which can't push the row) behind More. */
export async function pickFilter(app: App, group: string, label: string) {
  // (The page beside the list may have a group of the same name: an item's Category.)
  const row = app.page.locator('.bw-hub-shell, .bw-pane-hub').getByRole('group', { name: app.t(group), exact: true }).filter({ visible: true }).first();
  const name = new RegExp(`^${escapeRe(app.t(label))}(\\s+\\d+)?$`, 'i');
  const onRow = row.getByRole('button', { name }).filter({ visible: true });
  if (await onRow.count()) await onRow.click();
  else {
    await row.getByRole('button', { name: `${app.t('More', { context: 'filters' })}: ${app.t(group)}` }).click();
    await app.page.getByRole('menuitemradio', { name }).click();
  }
  await expect(row.locator('[aria-pressed="true"]')).toHaveAccessibleName(name);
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
