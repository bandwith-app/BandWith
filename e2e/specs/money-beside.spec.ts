import { expect, test } from '../fixtures';
import { openMoneyPage } from '../support/money';

/**
 * Owner 12-30, on an iPad: Money opened from Home was a narrow block in the middle, with no list on the left.
 * It is a page like the others: its parts are the list, the one picked stands beside it.
 */
const TWO = ['ipad-landscape', 'duo-book', 'desktop'];
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (process.env.POINT_SHOTS) await page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};

test('Money is a list with its page beside it, and every row opens there @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  const list = page.getByTestId('money-page');
  await expect(list).toBeVisible();
  const rows = list.locator('[data-testid^="money-row-"]');
  await expect(rows.first()).toBeVisible();
  await app.settle();
  // One is open from the start: a client owes.
  await expect(page.getByTestId('money-row-owing')).toHaveAttribute('aria-current', 'true');
  const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!));
  expect(ids).toEqual(['owing', 'payouts', 'mine', 'year', 'months', 'flow', 'profit', 'types', 'musicians', 'exports'].map((x) => `money-row-${x}`));
  const width = page.viewportSize()!.width;
  for (const id of ids) {
    const row = page.getByTestId(id);
    await row.scrollIntoViewIfNeeded();
    const title = (await row.locator('span').filter({ hasText: /\S/ }).nth(1).innerText()).trim();
    await row.click();
    await app.settle();
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(rows.filter({ has: page.locator('xpath=self::*[@aria-current="true"]') })).toHaveCount(1);
    const pane = page.locator('.bw-pane-detail').filter({ visible: true }).last();
    await expect(pane.getByRole('heading', { level: 1 })).toHaveText(title, { ignoreCase: true });
    const [r, p] = [(await row.boundingBox())!, (await pane.boundingBox())!];
    expect(r.x + r.width, `${id}: the list is left of its page`).toBeLessThanOrEqual(p.x + 1);
    expect(p.x + p.width, `${id}: the page reaches the right edge`).toBeGreaterThanOrEqual(width - 1);
    expect(p.width, `${id}: the page has room`).toBeGreaterThan(width * 0.38);
    await shot(page, `money-${id.replace('money-row-', '')}`);
  }
});

test('Money flow asked from elsewhere opens beside the list, and Back leaves Money @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-flow').click();
  await app.settle();
  await expect(page.getByTestId('money-flow')).toBeVisible();
  // On the open Duo Back is in the bar of the other page.
  await page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(page.getByTestId('money-page')).toHaveCount(0);
  await expect(page.getByTestId('money-flow')).toHaveCount(0);
});

test('one column: what is owed first, the rest under More tools @smoke @desktop', async ({ app }) => {
  test.skip(TWO.includes(test.info().project.name) || test.info().project.name === 'duo-laptop', 'one column only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await expect(page.getByText(app.t('Clients owe you')).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('money-row-owing')).toHaveCount(0);
  await expect(page.getByTestId('money-open-flow').filter({ visible: true })).toHaveCount(1);
  await shot(page, 'money-one');
});

test('a month tapped in Money opens the Calendar on that month @smoke @desktop', async ({ app }) => {
  test.skip(!TWO.includes(test.info().project.name), 'two columns only');
  const { page } = app;
  await app.open();
  await openMoneyPage(app);
  await page.getByTestId('money-row-months').click();
  await app.settle();
  await page.getByTestId('money-pane').getByRole('button', { name: /Oct/ }).first().click();
  await app.settle();
  await expect(page.getByTestId('money-page')).toHaveCount(0);
  await expect(page.getByText(/October/i).filter({ visible: true }).first()).toBeVisible();
  await shot(page, 'money-month-tapped');
});
