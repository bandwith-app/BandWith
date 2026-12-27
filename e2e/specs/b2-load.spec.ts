import { test, expect } from '../fixtures';
import { loadFailed, readFaultsFromStart, setReadFaults, shot } from '../support/b2';
import { escapeRe, eventDetail, isWide, openEvent, SEED } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { WEEKLY, openWithFocusSongs } from '../support/live';

/**
 * Dec 20 feedback, block 2 "Couldn't load": a read that fails says so, with
 * Try again, and never shows the empty state ("Nothing scheduled", "No files
 * yet", "Invite first member") as if the data were empty.
 */

const tryAgain = (app: Parameters<typeof loadFailed>[0], box: ReturnType<typeof loadFailed>) =>
  expect(box.getByRole('button', { name: app.t('Try again'), exact: true })).toBeVisible();

test.describe('a read fails from the first load', () => {
  test.use({ autoOpen: false });

  test('@smoke 87: Calendar says it couldn’t load, not "Nothing scheduled"', async ({ app }) => {
    await readFaultsFromStart(app, { events: 'fail' });
    await app.open();
    await app.tab('Calendar');
    const box = loadFailed(app, 'Couldn’t load your calendar');
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    await expect(app.page.getByText(app.t('Nothing scheduled'))).toHaveCount(0);
    await shot(app, '87-calendar-load-failed');
  });

  test('@smoke 232: the rehearsal card says the setlist couldn’t load, not "No songs picked"', async ({ app }) => {
    await readFaultsFromStart(app, { setlist_songs: 'fail' });
    await openWithFocusSongs(app);
    await openEvent(app, WEEKLY);
    // The rehearsal page has its own setlist error card (an alert with Try again).
    const box = app.page.getByRole('alert').filter({ hasText: app.t("Couldn't load the setlist") }).filter({ visible: true }).first();
    await box.scrollIntoViewIfNeeded();
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    await expect(eventDetail(app).getByText(app.t('No songs picked for this rehearsal yet.'))).toHaveCount(0);
    await shot(app, '232-rehearsal-setlist-load-failed');
  });

  test('@smoke 252: Band files says it couldn’t load, not "No files yet"', async ({ app }) => {
    await readFaultsFromStart(app, { band_files: 'fail' });
    await app.open();
    await openHubPage(app, 'Band files');
    const box = loadFailed(app, 'Couldn’t load your files');
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    await expect(app.page.getByText(/No files yet/)).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Add files'), exact: true })).toHaveCount(0);
    await shot(app, '252-band-files-load-failed');
  });

  test('@smoke 263: a gig’s gear kit says the gear couldn’t load instead of vanishing', async ({ app }) => {
    await readFaultsFromStart(app, { gear_kits: 'fail' });
    await app.open();
    await openEvent(app, SEED.wedding);
    // Tablets: the gear is in the Rider & stage tab, in the gig's own pane.
    if (await isWide(app)) await app.page.getByRole('tab', { name: app.t('RIDER & STAGE') }).click();
    // Phones and the Duo: the tile keeps its place and says so; what failed, and Try again, are behind it.
    else {
      const tile = app.page.getByTestId('tile-kit').filter({ visible: true }).last();
      await expect(tile).toContainText(app.t('Not loaded'));
      await tile.click();
      await app.settle();
    }
    const box = loadFailed(app, 'Couldn’t load the gear');
    await box.scrollIntoViewIfNeeded();
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    await shot(app, '263-gig-gear-load-failed');
  });
});

test.describe('a read fails when the page opens', () => {
  test('@smoke 172: a new contract says the gigs couldn’t load, with no gig to pick', async ({ app }) => {
    await openHub(app);
    await setReadFaults(app, { events: 'fail' });
    await app.page.locator('.bw-pane-hub').getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Contracts & docs'))}`, 'i') }).first().click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('New contract'), exact: true }).filter({ visible: true }).first().click();
    const box = loadFailed(app, 'Couldn’t load your gigs');
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    // No gig to pick; a contract with no gig can still be written.
    await expect(app.page.getByTestId('contract-gig-picker').getByRole('listitem')).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: app.t('Without a gig'), exact: true }).filter({ visible: true })).toBeVisible();
    await shot(app, '172-contract-gigs-load-failed');
  });

  test('@smoke 212: Members says the band couldn’t load, not "No members yet"', async ({ app }) => {
    await openHub(app);
    const row = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first();
    await setReadFaults(app, { band_members: 'fail' });
    await row.click();
    await app.settle();
    const box = loadFailed(app, 'Couldn’t load your band');
    await expect(box).toBeVisible();
    await tryAgain(app, box);
    await expect(app.page.getByText(app.t('No members yet'))).toHaveCount(0);
    await expect(app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('Invite first member'))) })).toHaveCount(0);
    await shot(app, '212-members-load-failed');
  });

  test('@smoke 203: an invitation push whose invite is gone says so, instead of a plain Home', async ({ app }) => {
    await app.page.evaluate(() =>
      window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'invites', bandId: 'e2e00000-0000-4000-8000-00000000dead' } })),
    );
    const card = app.page.getByRole('dialog', { name: app.t('This invite expired') });
    await expect(card).toBeVisible();
    await shot(app, '203-invite-push-expired');
    // Pressed for real: on the Duo's Laptop pose Home's split covered the card.
    await card.getByRole('button', { name: app.t('Close'), exact: true }).last().click({ timeout: 5000 });
    await expect(card).toHaveCount(0);
  });
});
