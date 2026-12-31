import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { analyticsName } from './hub';

/**
 * Money (2.0): what is owed first, then the year; on a phone the year's cards are folded. On two columns its parts
 * are the list, and the one tapped is the page beside it.
 */
const ROWS: Record<string, string> = {
  'money-owing': 'owing',
  'money-payouts': 'payouts',
  'money-mine': 'mine',
  'money-overview': 'year',
  'money-cash-chart': 'months',
  'money-profit': 'profit',
  'money-by-type': 'types',
  'money-musicians': 'musicians',
  'money-exports': 'exports',
};

/** Two columns: the row of that part tapped, so its page is there. On one column nothing to do. */
export async function moneyPart(app: App, testId: string) {
  const row = app.page.getByTestId(`money-row-${ROWS[testId] ?? testId}`).filter({ visible: true });
  if (!(await row.count())) return;
  await row.first().click();
  await app.settle();
}

/** Money flow, from Money: the row of the list on two columns, the row or the button of the page on one. */
export async function openMoneyFlow(app: App) {
  const row = app.page.getByTestId('money-row-flow').or(app.page.getByTestId('money-open-flow')).filter({ visible: true });
  if (await row.count()) await row.first().click();
  else await (await moneyCard(app, 'money-cash-chart')).getByRole('button', { name: app.t('Open Money flow') }).click();
  await app.settle();
}

/** Home → Money (on the Duo Laptop pose: View Analytics on the Band desk's Deck). */
export async function openMoneyPage(app: App) {
  await app.page.getByRole('button', { name: analyticsName(app) }).filter({ visible: true }).first().click();
  await app.settle();
}

/** A card of Money, opened if it is folded. */
export async function moneyCard(app: App, testId: string): Promise<Locator> {
  await moneyPart(app, testId);
  const card = app.page.getByTestId(testId).filter({ visible: true }).first();
  await expect(card).toBeVisible();
  const fold = card.locator('h3 > button[aria-expanded="false"]');
  if (await fold.count()) {
    await fold.scrollIntoViewIfNeeded();
    await fold.click();
    await app.settle();
  }
  return card;
}

/** A gig under "Payouts due", with each musician's share shown. */
export async function openPayoutsDue(app: App, title: string): Promise<Locator> {
  await moneyPart(app, 'money-payouts');
  const due = app.page.getByRole('listitem', { name: app.t('Payouts due · {title}', { title }) }).filter({ visible: true }).first();
  await due.scrollIntoViewIfNeeded();
  const names = due.locator('button[aria-expanded="false"]');
  if (await names.count()) await names.click();
  await app.settle();
  return due;
}
