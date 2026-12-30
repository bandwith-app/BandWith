import { systemBack } from '../support/flows';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songEditor, songPage } from '../support/songs';

/**
 * The one editor and Add song on the same screen (Repertoire 2.0, blocks 3 and 4;
 * flag song_page_v2, forced here as docs/flags.md says for test devices).
 */
const on = (app: App) =>
  app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
async function openEditor(app: App) {
  const page = songPage(app);
  const options = page.getByRole('button', { name: app.t('Options'), exact: true });
  if (!(await options.isVisible())) await page.locator('[data-way-in]').click();
  await options.click();
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) }).first().click();
  await expect(songEditor(app)).toBeVisible();
  // On the part used last (Details the first time); these tests start from Details.
  await songEditor(app).locator('[data-tab="details"]').click();
  await app.settle();
  return songEditor(app);
}
const edit = async (app: App, title: string) => {
  await on(app);
  await openRepertoire(app);
  await openSong(app, title);
  return openEditor(app);
};

test('one editor: Details, words and chart on every screen, nothing out of it', async ({ app }) => {
  const editor = await edit(app, 'Harbor Lights');
  const tabs = editor.locator('[data-editor-tabs]');
  for (const tab of ['details', 'words', 'chart']) {
    await tabs.locator(`[data-tab="${tab}"]`).click();
    await expect(editor).toHaveAttribute('data-editor', tab);
    const body = editor.locator('[data-editor-body]');
    expect(await body.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    await app.check(`song editor, ${tab}`);
  }
});

test('a change closed without saving is back at the next opening, and Save gives it to the band', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  let editor = await edit(app, 'Paper Boats');
  await editor.locator('[data-editor-title]').fill('Paper Boats (slow)');
  await editor.getByRole('button', { name: app.t('Close the editor'), exact: true }).click();
  await expect(songEditor(app)).toHaveCount(0);
  await expect(songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Draft kept')}`) })).toBeVisible();
  editor = await openEditor(app);
  await expect(editor.locator('[data-kept-edit]')).toBeVisible();
  await expect(editor.locator('[data-editor-title]')).toHaveValue('Paper Boats (slow)');
  await editor.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(songEditor(app)).toHaveCount(0);
  await expect(songPage(app).getByRole('heading', { level: 1 })).toContainText('Paper Boats (slow)');
});

test('Edit song opens on the part used last on this device, Details the first time', async ({ app }) => {
  await on(app);
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const editor = songEditor(app);
  const options = async () => {
    const page = songPage(app);
    const button = page.getByRole('button', { name: app.t('Options'), exact: true });
    if (!(await button.isVisible())) await page.locator('[data-way-in]').click();
    await button.click();
    await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) }).first().click();
    await expect(editor).toBeVisible();
  };
  await options();
  await expect(editor).toHaveAttribute('data-editor', 'details');
  await editor.locator('[data-editor-tabs] [data-tab="chart"]').click();
  await app.page.getByRole('button', { name: app.t('Close the editor'), exact: true }).filter({ visible: true }).first().click();
  await expect(editor).toHaveCount(0);
  await options();
  await expect(editor).toHaveAttribute('data-editor', 'chart');
});

test('Edit song on its remembered part closes by its button and by Back, and leaves the song where it was, changed or not @smoke @desktop', async ({ app }) => {
  await on(app);
  await openRepertoire(app);
  await openSong(app, 'Harbor Lights');
  const editor = songEditor(app);
  const heading = songPage(app).getByRole('heading', { level: 1 });
  const open = async () => {
    const page = songPage(app);
    const button = page.getByRole('button', { name: app.t('Options'), exact: true });
    if (!(await button.isVisible())) await page.locator('[data-way-in]').click();
    await button.click();
    await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) }).first().click();
    await expect(editor).toBeVisible();
    await app.settle();
  };
  const back = async (how: 'button' | 'back') => {
    if (how === 'button') await app.page.getByRole('button', { name: app.t('Close the editor'), exact: true }).filter({ visible: true }).first().click();
    else await systemBack(app);
    await app.settle();
    // One step: the editor goes, the song stays.
    await expect(editor).toHaveCount(0);
    await expect(heading).toContainText('Harbor Lights');
  };
  await open();
  await editor.locator('[data-editor-tabs] [data-tab="words"]').click();
  if (process.env.SHOTS) await app.page.screenshot({ path: `${process.env.SHOTS}/edit-song-words-${test.info().project.name}.png` });
  await back('back');
  await open();
  await expect(editor).toHaveAttribute('data-editor', 'words');
  // Opened on the words, nothing is typed into yet: no keyboard over the page.
  expect(await app.page.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA');
  await back('button');
  await open();
  await editor.locator('[data-editor-tabs] [data-tab="details"]').click();
  await editor.locator('[data-editor-title]').fill('Harbor Lights (slow)');
  await editor.locator('[data-editor-title]').blur();
  await back('back');
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Draft kept')}`) }).click();
  await expect(editor).toHaveAttribute('data-editor', 'details');
  await expect(editor.locator('[data-editor-title]')).toHaveValue('Harbor Lights (slow)');
});

test('Add song: a title is enough, and a song the band has is said while typing', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  await on(app);
  await openRepertoire(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Add song')}`) }).filter({ visible: true }).first().click();
  const add = app.page.getByTestId('song-add-page');
  await expect(add).toBeVisible();
  const title = add.locator('[data-editor-title]');
  await title.fill('paper boats');
  await expect(add).toContainText('Paper Boats');
  await expect(add.getByRole('button', { name: app.t('Open it'), exact: true })).toBeVisible();
  await title.fill('Night Ferry');
  await add.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(add).toHaveCount(0);
  await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Night Ferry' })).toBeInViewport();
});

