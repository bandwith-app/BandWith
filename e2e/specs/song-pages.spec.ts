import { test, expect } from '../fixtures';
import { caseShot, pressPlay } from '../support/practice';
import { cutText, largeText } from '../support/largeText';
import { openRepertoire, openSong, openSongEditor, openSongMenus, openSongOptions, saveSongSection, songPage } from '../support/songs';

/**
 * A score on paper (336): a PDF and a photo are the pages of a song. Shown once where each part starts,
 * they move with the music and light the part being played.
 */
const FILES = ['e2e/assets/pages/ferry-lights.pdf', 'e2e/assets/pages/outro.jpg'];

test('@smoke @duo-book a PDF and a photo become the song’s pages, and follow Play', async ({ app }, info) => {
  test.slow();
  await openRepertoire(app);
  const editor = await openSongEditor(app, 'Paper Boats');
  await editor.locator('[data-pages-input]').setInputFiles(FILES);
  const box = editor.getByTestId('slot-score');
  const pages = box.locator('[data-page]');
  await expect(pages).toHaveCount(3);
  await expect(pages.locator('img')).toHaveCount(3);
  await box.scrollIntoViewIfNeeded();
  await caseShot(app, info.project.name, 'pages-added');
  await app.check('the pages in the editor');

  // The photo goes first, and back.
  const page = (n: number) => app.page.getByRole('dialog', { name: app.t('Page {n} of {total}', { n, total: 3 }) });
  await pages.nth(2).click();
  await app.settle();
  await app.check('one page');
  await page(3).getByRole('button', { name: app.t('Move before'), exact: true }).click();
  await app.settle();
  await pages.nth(1).click();
  await app.settle();
  await page(2).getByRole('button', { name: app.t('Move after'), exact: true }).click();
  await app.settle();

  // The photo on whiter paper; a PDF's page is white already.
  const whiter = new RegExp(`^${app.t('Whiter paper')}`);
  await pages.nth(0).click();
  await app.settle();
  await expect(page(1).getByRole('button', { name: whiter })).toHaveCount(0);
  await page(1).getByRole('button', { name: app.t('Close'), exact: true }).click();
  await app.settle();
  await pages.nth(2).click();
  await app.settle();
  await page(3).getByRole('button', { name: whiter }).click();
  await app.settle();
  await expect(pages.locator('img')).toHaveCount(3);
  await pages.nth(2).click();
  await app.settle();
  await expect(page(3).getByRole('button', { name: app.t('Photo as taken'), exact: true })).toBeVisible();
  await page(3).getByRole('button', { name: app.t('Close'), exact: true }).click();
  await app.settle();

  // Where each part starts: a tap for each, until it says so.
  await box.getByRole('button', { name: new RegExp(`^${app.t('Follow Play')}`) }).click();
  const place = app.page.getByRole('dialog', { name: app.t('Where each part starts') });
  await expect(place.locator('canvas').first()).toBeVisible();
  await app.settle();
  await caseShot(app, info.project.name, 'pages-place');
  await app.check('where each part starts');
  const done = place.getByText(app.t('All set: the pages follow Play. Tap a part to move it.'));
  for (let i = 0; i < 12 && !(await done.isVisible()); i++) {
    const paper = place.locator('[data-page-box]').first();
    const { width, height } = (await paper.boundingBox())!;
    await paper.click({ position: { x: width / 2, y: Math.min(height - 6, 60 + i * 45) } });
    await app.settle();
  }
  await expect(done).toBeVisible();
  await place.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
  await expect(box).toContainText(app.t('Every part has its place on the pages'));
  await saveSongSection(app);

  // In the song: its pages, and the part being played lights on them.
  await openSongMenus(app);
  await songPage(app).getByRole('tab', { name: app.t('Score'), exact: true }).click();
  const read = songPage(app).getByTestId('score-pages');
  await expect(read.locator('canvas').first()).toBeVisible();
  await expect(read.locator('[data-paper-page]')).toHaveCount(3);
  await expect(songPage(app).getByText(app.t('These pages stay still while it plays.'))).toHaveCount(0);
  await caseShot(app, info.project.name, 'pages-read');
  await app.check('the score of a song');

  // My pencil on them: a circle pulled with one finger, and still there when the pencil is put down.
  await (await openSongOptions(app)).locator('[data-action="pencil"]').click();
  const hand = read.locator('[data-pencil-hand]').first();
  await expect(hand).toBeVisible();
  await app.settle();
  await app.page.locator('[data-pencil-bar] [data-tool="circle"]').click();
  const paper = (await hand.boundingBox())!;
  await app.page.mouse.move(paper.x + paper.width * 0.3, paper.y + 60);
  await app.page.mouse.down();
  await app.page.mouse.move(paper.x + paper.width * 0.5, paper.y + 90, { steps: 5 });
  await app.page.mouse.up();
  await expect(read.locator('[data-mark="circle"]')).toHaveCount(1);
  await caseShot(app, info.project.name, 'pages-pencil');
  await app.check('my pencil on the pages');
  await app.page.locator('[data-pencil-bar]').getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(read.locator('[data-pencil-hand]')).toHaveCount(0);
  await expect(read.locator('[data-mark="circle"]')).toHaveCount(1);

  await pressPlay(app);
  await expect(read.locator('[data-lit]').first()).toBeInViewport();
  await caseShot(app, info.project.name, 'pages-play');
});

test('my pencil with the phone’s text at 200%: every tool with its whole name', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await (await openSongOptions(app)).locator('[data-action="pencil"]').click();
  const bar = app.page.locator('[data-pencil-bar]');
  await expect(bar).toBeVisible();
  await largeText(app);
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
  expect(await cutText(bar)).toEqual([]);
});
