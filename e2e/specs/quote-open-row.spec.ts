import { test, expect } from '../fixtures';

test('@smoke @desktop the quote open beside the list is lit in it, as in every other list (walk A2)', async ({ app }) => {
  test.skip(test.info().project.name === 'duo-laptop', 'no Quotes card on the laptop-pose Home');
  await app.page.getByRole('button', { name: new RegExp(app.t('ACTIVE QUOTES'), 'i') }).first().click();
  await app.settle();
  const row = app.page.locator('[data-quote-state] > button').filter({ visible: true }).first();
  await expect(row).toBeVisible();
  await expect(app.page.locator('[data-quote-state] > [aria-current]')).toHaveCount(0);
  await row.click();
  await app.settle();
  const lit = app.page.locator('[data-quote-state].bw-row-open').filter({ visible: true });
  if (!(await row.isVisible()) || (await row.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return !el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  }))) return;
  await expect(lit).toHaveCount(1);
  await expect(row).toHaveAttribute('aria-current', 'true');
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/quote-lit-${test.info().project.name}.png` });
});
