import { test, expect, type App } from '../fixtures';
import { SEED, openEvent, eventDetail } from '../support/flows';

/**
 * An admin who is in the lineup travels too: how far the gig is and when to
 * leave are on their page of it, only their own, and the tiles that run the gig
 * stay where they are.
 */
const START = '118 Kent Ave, Brooklyn';
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};

test('@smoke @desktop an admin who plays sets their start and reads when to leave', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  const tile = page.getByTestId('tile-travel');
  await expect(tile).toContainText(app.t('Add your start'));
  await tile.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, 'admin-travel-nostart');
  await tile.click();
  const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('Only you see this') });
  await sheet.getByLabel(app.t('Address'), { exact: true }).fill(START);
  // Every place found is inside the sheet, none cut by its foot (walk A2).
  const last = app.page.getByRole('option').last();
  await expect(last).toBeVisible();
  await app.settle();
  await shot(app, 'admin-travel-places');
  expect(await last.evaluate((el) => {
    const list = el.closest('[role="listbox"]')!.getBoundingClientRect();
    const sheet = el.closest('[role="dialog"]')!;
    const body = sheet.querySelector('.overflow-y-auto')!;
    body.scrollTop = body.scrollHeight;
    return el.closest('[role="listbox"]')!.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom && list.height > 0;
  })).toBe(true);
  await app.page.getByRole('option').first().click();
  const save = sheet.getByRole('button', { name: app.t('Save'), exact: true });
  await app.settle();
  if (await save.isVisible()) await save.click();
  await expect(sheet.getByRole('group', { name: app.t('Time to spare') })).toBeVisible();
  await app.settle();
  await app.check('getting there, for an admin who plays');
  await shot(app, 'admin-travel-sheet');
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(tile).toContainText(/\d/);
  await tile.scrollIntoViewIfNeeded();
  await app.settle();
  await app.check('the gig of an admin who plays');
  await shot(app, 'admin-travel');
  // On this device, never in the band's data.
  expect(JSON.stringify(await app.readDb())).not.toContain('Kent Ave');
});

test('an admin who is not in the lineup has no way there on it', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const gig = db.events.find((e) => e.title === SEED.wedding)!;
    db.event_members = db.event_members.filter((m) => !(m.event_id === gig.id && m.user_id === me));
  });
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  await expect(page.getByTestId('tile-lineup').or(page.getByRole('tab').first()).first()).toBeVisible();
  await expect(page.getByTestId('tile-travel')).toHaveCount(0);
});
