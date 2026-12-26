import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * My songs (Repertoire 2.0, migrations 325 to 327; flag my_songs, forced here as docs/flags.md says
 * for test devices): a musician's own songs beside the bands', and what goes from one to the other.
 */
async function open(app: App) {
  await app.open('/?demo-fixture=my-songs');
  await app.page.evaluate(() => {
    localStorage.setItem('bw-my-songs', 'on');
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
}
const place = (app: App, name: string) => app.page.getByRole('tablist', { name: app.t('Whose songs') }).getByRole('tab', { name, exact: true });
const mine = async (app: App) => {
  await place(app, app.t('My songs')).click();
  await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Kitchen Radio' })).toBeVisible();
  await app.settle();
};
const state = (app: App) => songPage(app).getByTestId('my-song-state');
const sheet = (app: App) => app.page.getByTestId('song-bands-sheet');

test('my songs, a song and its bands fit every screen', async ({ app }) => {
  await open(app);
  await mine(app);
  await app.check('my songs');
  await openSong(app, 'Porch Song');
  await expect(state(app)).toBeVisible();
  await app.check('a song of mine');
  await state(app).click();
  await expect(sheet(app)).toBeVisible();
  // A line for each band, none of them a choice already made.
  await expect(sheet(app)).toContainText('Velvet Static');
  await expect(sheet(app)).toContainText('Night Owls');
  await expect(sheet(app).getByRole('radio')).toHaveCount(0);
  await app.check('a song and its bands');
});

test('a private song says so, and nothing on it speaks of a band', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  await open(app);
  await mine(app);
  await openSong(app, 'Kitchen Radio');
  await expect(state(app)).toContainText(app.t('Only you see this song'));
  await songPage(app).locator('[data-way-in]').click();
  await songPage(app).getByRole('button', { name: app.t('Options'), exact: true }).click();
  const options = app.page.getByRole('dialog').filter({ visible: true }).last();
  await expect(options.getByRole('button', { name: new RegExp(`^${app.t('Edit song')}`) })).toContainText(app.t('Only you see this song'));
  await expect(options).not.toContainText(app.t('For the whole band'));
});

test('a band’s song goes to My songs from its page, and is opened there', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  await open(app);
  const options = async () => {
    const page = songPage(app);
    const button = page.getByRole('button', { name: app.t('Options'), exact: true });
    if (!(await button.isVisible())) await page.locator('[data-way-in]').click();
    await button.click();
    return app.page.getByRole('dialog').filter({ visible: true }).last();
  };
  await openSong(app, 'Harbor Lights');
  await (await options()).getByRole('button', { name: new RegExp(`^${app.t('Add to My songs')}`) }).click();
  await expect(app.page.getByText(app.t('Added to My songs'), { exact: true })).toBeVisible();
  await (await options()).getByRole('button', { name: new RegExp(`^${app.t('Open in My songs')}`) }).click();
  await expect(state(app)).toContainText(app.t('Same as {band}', { band: 'Velvet Static' }));
});

test('what the band changed is taken over mine, part by part', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'the same on every screen');
  await open(app);
  await mine(app);
  await openSong(app, 'Ferry Lights');
  await expect(state(app)).toContainText(app.t('{band} changed it', { band: 'Velvet Static' }));
  await state(app).click();
  await app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: app.t('Take their change'), exact: true }).click();
  await expect(sheet(app)).toHaveCount(0);
  await expect(state(app)).toContainText(app.t('Same as {band}', { band: 'Velvet Static' }));
});
