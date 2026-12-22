import { test, expect } from '../fixtures';
import { escapeRe, isWide, openCreate, pickQuoteDate } from '../support/flows';

/**
 * Multi-option quote (owner, Dec 15): the options are cards A, B, C side by
 * side, each with its final price and how far it is from A, and under them the
 * comparison table as the client reads it on the PDF's summary page.
 */
test('multi-option quote: A, B, C side by side, the difference from A, and the client’s table', async ({ app }) => {
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
  if (await isWide(app)) {
    await app.page.getByRole('button', { name: app.t('Edit billing & terms') }).filter({ visible: true }).first().click();
  } else {
    for (let i = 0; i < 2; i++) {
      if (i === 1) await pickQuoteDate(app);
      await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
      await app.settle();
    }
    await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Multi-option proposal & terms'))) }).filter({ visible: true }).first().click();
  }
  await app.settle();
  const toggle = app.page.getByRole('switch', { name: app.t('Multi-option proposal comparison table') }).filter({ visible: true }).first();
  await toggle.scrollIntoViewIfNeeded();
  await toggle.click();

  const list = app.page.getByRole('list', { name: app.t('Options side by side') }).filter({ visible: true }).first();
  await expect(list).toBeVisible();
  const cards = list.getByTestId('quote-option-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.getByTestId('quote-option-diff').first()).toHaveText(app.t('Base option'));
  await expect(cards.nth(1).getByTestId('quote-option-diff')).toHaveText(/^\+\$[\d,]+ vs A$/);

  // A new gross fee on C moves its price and its difference from A, and the client's table.
  const fee = cards.nth(2).getByRole('spinbutton', { name: /Gross fee for option C/ });
  await fee.scrollIntoViewIfNeeded();
  await fee.fill('900');
  await expect(cards.nth(2).getByTestId('quote-option-total')).toHaveText('$900');
  await expect(cards.nth(2).getByTestId('quote-option-diff')).toHaveText(/^−\$[\d,]+ vs A$/);
  const table = app.page.getByTestId('quote-options-client-preview').filter({ visible: true }).first();
  await expect(table.getByRole('row').filter({ has: app.page.getByRole('rowheader', { name: app.t('Total') }) })).toContainText('$900');

  // The cards and the table scroll inside themselves: the screen never slides sideways.
  const overflow = await app.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
