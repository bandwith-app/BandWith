import { test, expect, type App } from '../fixtures';
import { back, SEED, openEvent, eventDetail } from '../support/flows';

/**
 * Review of 2.0, point 19: somebody asked if they can play reads how far it is
 * before answering. Where they start from is typed once, and is theirs only.
 */
test.use({ role: 'member' });

const START = '118 Kent Ave, Brooklyn';
const shot = async (app: App, name: string) => {
  if (process.env.TRAVEL_SHOTS) await app.page.screenshot({ path: `${process.env.TRAVEL_SHOTS}/${name}-${test.info().project.name}.png` });
};

test('@smoke how far a gig is, beside the answer, on Home and in Settings', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const gig = db.events.find((e) => e.title === SEED.wedding)!;
    for (const m of db.event_members) if (m.event_id === gig.id && m.user_id === me) Object.assign(m, { status: 'pending', responded_at: null });
    db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
  });
  await app.tab('Home');
  // The last one: on the Duo in Laptop pose a hidden Home stays under the two halves.
  const turn = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  await expect(turn).toBeVisible();
  await expect(turn.getByRole('button', { name: app.t('How far is it?'), exact: true })).toHaveCount(1);
  await app.settle();
  await shot(app, 'travel-home-before');

  await openEvent(app, SEED.wedding);
  const bar = eventDetail(app).getByTestId('ed-answer-bar');
  const ask = bar.getByRole('button', { name: app.t('How far is it?'), exact: true });
  await expect(ask).toBeInViewport({ ratio: 1 });
  await app.settle();
  await shot(app, 'travel-gig-before');
  await ask.click();
  const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('Where you start from') }).last();
  await sheet.getByLabel(app.t('Address'), { exact: true }).fill(START);
  await app.settle();
  await app.check('where you start from');
  await shot(app, 'travel-start');
  await app.page.keyboard.press('Escape');
  if (!(await sheet.isVisible())) await ask.click();
  await sheet.getByLabel(app.t('Address'), { exact: true }).fill(START);
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toBeHidden();
  const line = bar.getByTestId('travel-line');
  await expect(line).toContainText(/\d+ (km|mi)$/);
  await expect(bar.getByRole('button', { name: app.t("I'm in"), exact: true })).toBeInViewport({ ratio: 1 });
  await app.settle();
  await app.check('answer bar with the travel');
  await shot(app, 'travel-gig');
  // It is on this device, never in the band's data.
  expect(JSON.stringify(await app.readDb())).not.toContain('Kent Ave');

  await back(app);
  await app.tab('Home');
  await expect(turn.locator('[data-turn="rsvp"]').filter({ hasText: SEED.wedding }).first()).toContainText(/\d+ (km|mi)/);
  await app.settle();
  await app.check('Home with the travel');
  await turn.locator('[data-turn="rsvp"]').filter({ hasText: SEED.wedding }).first().scrollIntoViewIfNeeded();
  await shot(app, 'travel-home');
});
