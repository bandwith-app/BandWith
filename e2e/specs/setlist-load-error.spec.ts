import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';
import { FOCUS, WEEKLY, openWithFocusSongs } from '../support/live';

/**
 * Urgent 12-20, case 233 (L-A4): the rehearsal's focus songs fail to load
 * and no copy is on the device. The setlist sheet said "No setlist assigned"
 * (false: it has three songs) and "Assign setlist" opened the old Edit
 * rehearsal page with 0 songs, whose save replaced the real setlist. Now it
 * says it couldn't load the setlist, offers Try again, and has no way to that
 * page.
 */

/** Reads of the setlist's songs fail, answer slowly, or work, in the demo client (dev builds only). */
const setlistReads = (app: App, mode: 'fail' | 'slow' | 'ok') =>
  app.page.evaluate((v) => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = v === 'ok' ? {} : { setlist_songs: v };
  }, mode);

/** From the first page load on: nothing of the setlist reaches the device. */
const failFromStart = (app: App) =>
  app.page.addInitScript(() => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { setlist_songs: 'fail' };
  });

const shot = (app: App, name: string) =>
  process.env.URG_SHOTS ? app.page.screenshot({ path: `${process.env.URG_SHOTS}/${name}-${test.info().project.name}.png` }) : undefined;

test.describe('Focus songs that did not load', () => {
  test.use({ role: 'admin', autoOpen: false });

  test('@smoke 233: the sheet says it could not load them, Try again brings them, no Assign setlist', async ({ app }) => {
    await failFromStart(app);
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

    // The signal is back, slowly: Try again shows it is loading (review item
    // 10), then the three songs; nothing was written.
    await setlistReads(app, 'slow');
    await sheet.getByRole('button', { name: app.t('Try again') }).click();
    await expect(app.page.getByRole('dialog').getByText(app.t('Loading…'))).toBeVisible();
    await expect(app.page.getByRole('dialog').getByRole('button', { name: app.t('Try again') })).toHaveCount(0);
    const songs = app.page.getByRole('dialog').filter({ hasText: FOCUS[0] }).last();
    for (const title of FOCUS) await expect(songs).toContainText(title);
    await expect(app.page.getByText(app.t("Couldn't load the setlist"))).toHaveCount(0);
    const db = await app.readDb();
    const reh = db.events.find((e) => e.title === WEEKLY)!;
    expect(db.setlist_songs.filter((s) => s.setlist_id === reh.setlist_id)).toHaveLength(3);
    await app.check('setlist sheet, loaded after Try again');
    if (process.env.URG_SHOTS) await app.page.screenshot({ path: `${process.env.URG_SHOTS}/233-sheet-retried-${test.info().project.name}.png` });
  });

  // Review of 233 (item 6): the cards on the event page said the opposite of
  // the sheet ("No songs picked for this rehearsal yet."). They say it
  // couldn't load, with Try again, and Try again shows it is loading.
  test('@smoke 233 review: the focus songs card says it could not load, Try again loads them', async ({ app }) => {
    await failFromStart(app);
    await openWithFocusSongs(app);
    await openEvent(app, WEEKLY);
    const detail = eventDetail(app);
    const card = detail.getByRole('alert').filter({ hasText: app.t("Couldn't load the setlist") });
    await expect(card).toBeVisible();
    await expect(detail.getByText(app.t('No songs picked for this rehearsal yet.'))).toHaveCount(0);
    await card.scrollIntoViewIfNeeded();
    await app.check('focus songs card, the setlist did not load');
    await shot(app, '233-focus-card-error');

    await setlistReads(app, 'slow');
    await card.getByRole('button', { name: app.t('Try again') }).click();
    await expect(detail.getByText(app.t('LOADING…')).first()).toBeVisible();
    await expect(detail.getByText(FOCUS[0]).first()).toBeVisible();
    await expect(detail.getByText(app.t("Couldn't load the setlist"))).toHaveCount(0);
    await shot(app, '233-focus-card-retried');
  });

  test('@smoke 233 review: the gig setlist card and tab say it could not load, with no count', async ({ app }) => {
    await failFromStart(app);
    await app.open();
    await openEvent(app, SEED.gigToday);
    const detail = eventDetail(app);
    const tabs = detail.getByRole('tablist', { name: app.t('Gig workspace') });
    if (await tabs.count()) await tabs.getByRole('tab', { name: app.t('SETLIST'), exact: true }).click();
    const card = detail.getByRole('alert').filter({ hasText: app.t("Couldn't load the setlist") }).filter({ visible: true });
    await expect(card).toBeVisible();
    await expect(detail.getByText(app.t('NO SETLIST ASSIGNED'))).toHaveCount(0);
    await expect(detail.getByText(app.t('SETLIST · {count}', { count: 0 }))).toHaveCount(0);
    await expect(detail.getByText(app.t('{count} songs', { count: 0 }), { exact: true })).toHaveCount(0);
    await card.scrollIntoViewIfNeeded();
    await app.check('gig setlist, the setlist did not load');
    await shot(app, '233-gig-setlist-error');

    await setlistReads(app, 'ok');
    await card.getByRole('button', { name: app.t('Try again') }).click();
    await expect(detail.getByText(app.t("Couldn't load the setlist"))).toHaveCount(0);
    await expect(detail.getByText(app.t('NO SETLIST ASSIGNED'))).toHaveCount(0);
    await shot(app, '233-gig-setlist-retried');
  });
});
