import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { openRepertoire } from '../support/songs';

/**
 * Case 317 (owner's report 12-21): a song and a setlist made with no signal
 * are kept on the phone, shown as "Waiting to send", and sent once when the
 * signal is back. The demo database refuses a row id it already has (like
 * the real primary key), so a second send could not hide as a second row:
 * one row each is the proof. Shots: e2e/.results/shots/317-<state>-<project>.png.
 */

const DEVICES = ['phone-portrait', 'ipad-landscape', 'duo-book'];
const SONG = 'Hudson River Waltz';
const SETLIST = 'Asbury Park Friday';

async function shot(app: App, state: string) {
  await app.settle();
  const info = test.info();
  await app.page.screenshot({ path: path.join(info.project.outputDir, 'shots', `317-${state}-${info.project.name}.png`) });
}

/** The Songs or Setlists list: top tabs or rail on tablets, the selector on phones. */
async function showList(app: App, name: 'Songs' | 'Setlists') {
  const tab = app.page.getByRole('tab', { name: new RegExp(`^${app.t(name)}`) }).filter({ visible: true });
  if (await tab.count()) await tab.first().click();
  else await app.page.getByRole('button', { name: new RegExp(`^${app.t(name)}`) }).filter({ visible: true }).first().click();
  await app.settle();
}

const row = (app: App, title: string) => app.page.locator('[data-repertoire-row]').filter({ hasText: title, visible: true }).first();
const waiting = (app: App, title: string) => row(app, title).getByText(app.t('Waiting to send'), { exact: true });

test.describe('317: a song and a setlist made with no signal', () => {
  test.use({ role: 'admin' });

  test('@smoke kept on the phone, waiting to send, then sent once', async ({ app }) => {
    test.skip(!DEVICES.includes(test.info().project.name), 'phone, iPad landscape and Duo book');
    await openRepertoire(app);
    await app.page.context().setOffline(true);

    // Add song: the page closes as after a normal add, the song is in the list, waiting. A title is enough.
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Add song')}`) }).filter({ visible: true }).first().click();
    const add = app.page.getByTestId('song-add-page');
    await add.getByRole('textbox', { name: app.t('Title'), exact: true }).fill(SONG);
    await add.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(add).toHaveCount(0);
    await expect(waiting(app, SONG)).toBeVisible();
    // Said to the end: that the library couldn't be checked for the same song.
    const said = app.page.locator('.bw-toast').getByText(app.t('We couldn’t check whether it’s already in your library.'));
    await expect(said).toBeVisible();
    expect(await said.evaluate((el) => el.scrollHeight - el.clientHeight), 'the message is not cut').toBeLessThanOrEqual(1);
    await shot(app, 'song');

    // New setlist with that song: the editor opens, Save keeps it waiting too.
    await showList(app, 'Setlists');
    await app.page.getByRole('button', { name: app.t('New setlist'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByLabel(app.t('Setlist name *')).filter({ visible: true }).fill(SETLIST);
    await app.page.getByRole('button', { name: app.t('Create setlist'), exact: true }).filter({ visible: true }).last().click();
    await app.settle();
    const picker = app.page.getByRole('dialog').filter({ hasText: SONG, visible: true }).last();
    await picker.getByText(SONG, { exact: true }).click();
    await picker.getByRole('button', { name: app.t('Add {count} song', { count: 1 }) }).click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Save setlist'), exact: true }).filter({ visible: true }).first().click();
    await app.settle();
    await expect(waiting(app, SETLIST)).toBeVisible();
    await shot(app, 'waiting');

    // Signal back: each sent once, the labels go.
    await app.page.context().setOffline(false);
    await expect(waiting(app, SETLIST)).toHaveCount(0, { timeout: 20_000 });
    await showList(app, 'Songs');
    await expect(waiting(app, SONG)).toHaveCount(0);
    // Sent, and still on the screen: the lists are read again (walk 4-W: they were read before the send).
    await app.settle();
    await app.page.waitForTimeout(1500);
    await expect(row(app, SONG)).toBeVisible();
    await showList(app, 'Setlists');
    await expect(row(app, SETLIST)).toBeVisible();
    await showList(app, 'Songs');
    await shot(app, 'sent');

    const db = await app.readDb();
    const songs = (db.songs ?? []).filter((s) => s.title === SONG);
    const lists = (db.setlists ?? []).filter((s) => s.name === SETLIST);
    expect(songs).toHaveLength(1);
    expect(lists).toHaveLength(1);
    const rows = (db.setlist_songs ?? []).filter((r) => r.setlist_id === lists[0].id);
    expect(rows.map((r) => r.song_id)).toEqual([songs[0].id]);
    expect(app.errors).toEqual([]);
  });
});
