import { test, expect, type App } from '../fixtures';
import { openChatTab, openHubPage } from '../support/hub';
import { isWide } from '../support/flows';

/**
 * Release gate 11-29, iPad landscape: with a chat thread open, Settings →
 * Repertoire (or To-do lists) kept the thread in the hub's detail column,
 * and a tapped song only turned its row inverse: its page opened under the
 * thread. The hub's own detail takes the column.
 */

// In portrait the tab bar steps away while a thread is open, so there is no
// way to Settings past it.
const landscapeTablet = async (app: App) => {
  const { width, height } = app.page.viewportSize()!;
  return (await isWide(app)) && width > height;
};

const thread = (app: App) => app.page.locator('.bw-chat-detail').filter({ visible: true });
const shell = (app: App) => app.page.locator('[data-bw-hub-shell]');

const openBandChat = async (app: App) => {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await expect(app.page.getByRole('textbox', { name: app.t('Message') })).toBeVisible();
  await app.settle();
};

test('@smoke a chat thread left open does not take the Repertoire hub\'s detail column', async ({ app }) => {
  test.skip(!(await landscapeTablet(app)), 'landscape tablet only');
  const { width: W } = app.page.viewportSize()!;
  await openBandChat(app);
  await openHubPage(app, 'Repertoire');
  await expect(shell(app)).toBeVisible();
  await app.settle();
  await expect(thread(app)).toHaveCount(0);

  // A song opens its page in the column, on top.
  const row = shell(app).getByTestId('rep-song-row').first();
  await row.click();
  await app.settle();
  const page = app.page.getByTestId('song-page').filter({ visible: true });
  await expect(page).toBeVisible();
  await expect(thread(app)).toHaveCount(0);
  const box = (await page.boundingBox())!;
  const top = await app.page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="song-page"]'),
    [Math.min(W - 40, box.x + box.width / 2), box.y + 200],
  );
  expect(top, 'the song page is the top layer of its column').toBe(true);
  await app.check('Repertoire after a chat thread');
});

test('@smoke a chat thread left open does not take the To-do lists hub\'s detail column', async ({ app }) => {
  test.skip(!(await landscapeTablet(app)), 'landscape tablet only');
  await openBandChat(app);
  await openHubPage(app, 'To-do lists');
  await app.settle();
  await expect(thread(app)).toHaveCount(0);
  await app.check('To-do lists after a chat thread');
});
