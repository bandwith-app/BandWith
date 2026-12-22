import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED, sheetTitled } from '../support/flows';

/**
 * Tapping into a field that already holds a value selects it, so typing
 * replaces it (owner, Dec 15: "this should work for the whole app";
 * src/lib/selectOnFocus.ts). Checked in a real WebKit and Chromium, where the
 * mouseup of the tap would otherwise drop the selection to a caret.
 */

async function openBalance(app: App) {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByRole('button', { name: app.t('FINAL BALANCE') }).filter({ visible: true }).first().click();
  const sheet = sheetTitled(app, app.t('Final balance'));
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}

test('typing into a filled number field replaces its value', async ({ app }) => {
  const sheet = await openBalance(app);
  const other = sheet.getByLabel(app.t('Other payments received'));
  await other.fill('240');
  await other.blur();
  await other.click();
  // The value is selected just after the tap: a loaded runner typed 13 ms later, before it.
  await app.page.waitForTimeout(150);
  await app.page.keyboard.type('500');
  await expect(other).toHaveValue('500');
  // A second tap inside the focused field places the caret: typing adds.
  await other.click();
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('0');
  await expect(other).toHaveValue('5000');
});
