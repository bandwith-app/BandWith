import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/** Two columns: the row of the page that is open is lit and in sight (the walk, A9). */
const sideBySide = (app: App) => app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane'));

for (const row of ['Help & support', 'Plan', 'Privacy & account', 'Notifications'] as const) {
  test(`@smoke @desktop two columns: ${row} opens with its row lit and in sight`, async ({ app }) => {
    await openHub(app, row === 'Plan' ? 'band' : 'you');
    await app.settle();
    test.skip(!(await sideBySide(app)), 'two columns only');
    await hubRow(app, row).click();
    await app.settle();
    const lit = app.page.locator('.bw-hub-shell, .bw-pane-hub').locator('nav [aria-current="page"]').filter({ visible: true }).first();
    if (row === 'Plan') await expect(lit).toHaveAttribute('data-testid', 'plan-card');
    else await expect(lit).toContainText(app.t(row));
    // Lit, not only marked: inverse, as every open row.
    await expect(lit).toHaveClass(/bw-row-open/);
    await expect(lit).toBeInViewport({ ratio: 0.99 });
  });
}
