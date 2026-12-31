import { test, expect } from '../fixtures';
import { hubRow, openChatTab, openHub } from '../support/hub';

/** From the keyboard (an iPad's too), people walk 12: a sheet that opens with the cursor in a field can be closed. */
test('Escape closes "Add to-do": at once with nothing written, and with words it leaves the field first @smoke @desktop', async ({ app }) => {
  const { page } = app;
  await openHub(app);
  await hubRow(app, 'To-dos').click();
  await app.settle();
  const add = page.getByRole('button', { name: app.t('Add to-do'), exact: true }).filter({ visible: true }).first();
  const field = page.locator('.bw-sheet').getByRole('textbox').filter({ visible: true }).first();
  await add.click();
  await app.settle();
  await field.focus();
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await add.click();
  await app.settle();
  await field.fill('Bring the spare snare');
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue('Bring the spare snare');
  await expect(field).not.toBeFocused();
});

test('a reply to the message I just sent says my name @smoke', async ({ app }) => {
  const { page } = app;
  test.skip(!(await page.evaluate(() => matchMedia('(hover: none)').matches)), 'a message is held on touch screens');
  await openChatTab(app);
  await page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  // As soon as the chat is there: what is written at once is not lost.
  const words = page.getByRole('textbox', { name: app.t('Message') });
  await words.fill('Doors at seven');
  await words.press('Enter');
  const mine = page.locator('[data-hold-reply]').filter({ hasText: 'Doors at seven' }).last();
  await expect(mine).toBeVisible();
  await page.waitForTimeout(2500);
  const b = (await mine.boundingBox())!;
  const at = { clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, pointerType: 'touch', button: 0, isPrimary: true };
  await mine.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(700);
  await mine.dispatchEvent('pointerup', at);
  await page.getByRole('button', { name: app.t('Reply'), exact: true }).filter({ visible: true }).last().click();
  await expect(page.getByText(app.t('Replying to {name}', { name: 'Leo M.' })).first()).toBeVisible();
});
