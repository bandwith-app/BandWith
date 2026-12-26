import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, openSongMenus, openSongOptions, songEditor, songPage } from '../support/songs';

/** The delivered prototype's editor checks that need a real browser, redone on the app: room on every size, the count-in. */
const edit = async (app: App, title: string) => {
  await app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
  await openSong(app, title);
  return openEditor(app);
};
async function openEditor(app: App) {
  await (await openSongOptions(app)).getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) }).first().click();
  await expect(songEditor(app)).toBeVisible();
  // It opens on what was being read: these tests are about the details.
  await songEditor(app).locator('[data-editor-tabs] [data-tab="details"]').click();
  await app.settle();
  return songEditor(app);
}
const tempo = async (app: App) => {
  const head = songEditor(app).getByRole('button', { name: new RegExp(`^${app.t('Tempo & track')}`) });
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  return songEditor(app).locator('[data-editor-step="tempo"]');
};
const fitsAcross = async (app: App) =>
  expect(await songEditor(app).locator('[data-editor-body]').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);

test('@smoke @desktop every part of the editor fits with everything open; looked at, there is nothing to save', async ({ app, profileId }) => {
  const editor = await edit(app, 'Harbor Lights');
  const save = editor.getByRole('button', { name: app.t('Save'), exact: true });
  const tab = (name: string) => editor.locator(`[data-editor-tabs] [data-tab="${name}"]`);
  const more = editor.locator('button[data-more]');
  if (await more.count()) await more.click();
  await tempo(app);
  const look = async (where: string) => {
    for (const name of ['words', 'chart', 'details']) {
      await tab(name).click();
      await expect(editor).toHaveAttribute('data-editor', name);
      await fitsAcross(app);
    }
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    await app.check(where);
  };
  await look('song editor, all open');
  if (profileId !== 'phone-portrait') return;
  // The narrowest phone, the same editor open; then a 1024 tablet held sideways, opened there.
  const size = app.page.viewportSize()!;
  await app.page.setViewportSize({ width: 320, height: 700 });
  for (const name of ['words', 'chart', 'details']) {
    await tab(name).click();
    await fitsAcross(app);
  }
  await editor.getByRole('button', { name: app.t('Close the editor'), exact: true }).click();
  await app.page.setViewportSize({ width: 1024, height: 768 });
  await openEditor(app);
  await expect(songEditor(app)).toHaveAttribute('data-wide', 'true');
  for (const name of ['words', 'chart', 'details']) {
    await tab(name).click();
    await fitsAcross(app);
  }
  await app.page.setViewportSize(size);
});

test('@smoke an open editor stays open, with what was typed, when the screen grows and shrinks', async ({ app, profileId }) => {
  // A phone made as wide as a tablet, as a foldable opening does: the sizes are set here.
  test.skip(profileId !== 'phone-portrait', 'once is enough');
  await edit(app, 'Harbor Lights');
  await songEditor(app).locator('[data-editor-title]').fill('Harbor Lights (take two)');
  for (const size of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    await app.page.setViewportSize(size);
    await expect(songEditor(app).locator('[data-editor-title]')).toHaveValue('Harbor Lights (take two)');
  }
});

test('@smoke the band’s count-in is set in Tempo & track, mine starts from it, and a track can have it already', async ({ app }) => {
  await edit(app, 'Paper Boats');
  let part = await tempo(app);
  await part.getByRole('button', { name: app.t('2 bars'), exact: true }).click();
  await songEditor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(songEditor(app)).toHaveCount(0);

  await openSongMenus(app);
  await songPage(app).getByRole('button', { name: app.t('My setup'), exact: true }).click();
  const setup = app.page.getByRole('dialog', { name: app.t('My setup') });
  await expect(setup.getByRole('tablist', { name: app.t('Count-in') }).getByRole('tab', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-selected', 'true');
  await app.page.keyboard.press('Escape');
  await expect(setup).toHaveCount(0);

  await openEditor(app);
  part = await tempo(app);
  await expect(part.getByRole('button', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-pressed', 'true');
  await part.getByRole('tab', { name: app.t('With a track'), exact: true }).click();
  // Live counts in over a track too, unless the count is in it.
  await expect(part.getByRole('button', { name: app.t('2 bars'), exact: true })).toHaveAttribute('aria-pressed', 'true');
  await part.getByRole('button', { name: app.t('Already in the track'), exact: true }).click();
  await expect(part).toContainText(app.t('The app adds no clicks of its own.'));
  await expect(part).toContainText(app.t('Count-in in the track'));
});
