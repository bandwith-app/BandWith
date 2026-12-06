import { test, expect, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';
import { openWith } from '../support/rehearsal';

/**
 * The stage manager of one event, given to a member (plans L4, migration
 * 219): an admin names a member on the gig's page; that member turns the
 * stage manager on in Live like an admin, on that gig only; a member not
 * named sees no control; admins always can.
 * Every device profile (@smoke): the row and its list are in the gig's page,
 * whose layout differs per orientation and posture.
 */

const TITLE = SEED.gigToday;
const OTHER_GIG = SEED.corporateGig;
/** Seed: the demo user is Leo M. (admin); Marta C. plays drums. */
const MARTA = '10000002-0000-4000-8000-000000000002';

/** Duo Laptop pose: Live is the floor wedge, a musician's screen with no stage manager controls. */
const isLaptop = () => test.info().project.name === 'duo-laptop';

const row = (app: App) => eventDetail(app).getByRole('group', { name: app.t('Stage manager'), exact: true }).filter({ visible: true }).first();
const liveDialog = (app: App, title: string) => app.page.getByRole('dialog', { name: app.t('Live: {title}', { title }) });
const turnOn = (app: App) => app.page.getByRole('button', { name: app.t('Stage manager: play audio here') }).filter({ visible: true });

async function openLive(app: App, title: string) {
  await app.button('Open Live', { exact: true }).first().click();
  await expect(liveDialog(app, title)).toBeAttached();
  await app.settle();
}

/** The stage manager's switch in Live: on the screen, or (Live v2, a song open) in Options. */
/** Live's own Options (a song open); never the gig page's, which sits under Live. */
const liveOptions = (app: App, title: string) =>
  liveDialog(app, title).getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first();

async function stageManagerSwitch(app: App, title: string) {
  if ((await turnOn(app).count()) > 0) return turnOn(app).first();
  const options = liveOptions(app, title);
  if (await options.isVisible().catch(() => false)) await options.click();
  return turnOn(app).first();
}

test.describe('Stage manager for one event: the admin names a member', () => {
  test('@smoke the gig page says who it is, the admin names Marta, and takes it back', async ({ app }) => {
    await openEvent(app, TITLE);
    const group = row(app);
    await group.scrollIntoViewIfNeeded();
    await expect(group).toContainText(app.t('Admins only'));
    await group.getByRole('button', { name: new RegExp(`^${app.t('Stage manager')}`) }).click();
    const list = group.getByRole('radiogroup', { name: app.t('Who is the stage manager') });
    await expect(list.getByRole('radio', { name: app.t('Admins only'), exact: true })).toHaveAttribute('aria-checked', 'true');
    // The band's members; never its admins (they always can).
    await expect(list.getByRole('radio', { name: 'Leo M.', exact: true })).toHaveCount(0);
    const marta = list.getByRole('radio', { name: 'Marta C.', exact: true });
    await marta.scrollIntoViewIfNeeded();
    await app.check('Gig page, stage manager list open');
    await marta.click();
    await expect(marta).toHaveAttribute('aria-checked', 'true');
    await expect(group.getByRole('button', { name: new RegExp(`^${app.t('Stage manager')}`) })).toContainText('Marta C.');
    // Saved on the event (what the server reads), and only on this one.
    await expect
      .poll(() =>
        app.page.evaluate(
          ([a, b]) => {
            const db = JSON.parse(localStorage.getItem('bw-demo-db-v7') || '{}');
            const of = (t: string) => db.events.find((e: { title: string }) => e.title === t)?.stage_manager_user_id ?? null;
            return [of(a), of(b)];
          },
          [TITLE, OTHER_GIG],
        ),
      )
      .toEqual([MARTA, null]);
    // Taken back.
    await list.getByRole('radio', { name: app.t('Admins only'), exact: true }).click();
    await expect(group.getByRole('button', { name: new RegExp(`^${app.t('Stage manager')}`) })).toContainText(app.t('Admins only'));
    await app.check('Gig page, stage manager back to admins only');
  });
});

test.describe('Stage manager for one event: the member named', () => {
  test.use({ autoOpen: false, role: 'member' });

  test('@smoke is told on the gig page, and turns the stage manager on in Live like an admin', async ({ app }) => {
    await openWith(app, (_db, ids) => {
      ids.byTitle('Rooftop Session').stage_manager_user_id = ids.me;
    });
    await openEvent(app, TITLE);
    const group = row(app);
    await group.scrollIntoViewIfNeeded();
    await expect(group).toContainText(app.t('You are the stage manager for this event'));
    await expect(group.getByRole('radio')).toHaveCount(0);
    await app.check('Gig page, the member named stage manager');
    test.skip(isLaptop(), 'the floor wedge is a musician’s screen at their feet: no stage manager controls there');
    await openLive(app, TITLE);
    const on = await stageManagerSwitch(app, TITLE);
    await expect(on).toBeVisible();
    await on.click();
    // Their own full screen, with their way out named for a member.
    const full = app.page.getByRole('dialog', { name: app.t('Stage manager'), exact: true });
    await expect(full).toBeVisible();
    await expect(full.getByRole('button', { name: app.t('Back to Live'), exact: true }).first()).toBeInViewport({ ratio: 1 });
    await expect(full.getByRole('button', { name: app.t('Back to admin'), exact: true })).toHaveCount(0);
    // Nothing that saves to the setlist (the admins'), and no plan prompt on stage.
    await expect(app.page.getByRole('button', { name: app.t('Play a song not in the setlist') })).toHaveCount(0);
    await app.check('Stage manager full screen, a member');
  });

  test('on another gig they are a member like any other: no control', async ({ app }) => {
    await openWith(app, (_db, ids) => {
      ids.byTitle('Rooftop Session').stage_manager_user_id = ids.me;
    });
    await openEvent(app, OTHER_GIG);
    await expect(eventDetail(app).getByRole('group', { name: app.t('Stage manager'), exact: true })).toHaveCount(0);
  });
});

test.describe('Stage manager for one event: a member not named', () => {
  test.use({ autoOpen: false, role: 'member' });

  test('@smoke sees nothing about it on the gig page, and no stage manager control in Live', async ({ app }) => {
    await openWith(app, (_db, ids) => {
      ids.byTitle('Rooftop Session').stage_manager_user_id = ids.byName('Marta C.').id;
    });
    await openEvent(app, TITLE);
    await expect(eventDetail(app).getByText(SEED.gigToday).first()).toBeVisible();
    await expect(eventDetail(app).getByRole('group', { name: app.t('Stage manager'), exact: true })).toHaveCount(0);
    test.skip(isLaptop(), 'the floor wedge is a musician’s screen at their feet: no stage manager controls there');
    await openLive(app, TITLE);
    await expect(turnOn(app)).toHaveCount(0);
    const options = liveOptions(app, TITLE);
    if (await options.isVisible().catch(() => false)) {
      await options.click();
      await expect(turnOn(app)).toHaveCount(0);
    }
  });
});
