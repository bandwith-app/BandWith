import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSongEditor, saveSongSection, songAction, songEditor, songPage } from '../support/songs';
import { setWriteFaults } from '../support/b2';

/**
 * Partner's report, Dec 23: "Ready to Learning offline blocks the app", and
 * a setlist that didn't open offline. A song changed with no signal, or with
 * a server that never answers, waits on the phone and is sent once.
 * Shots: e2e/.results/shots/offline-edit-<state>-<project>.png.
 */
const DEVICES = ['phone-portrait', 'ipad-landscape', 'duo-book'];

async function shot(app: App, state: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `offline-edit-${state}-${info.project.name}.png`) });
}
const toast = (app: App, text: string) => app.page.locator('.bw-toast').getByText(app.t(text));
/** A song of the list on screen that is Ready (a phone shows the titles in capitals). */
async function readySong(app: App) {
  const titles = await app.page.getByTestId('rep-song-row').filter({ visible: true }).allInnerTexts();
  return ((await app.readDb()).songs ?? []).find((s) => s.status === 'ready' && titles.some((x) => x.toLowerCase().includes(String(s.title).toLowerCase())))!;
}
const stored = async (app: App, id: string) => ((await app.readDb()).songs ?? []).find((s) => s.id === id)!;

test.describe('a song changed with no signal', () => {
  test.use({ role: 'admin' });
  test.beforeEach(({}, info) => test.skip(!DEVICES.includes(info.project.name), 'phone, iPad landscape and Duo book'));

  test('@smoke Ready to Learning, then a new title: both wait, the page works, both sent', async ({ app }) => {
    await openRepertoire(app);
    const ready = await readySong(app);
    const title = String(ready.title);
    await app.page.context().setOffline(true);
    await songAction(app, title, 'Back to learning');
    await expect(toast(app, 'Saved on this device, sent when you’re back online.')).toBeVisible();
    await shot(app, 'status');
    // The page stays up and works: the editor opens from it.
    await songPage(app).getByRole('button', { name: app.t('Editor'), exact: true }).click();
    const editor = songEditor(app);
    await editor.getByRole('group', { name: app.t('Editor mode') }).getByRole('button', { name: app.t('Easy'), exact: true }).click();
    await editor.getByLabel(app.t('Title'), { exact: true }).fill(`${title} (late)`);
    await saveSongSection(app);
    await expect(songEditor(app)).toHaveCount(0);
    await expect(songPage(app)).toContainText(`${title} (late)`);
    await shot(app, 'saved');
    expect((await stored(app, String(ready.id))).title).toBe(title);

    await app.page.context().setOffline(false);
    await expect.poll(async () => { const s = await stored(app, String(ready.id)); return [s.title, s.status]; }, { timeout: 20_000 }).toEqual([`${title} (late)`, 'learning']);
    expect(app.errors).toEqual([]);
  });

  test('a server that never answers: the editor closes by itself, never stuck', async ({ app }) => {
    await openRepertoire(app);
    const ready = await readySong(app);
    const editor = await openSongEditor(app, String(ready.title), 'Easy');
    await editor.getByLabel(app.t('Title'), { exact: true }).fill(`${ready.title} (late)`);
    await setWriteFaults(app, { songs: 'hang' });
    await songEditor(app).getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(songEditor(app)).toHaveCount(0, { timeout: 8_000 });
    await expect(toast(app, 'No answer from the server. Saved on this device, it will be sent when the signal is back.')).toBeVisible();
    await shot(app, 'no-answer');
  });
});
