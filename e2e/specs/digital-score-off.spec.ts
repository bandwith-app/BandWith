import type { Page } from '@playwright/test';
import { lastTabName } from '../support/tabs';
import { test, expect } from '../fixtures';
import { big, state } from '../support/liveBand';
import { escapeRe, openEvent, SEED } from '../support/flows';
import { hubRow, openHub } from '../support/hub';
import { openRepertoire, openSong, openSongOptions, playOnPage, songPage } from '../support/songs';

/**
 * `digital_scores` off (every band until it is switched on): the app asks the
 * server for nothing of 320 and shows nothing of it. One thing only: a song
 * deleted here asks for its score file, or one added while the flag was on
 * would stay in the storage (final review of 1.2.0; 320 is applied since Dec 24, 2026).
 */
const OF_320 = /score/i;

/** Everything the app asks the server for, and what it says in the console. */
async function listen(page: Page) {
  const asked: string[] = [];
  const said: string[] = [];
  await page.exposeFunction('__bwNote', (what: string) => void asked.push(what));
  await page.addInitScript(() => {
    const g = globalThis as unknown as { __bwDemoAsked: unknown; __bwNote: (w: string) => void };
    g.__bwDemoAsked = (kind: string, name: string) => g.__bwNote(`${kind} ${name}`);
  });
  page.on('console', (m) => void (m.type() === 'error' && said.push(m.text())));
  await page.reload();
  return { asked, said };
}

const nothingOf320 = ({ asked, said }: { asked: string[]; said: string[] }, has: string) => {
  // The recorder works: what this walk needs was heard.
  expect(asked).toContain(has);
  expect(asked.filter((a) => OF_320.test(a))).toEqual([]);
  expect(said.filter((s) => OF_320.test(s))).toEqual([]);
};

test('@smoke scores off: song page, playing there and Live ask nothing of 320 and show nothing of it, a deleted song only for its file', async ({ app }) => {
  test.slow();
  const heard = await listen(app.page);
  await app.settle();
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await expect(songPage(app).getByRole('button', { name: app.t('Add a digital score') })).toHaveCount(0);
  await expect(app.page.getByTestId('score-pane')).toHaveCount(0);
  // Practice is gone: the song plays on its page.
  await playOnPage(app);
  await expect(app.page.getByTestId('score-pane')).toHaveCount(0);
  await app.check('song page playing, scores off');

  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  await app.page.reload();
  await app.settle();
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  await expect(big(app.page)).toBeVisible();
  await expect(app.page.getByTestId('score-pane')).toHaveCount(0);
  await big(app.page).click();
  await state(app.page, 'going');
  await app.check('Live, scores off');

  await app.page.reload();
  await app.settle();
  await openRepertoire(app);
  await openSong(app, 'Superstition');
  const options = await openSongOptions(app);
  nothingOf320(heard, 'table songs');
  // Delete is among the rare things, under More.
  await options.getByRole('button', { name: new RegExp(`^${app.t('More', { context: 'song' })}`) }).click();
  await app.settle();
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Delete')} `) }).click();
  // It is in a setlist: asked first.
  await app.page.getByRole('alertdialog').getByRole('button', { name: app.t('Delete'), exact: true }).click();
  // After its 10 seconds of Undo.
  await expect.poll(async () => ((await app.readDb()).songs as { title: string }[]).some((s) => s.title === 'Superstition'), { timeout: 20_000 }).toBe(false);
  expect([...new Set(heard.asked.filter((a) => OF_320.test(a)))]).toEqual(['table song_scores']);
  expect(heard.said.filter((s) => OF_320.test(s))).toEqual([]);
});

test('scores off: the account is deleted as before', async ({ app }) => {
  // Another admin stays in the band, so nothing has to be handed over first.
  await app.editDb((db, { me }) => {
    db.band_members.find((m) => m.user_id !== me)!.role = 'admin';
  });
  const heard = await listen(app.page);
  await app.settle();
  await openHub(app);
  await hubRow(app, 'Settings & account').click();
  await app.settle();
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Privacy & account'))}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Delete account'), exact: true }).filter({ visible: true }).first().click();
  const dialog = app.page.getByRole('dialog', { name: app.t('Delete account?') });
  await dialog.getByLabel(app.t('Type DELETE to confirm')).fill('DELETE');
  await dialog.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(app.page.getByRole('button', { name: lastTabName(app.t) })).toHaveCount(0);
  nothingOf320(heard, 'function delete-account');
});