test('Lyrics & chords: the words are edited and every chord stays on its word', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  let editor = await edit(app, 'Harbor Lights');
  await editor.locator('[data-editor-tabs] [data-tab="words"]').click();
  const box = editor.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
  const chords = editor.locator('[data-chord]');
  // The caret stands on the letter that is seen: the clear layer is set as the drawn one.
  const face = (what: string) =>
    editor.locator(what).evaluate((e) => {
      const s = getComputedStyle(e);
      return [s.fontFamily, s.fontSize, s.fontWeight, s.letterSpacing, s.wordSpacing, s.lineHeight, s.textRendering, s.whiteSpace, s.overflowWrap, s.wordBreak].join();
    });
  expect(await face('.bw-words-typed')).toBe(await face('.bw-words-drawn'));
  const before = await chords.allTextContents();
  expect(before.length).toBeGreaterThan(1);
  const words = await box.inputValue();
  // The section's name, without the sign it is stored with.
  expect(words).not.toContain('#');
  // A line written before the first one, with the real keyboard events.
  const from = words.indexOf('\n') + 1;
  await box.focus();
  await box.evaluate((e: HTMLTextAreaElement, at) => e.setSelectionRange(at, at), from);
  await app.page.keyboard.type('Two three four');
  await app.page.keyboard.press('Enter');
  await expect(box).toHaveValue(`${words.slice(0, from)}Two three four\n${words.slice(from)}`);
  await expect(chords).toHaveText(before);
  await editor.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(songEditor(app)).toHaveCount(0);
  editor = await openEditor(app);
  await editor.locator('[data-editor-tabs] [data-tab="words"]').click();
  await expect(editor.locator('[data-chord]')).toHaveText(before);
});

test('Chart: one bar corrected, the others stay; opened and closed, nothing to save', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  let editor = await edit(app, 'Harbor Lights');
  await editor.locator('[data-editor-tabs] [data-tab="chart"]').click();
  const bars = editor.locator('[data-bars] [data-cell]');
  const before = await bars.allTextContents();
  const pad = editor.locator('[data-bars-pad]');
  const done = pad.getByRole('button', { name: app.t('Done'), exact: true });
  await bars.nth(1).click();
  await expect(pad).toBeVisible();
  // The bar being corrected is never under its own tools.
  await expect(editor.locator('[data-picked]')).toBeInViewport();
  await app.check('song editor, a bar of the chart');
  await done.click();
  await expect(editor.getByRole('button', { name: app.t('Save'), exact: true })).toHaveAttribute('aria-disabled', 'true');
  await bars.nth(1).click();
  await pad.locator('input').fill('Bm7');
  await done.click();
  const after = await bars.allTextContents();
  expect(after[1]).toContain('Bm7');
  expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
  await editor.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(songEditor(app)).toHaveCount(0);
  editor = await openEditor(app);
  await editor.locator('[data-editor-tabs] [data-tab="chart"]').click();
  await expect(editor.locator('[data-bars] [data-cell]')).toHaveText(after);
});

test('a big screen: how the song reads, beside the editor or in its place', async ({ app, profileId }) => {
  test.skip(profileId !== 'ipad-landscape' && profileId !== 'ipad-portrait', 'a tablet, both ways');
  const editor = await edit(app, 'Harbor Lights');
  await editor.locator('[data-editor-tabs] [data-tab="words"]').click();
  const preview = editor.getByRole('complementary', { name: app.t('Preview') });
  const own = editor.locator('[data-editor-body]');
  // The editor has the window: the list it was opened from is not beside it.
  const box = (await editor.boundingBox())!;
  const window = app.page.viewportSize()!;
  expect(box.x + box.width).toBe(window.width);
  expect(box.width).toBeGreaterThan(window.width - 100);
  if (profileId === 'ipad-portrait') {
    await expect(preview).toHaveCount(0);
    await editor.getByRole('button', { name: app.t('Preview'), exact: true }).click();
    await expect(own).toBeHidden();
  } else {
    // Beside it, never over it.
    const [a, b] = [(await own.boundingBox())!, (await preview.boundingBox())!];
    expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1);
    expect(b.width).toBeLessThanOrEqual(461);
  }
  await expect(preview).toHaveAttribute('data-preview-page', 'chords');
  await preview.getByRole('button', { name: app.t('Singer'), exact: true }).click();
  await expect(preview).toHaveAttribute('data-preview-page', 'lyrics');
  await app.check('song editor, how it reads');
  if (profileId === 'ipad-portrait') await editor.getByRole('button', { name: app.t('Edit'), exact: true }).click();
  // Turned while a word is written: the word, the caret and the part are still there.
  const words = editor.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
  const was = await words.inputValue();
  const at = was.indexOf('\n') + 1;
  await words.focus();
  await words.evaluate((e: HTMLTextAreaElement, i) => e.setSelectionRange(i, i), at);
  await app.page.keyboard.type('Slowly ');
  await app.page.setViewportSize({ width: window.height, height: window.width });
  await app.settle();
  await expect(words).toHaveValue(`${was.slice(0, at)}Slowly ${was.slice(at)}`);
  await expect(words).toBeFocused();
  expect(await words.evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(at + 7);
  await expect(editor).toHaveAttribute('data-editor', 'words');
  await app.page.setViewportSize(window);
});
