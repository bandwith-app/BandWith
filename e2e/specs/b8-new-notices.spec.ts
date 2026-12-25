import { test, expect, type App } from '../fixtures';
import { openWith } from '../support/rehearsal';

/**
 * Block 8 of the 12-20 plan (migration 301): two notices the band never got.
 * - 255 / 292: new band files. One inbox line for the band ("2 new band
 *   files", the names under it); tapping it opens Band files for that band.
 * - 287: a poll deleted while open. "Poll cancelled", with the Poll label;
 *   there is nothing to open (the poll is gone), so its detail only closes.
 * The demo has no database triggers: the two rows are put in its inbox as
 * the server writes them.
 */

test.use({ autoOpen: false, role: 'member' });

/** The "after" screen for the device check (CI artifact e2e-shots-<shard>). */
const shot = (app: App, name: string) => {
  // The computer runs inside the phone project, at a computer's size.
  const where = (app.page.viewportSize()?.width ?? 0) >= 1400 ? 'computer' : test.info().project.name;
  return app.page.screenshot({ path: `e2e/.results/shots/${name}-${where}.png` });
};

const bell = (app: App) => app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true });

async function openWithNotices(app: App) {
  await openWith(app, (db, ids) => {
    const poll = db.notifications.find((n) => n.type === 'rehearsal_poll');
    const band = poll?.band_id;
    const now = Date.now();
    // The two files the notice names, in Band files as the upload left them.
    db.band_files = [
      ...(db.band_files ?? []),
      { id: '10000001-0000-4000-8000-00000000b8f1', band_id: band, name: 'Rider 2027.pdf', mime: 'application/pdf', size: 184_320,
        ref: `${band}/10000001-0000-4000-8000-00000000b8f1.pdf`, uploaded_by: ids.me, created_at: new Date(now - 61_000).toISOString(),
        updated_at: new Date(now - 61_000).toISOString() },
      { id: '10000001-0000-4000-8000-00000000b8f2', band_id: band, name: 'Stage plan.pdf', mime: 'application/pdf', size: 96_256,
        ref: `${band}/10000001-0000-4000-8000-00000000b8f2.pdf`, uploaded_by: ids.me, created_at: new Date(now - 60_000).toISOString(),
        updated_at: new Date(now - 60_000).toISOString() },
    ];
    db.notifications.push(
      {
        id: '10000001-0000-4000-8000-00000000b801', user_id: ids.me, band_id: band, type: 'band_files_added',
        title: '2 new band files', body: 'Rider 2027.pdf, Stage plan.pdf',
        data: { kind: 'band_files', band_id: band, files: [{ id: '10000001-0000-4000-8000-00000000b8f1', name: 'Rider 2027.pdf' }, { id: '10000001-0000-4000-8000-00000000b8f2', name: 'Stage plan.pdf' }] },
        read: false, priority: 'normal', archived: false, read_at: null, created_at: new Date(now - 60_000).toISOString(),
      },
      {
        id: '10000001-0000-4000-8000-00000000b802', user_id: ids.me, band_id: band, type: 'rehearsal_poll_cancelled',
        title: 'Poll cancelled: Extra rehearsal', body: 'Jonah cancelled this poll. Nothing to vote on.',
        data: { kind: 'poll_cancelled', poll_id: '10000001-0000-4000-8000-00000000b8ff', poll_title: 'Extra rehearsal' },
        read: false, priority: 'normal', archived: false, read_at: null, created_at: new Date(now - 120_000).toISOString(),
      },
    );
  });
  await bell(app).first().click();
  await app.settle();
}

async function bandFilesFromTheNotice(app: App) {
  await openWithNotices(app);
  const row = app.page.getByRole('button', { name: /2 new band files/ }).filter({ visible: true }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('Rider 2027.pdf, Stage plan.pdf');
  await expect(row).toContainText(app.t('Band files'));
  await app.check('inbox with new band files');
  await shot(app, '255-292-inbox');
  await row.click();
  await app.settle();
  const files = app.page.getByRole('dialog', { name: app.t('Band files'), exact: true });
  await expect(files).toBeVisible();
  // The files the notice named are there.
  await expect(files.getByText('Rider 2027.pdf').first()).toBeVisible();
  await expect(files.getByText('Stage plan.pdf').first()).toBeVisible();
  await app.check('Band files opened from the notice');
  await shot(app, '255-292-band-files');
}

async function pollCancelledOpensNothing(app: App) {
  await openWithNotices(app);
  const row = app.page.getByRole('button', { name: /Poll cancelled.*Extra rehearsal/ }).filter({ visible: true }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(app.t('Poll'));
  await row.click();
  await app.settle();
  // Its detail: what happened, and only a way back.
  await expect(app.page.getByText('Jonah cancelled this poll. Nothing to vote on.').filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByRole('button', { name: app.t('Vote now'), exact: true })).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: app.t('Vote on dates'), exact: true })).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: app.t('View proposal'), exact: true })).toHaveCount(0);
  await app.check('poll cancelled detail');
  await shot(app, '287-poll-cancelled');
}

test('@smoke "2 new band files" opens Band files', async ({ app }) => {
  await bandFilesFromTheNotice(app);
});

test('@smoke "Poll cancelled" reads as a poll and opens nothing', async ({ app }) => {
  await pollCancelledOpensNothing(app);
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

  test('255/292 on a computer screen', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one computer run is enough');
    await bandFilesFromTheNotice(app);
  });

  test('287 on a computer screen', async ({ app }) => {
    test.skip(test.info().project.name !== 'phone-portrait', 'one computer run is enough');
    await pollCancelledOpensNothing(app);
  });
});
