import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { brokenWords, cutText } from '../support/largeText';
import { editorPart, openRepertoire, openSong, openSongEditor, openSongMenus, songEditor, songPage } from '../support/songs';
import { textZoom } from '../support/textZoom';

/**
 * Repertoire, a song and its editor in German with the phone's text at 200% (support/textZoom.ts): every word whole,
 * inside its button and off the others. Before: "Son|gs" and "Setlis|ts" in the column of a tablet on its side,
 * "Song hinzufügen" past the screen on a phone on its side, "CHA" for Chart in a song's menu, voice parts under their pills.
 */
test.use({ lang: 'de' });
test.beforeEach(async ({ app }) => {
  await textZoom(app.page, 2);
  await app.page.reload();
  await expect(app.page.locator('body')).toHaveClass(/bw-large-text/);
  await app.settle();
});
// A flat sign is drawn taller than its line; it is not a word.
const whole = async (at: Locator) => {
  await expect.poll(async () => (await cutText(at)).filter((x) => !x.endsWith(': ♭'))).toEqual([]);
  expect(await brokenWords(at)).toEqual([]);
};
const list = (app: App) => app.page.locator('[data-testid="repertoire-hub"], .bw-rep-page').filter({ visible: true }).first();

test('@smoke Repertoire: Songs, Setlists and the button to add one', async ({ app }) => {
  await openRepertoire(app);
  await whole(list(app));
  await list(app).getByRole('tab', { name: /^Setlists/ }).click();
  await app.settle();
  await whole(list(app));
});

test('@smoke a song’s menu: its views and Chords', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await openSongMenus(app);
  await whole(songPage(app).locator('[data-main-row]'));
  // A phone on its side: one row at the bottom. The quick settings (they are in My setup too) had a second one, over the words.
  if (app.page.viewportSize()!.height < 480) expect((await songPage(app).locator('[data-main-row]').boundingBox())!.height).toBeLessThan(64);
});

test('the editor: its three parts, and who sings', async ({ app }) => {
  await openRepertoire(app);
  await openSongEditor(app, 'Paper Boats');
  await editorPart(app, 'words');
  await app.settle();
  await whole(songEditor(app).locator('[data-editor-tabs]'));
  const tabs = await songEditor(app).locator('[data-editor-tabs]').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(tabs, 'all three in sight').toBeLessThanOrEqual(1);
  // Who sings: with the other tools over the page on a big screen; on a phone over the keys, once words are marked.
  const tools = songEditor(app).locator('[data-words-tools]');
  const bar = songEditor(app).locator('[data-words-bar]');
  if (!(await tools.count())) {
    await songEditor(app).locator('textarea').first().click();
    await bar.getByRole('button', { name: app.t('Mark'), exact: true }).click();
    await app.settle();
  }
  const at = (await tools.count()) ? tools : bar;
  const parts = at.getByRole('group', { name: app.t('Styles'), exact: true }).getByRole('button');
  await expect(parts.first()).toBeVisible();
  expect(await parts.count(), 'the parts, and their names').toBeGreaterThan(3);
  await whole(at);
});
