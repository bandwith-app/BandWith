import { test, expect, type App } from '../fixtures';
import { cutText, largeText } from '../support/largeText';
import { openRepertoire, openSong, openSongOptions, songPage } from '../support/songs';

/**
 * The pencil for the whole band (365): an admin writes for everyone (blue) or for themselves (pink)
 * with the tool every member has; members read the band's and write their own over it.
 */
const open = async (app: App, title = 'Paper Boats') => {
  await app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
  await openSong(app, title);
};
const bar = (app: App) => app.page.locator('[data-pencil-bar]');
const words = (app: App) => songPage(app).locator('p[data-line]');
const take = async (app: App) => {
  const options = await openSongOptions(app);
  await options.locator('[data-action="pencil"]').click();
  await expect(bar(app)).toBeVisible();
  await app.settle();
};
const who = (app: App, name: 'For the band' | 'Only me') => bar(app).getByRole('tab', { name: app.t(name), exact: true });
const tool = async (app: App, k: string) => {
  await bar(app).locator(`[data-tool="${k}"]`).click();
  await app.settle();
};
/** A tap on the word at `x` px of a line. */
const tapAt = async (app: App, line: number, x = 14) => {
  const b = (await words(app).nth(line).boundingBox())!;
  await app.page.mouse.click(b.x + x, b.y + b.height - 12);
  await app.settle();
};
const marks = (app: App, band: boolean) => songPage(app).getByRole('list', { name: app.t(band ? 'The band’s marks' : 'My pencil'), exact: true }).locator('li');
const rows = async (app: App, table: 'song_band_pencil_marks' | 'song_personal_marks') => ((await app.readDb()) as unknown as Record<string, unknown[]>)[table] ?? [];
const done = async (app: App) => {
  await bar(app).getByRole('button', { name: app.t('Done'), exact: true }).click();
  await app.settle();
};

test('the pencil in the head, Edit song under its row, For the band first and said on the help line @smoke @desktop @duo-book @laptop', async ({ app }) => {
  await open(app);
  const options = await openSongOptions(app);
  const names = await options.locator('[data-action]').evaluateAll((e) => e.map((x) => x.getAttribute('data-action')));
  expect(names.slice(0, 2)).toEqual(['pencil', 'edit']);
  await options.locator('[data-action="pencil"]').click();
  await expect(bar(app)).toBeVisible();
  await expect(who(app, 'For the band')).toHaveAttribute('aria-selected', 'true');
  await expect(bar(app).locator('[data-pencil-help]')).toContainText(app.t('Everyone in the band sees it.'));
  await who(app, 'Only me').click();
  await expect(bar(app).locator('[data-pencil-help]')).not.toContainText(app.t('Everyone in the band sees it.'));
  // Kept while on the same song.
  await done(app);
  await take(app);
  await expect(who(app, 'Only me')).toHaveAttribute('aria-selected', 'true');
  await app.check('pencil bar, two choices');
});

test('each list has its own eraser and Undo; members read the band’s and can’t touch them @smoke @desktop @duo-book @laptop', async ({ app }) => {
  await open(app);
  await take(app);
  await tool(app, 'circle');
  await tapAt(app, 0);
  await expect(marks(app, true)).toHaveCount(1);
  await tool(app, 'marker');
  await tapAt(app, 1);
  await expect(marks(app, true)).toHaveCount(2);
  await expect(songPage(app).locator('[data-band-line]')).toHaveCount(1);
  await expect(songPage(app).locator('[data-band-ink]').first()).toHaveCSS('color', /rgb\((1, 71, 255|111, 149, 255)\)/);

  await who(app, 'Only me').click();
  await expect(bar(app).getByRole('button', { name: app.t('Undo'), exact: true })).toBeDisabled();
  await expect(bar(app).getByRole('button', { name: app.t('Eraser'), exact: true })).toBeDisabled();
  await tool(app, 'circle');
  await tapAt(app, 0);
  // Over the band's circle, my own: theirs stays.
  await expect(marks(app, true)).toHaveCount(2);
  await expect(marks(app, false)).toHaveCount(1);
  await bar(app).getByRole('button', { name: app.t('Eraser'), exact: true }).click();
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(0);
  await expect(marks(app, true)).toHaveCount(2);
  await done(app);
  await expect.poll(async () => (await rows(app, 'song_band_pencil_marks')).length).toBe(2);

  await app.setRole('member', { keepOfflineCache: true });
  await open(app);
  await expect(marks(app, true)).toHaveCount(2);
  await take(app);
  await expect(bar(app).getByRole('tab')).toHaveCount(0);
  await expect(bar(app).locator('[data-pencil-help]')).not.toContainText(app.t('Everyone in the band sees it.'));
  await expect(bar(app).getByRole('button', { name: app.t('Eraser'), exact: true })).toBeDisabled();
  await tool(app, 'circle');
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(1);
  await tapAt(app, 0);
  await expect(marks(app, false)).toHaveCount(0);
  await expect(marks(app, true)).toHaveCount(2);
  await done(app);

  // My setup's switch for what the band wrote.
  await songPage(app).getByRole('button', { name: app.t('My setup'), exact: true }).click();
  await app.settle();
  await app.page.getByRole('switch', { name: app.t('What the band wrote on the song') }).or(app.page.getByRole('checkbox', { name: app.t('What the band wrote on the song') })).first().click();
  await app.page.keyboard.press('Escape');
  await app.settle();
  await expect(marks(app, true)).toHaveCount(0);
});

test('the two choices are whole with larger text and in German @smoke @desktop @duo-book @laptop', async ({ app }) => {
  await open(app);
  await take(app);
  await largeText(app);
  await expect(who(app, 'For the band')).toBeInViewport();
  expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
});

test.describe('in German', () => {
  test.use({ lang: 'de' });
  test('the two choices are whole @smoke', async ({ app }) => {
    await open(app);
    await take(app);
    expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
    await largeText(app, 1.5);
    expect(await cutText(bar(app).getByRole('tablist', { name: app.t('Who sees it') }))).toEqual([]);
  });
});
