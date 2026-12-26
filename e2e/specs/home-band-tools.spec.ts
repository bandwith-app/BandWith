import { test, expect, type App } from '../fixtures';
import { brokenWords } from '../support/largeText';

/**
 * Home's Band tools (owner, Dec 23): the place where a band is set up. It was
 * loose text in three columns ("0 songs"), so a new band could not tell what
 * it was for. One card: an empty tool says what it is for and an admin gets
 * "Set up"; a tool in use shows its numbers.
 */
const tools = (app: App) => app.page.getByTestId('band-tools').filter({ visible: true }).first();
const row = (app: App, name: string) => tools(app).getByRole('button', { name: new RegExp(`^${app.t(name)}:?\\s`, 'i') });

/** The demo band with no songs, gear, contracts or lists; its people stay. */
const emptyBand = (app: App) =>
  app.editDb((db) => {
    const band = db.bands[0].id;
    for (const table of ['songs', 'inventory', 'contracts', 'task_templates']) {
      if (db[table]) db[table] = db[table].filter((r) => r.band_id && r.band_id !== band);
    }
  });

// In the Laptop pose Home is the Band desk; the card stays under it, out of reach.
test.skip(({ profileId }) => profileId === 'duo-laptop', 'Home is the Band desk in this pose');

test('@smoke @desktop a band in use: its numbers, and no "Set up"', async ({ app }) => {
  await tools(app).scrollIntoViewIfNeeded();
  // 2.0, a phone: one tile per tool, its numbers in the name it is read with; rows write them too.
  await expect(row(app, 'Repertoire')).toHaveAccessibleName(/\d/);
  if (!(await tools(app).getByTestId('band-tool-tiles').count())) await expect(row(app, 'Repertoire')).toContainText(/\d/);
  await expect(tools(app).getByText(app.t('Set up'), { exact: true })).toHaveCount(0);
  await expect(tools(app).getByText(app.t('Set these up once. Every gig and rehearsal uses them.'))).toHaveCount(0);
  await app.check('Band tools, a band in use');
});

test('@smoke @desktop a band with nothing yet: why, how much is done, and Set up opens the tool', async ({ app }) => {
  await emptyBand(app);
  await tools(app).scrollIntoViewIfNeeded();
  await expect(tools(app).getByText(app.t('Set these up once. Every gig and rehearsal uses them.'))).toBeVisible();
  const songs = row(app, 'Repertoire');
  await expect(songs).toContainText(app.t('The songs you play, with keys and lyrics'));
  await expect(songs).toContainText(app.t('Set up'));
  await expect(row(app, 'Members')).not.toContainText(app.t('Set up'));
  expect(await brokenWords(tools(app)), 'words broken in two').toEqual([]);
  await app.check('Band tools, nothing yet');
  await songs.click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name: app.t('Repertoire') }).filter({ visible: true }).first()).toBeVisible();
  await app.check('the repertoire opened from Set up');
});
