import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail } from '../support/flows';
import { FOCUS, WEEKLY, openWithFocusSongs } from '../support/live';

/**
 * Urgent 12-20, case 233 (L-A4): the rehearsal's focus songs fail to load
 * and no copy is on the device. The setlist sheet said "No setlist assigned"
 * (false: it has three songs) and "Assign setlist" opened the old Edit
 * rehearsal page with 0 songs, whose save replaced the real setlist. Now it
 * says it couldn't load the setlist, offers Try again, and has no way to that
 * page.
 */

/** Reads of the setlist's songs fail in the demo client (dev builds only). */
const failSetlistReads = (app: App, on: boolean) =>
  app.page.evaluate((v) => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = v ? { setlist_songs: 'fail' } : {};
  }, on);

test.describe('Focus songs that did not load', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('@smoke 233: the sheet says it could not load them, Try again brings them, no Assign setlist', async ({ app }) => {
    // From the first page load on: nothing of the setlist reaches the device.
    await app.page.addInitScript(() => {
      (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { setlist_songs: 'fail' };
    });
    await openWithFocusSongs(app);
    await openEvent(app, WEEKLY);

    await eventDetail(app).getByRole('button', { name: new RegExp(`^${app.t('SETLIST')}`) }).last().click();
    const sheet = app.page.getByRole('dialog').filter({ hasText: app.t("Couldn't load the setlist") });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: app.t('Try again') })).toBeVisible();
    await expect(sheet.getByRole('button', { name: app.t('Assign setlist') })).toHaveCount(0);
    await expect(app.page.getByText(app.t('No setlist assigned'))).toHaveCount(0);
    await app.check('setlist sheet, the setlist did not load');
    if (process.env.URG_SHOTS) await app.page.screenshot({ path: `${process.env.URG_SHOTS}/233-sheet-error-${test.info().project.name}.png` });

    // The signal is back: Try again shows the three songs, nothing was written.
    await failSetlistReads(app, false);
    await sheet.getByRole('button', { name: app.t('Try again') }).click();
    const songs = app.page.getByRole('dialog').filter({ hasText: FOCUS[0] }).last();
    for (const title of FOCUS) await expect(songs).toContainText(title);
    await expect(app.page.getByText(app.t("Couldn't load the setlist"))).toHaveCount(0);
    const db = await app.readDb();
    const reh = db.events.find((e) => e.title === WEEKLY)!;
    expect(db.setlist_songs.filter((s) => s.setlist_id === reh.setlist_id)).toHaveLength(3);
    await app.check('setlist sheet, loaded after Try again');
    if (process.env.URG_SHOTS) await app.page.screenshot({ path: `${process.env.URG_SHOTS}/233-sheet-retried-${test.info().project.name}.png` });
  });
});
