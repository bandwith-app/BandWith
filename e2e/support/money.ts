import { expect, type Locator } from '@playwright/test';
import type { App } from '../fixtures';
import { analyticsName } from './hub';

/** Money (2.0): what is owed first, then the year; on a phone the year's cards are folded, on wider screens they are open. */

/** Home → Money (on the Duo Laptop pose: View Analytics on the Band desk's Deck). */
export async function openMoneyPage(app: App) {
  await app.page.getByRole('button', { name: analyticsName(app) }).filter({ visible: true }).first().click();
  await app.settle();
}

/** A card of Money, opened if it is folded. */
export async function moneyCard(app: App, testId: string): Promise<Locator> {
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
  const due = app.page.getByRole('listitem', { name: app.t('Payouts due · {title}', { title }) }).filter({ visible: true }).first();
  await due.scrollIntoViewIfNeeded();
  const names = due.locator('button[aria-expanded="false"]');
  if (await names.count()) await names.click();
  await app.settle();
  return due;
}
