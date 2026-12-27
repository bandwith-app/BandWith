import { test, expect, type App } from '../fixtures';
import { openRepertoire, songPage, turnTo } from '../support/songs';

/** A setlist on the song page (Repertoire 2.0, blocks 5 and 6; flag song_page_v2, forced as docs/flags.md says). */
async function openSet(app: App, name = 'Rooftop set') {
  const { page } = app;
  await page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2 }));
  });
  await openRepertoire(app);
  await page
    .getByRole('tab', { name: new RegExp(`^${app.t('Setlists')}`) })
    .or(page.getByRole('button', { name: new RegExp(`^${app.t('Setlists')}`) }))
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
  await page.getByRole('button').filter({ hasText: name, visible: true }).first().click();
  await app.settle();
}
const place = (app: App) => songPage(app).locator('[data-set-place]').first();
const rowKey = (app: App, title: string) => app.page.locator('[data-set-key]').and(app.page.getByRole('button', { name: new RegExp(`${title}$`) }));

test('from the first song on: Play setlist starts, Stop holds it, Next and the arrows move, Back is the setlist', async ({ app }) => {
  await openSet(app);
  const { page } = app;
  await page.getByRole('button', { name: app.t('Play setlist'), exact: true }).click();
  // The count-in, or the word that this song has nothing to play and the next one is coming.
  const starting = songPage(app).locator('[data-song-count], [data-song-soon]').filter({ visible: true }).first();
  await expect(starting).toBeVisible();
  await expect(place(app)).toContainText('1');
  await songPage(app).getByRole('button', { name: new RegExp(`^(${app.t('Stop')}|${app.t('Stop the count-in')})$`) }).filter({ visible: true }).first().click();
  await turnTo(app, 1).click();
  await expect(place(app)).toContainText('2');
  await page.keyboard.press('ArrowLeft');
  await expect(place(app)).toContainText('1');
  await songPage(app).getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await expect(page.getByRole('button', { name: app.t('Play setlist'), exact: true })).toBeVisible();
});

test('@duo-book a song of the setlist, with no status bar over it: its title and its buttons 12 px from the edge, as the list beside it', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-book', 'the Duo open, with nothing over the page');
  await openSet(app);
  const title = ((await app.page.locator('[data-set-key] > .sr-only').first().textContent()) ?? '').split(', ').pop()!;
  await app.page.getByText(title, { exact: true }).filter({ visible: true }).first().click();
  const head = songPage(app).locator('[data-menu="top"] > header');
  await expect(head).toBeVisible();
  await app.settle();
  const top = await head.evaluate((el) => Math.min(...[...el.querySelectorAll('[data-song-name], button')].map((x) => x.getBoundingClientRect().top)));
  expect(Math.round(top)).toBeGreaterThanOrEqual(12);
});

test('a key only for this setlist: on its page, not on the song', async ({ app }) => {
  await openSet(app);
  const { page } = app;
  const key = page.locator('[data-set-key]').first();
  const title = ((await key.locator('> .sr-only').textContent()) ?? '').split(', ').pop()!;
  await key.click();
  const sheet = page.getByRole('dialog', { name: app.t('Key in this setlist') });
  await sheet.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await sheet.getByRole('button', { name: app.t('Done') }).click();
  await expect(rowKey(app, title).locator('[data-moved="1"]')).toBeVisible();
  // Written, not only drawn: there once the app is loaded again.
  await page.waitForTimeout(1200);
  await page.reload();
  await openSet(app);
  await expect(rowKey(app, title).locator('[data-moved="1"]')).toBeVisible();
  await page.getByText(title, { exact: true }).filter({ visible: true }).first().click();
  await expect(songPage(app).locator('[data-moved="1"]').first()).toBeAttached();
});
