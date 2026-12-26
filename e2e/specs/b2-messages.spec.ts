import { test, expect, type App } from '../fixtures';
import { actionError, expectNoRawServerText, setWriteFaults, shot, toast } from '../support/b2';
import { escapeRe, eventDetail, openCreate, openEvent, pickGigDate, SEED } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { itemForm, openDetails } from '../support/gear';

/**
 * Dec 20 feedback, block 2 "Messages": a new thing opens from its toast; a
 * refused save is never "Saved" and says so in words, by its button, with
 * Try again; the server's own text never reaches the screen.
 */

const visible = (app: App, name: string | RegExp, exact = true) =>
  app.page.getByRole('button', { name, exact }).filter({ visible: true });

test('@smoke 113: a new rehearsal says "Rehearsal created" with Open, and Open shows it', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  const notBooked = app.page.getByText(app.t('Not booked yet'), { exact: true }).filter({ visible: true }).first();
  const next = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Next'))}$`, 'i') }).filter({ visible: true });
  // The phone's wizard starts on the roster; a tablet's composer has everything in one screen.
  await expect(notBooked.or(next.last())).toBeVisible();
  if (!(await notBooked.count())) {
    await next.last().click();
    await app.settle();
  }
  await notBooked.click();
  // A new rehearsal starts on tomorrow: a date is picked only when none is set.
  const pickDate = app.page.getByRole('button', { name: app.t('Select rehearsal date…') }).filter({ visible: true });
  if (await pickDate.count()) {
    await pickDate.first().click();
    await pickGigDate(app);
    const select = app.t('Select {date}', { date: '@@' }).split('@@');
    await visible(app, new RegExp(`^${escapeRe(select[0])}.+${escapeRe(select[1] ?? '')}$`), false).last().click();
    await app.settle();
  }
  const create = visible(app, app.t('Create rehearsal')).or(visible(app, app.t('Schedule rehearsal')));
  for (let i = 0; i < 3 && !(await create.count()) && (await next.count()); i++) {
    await next.last().click();
    await app.settle();
  }
  await create.last().click();

  const created = toast(app, 'Rehearsal created');
  await expect(created).toBeVisible();
  await shot(app, '113-rehearsal-created');
  await created.getByRole('button', { name: app.t('OPEN'), exact: true }).click();
  await app.settle();
  await expect(eventDetail(app)).toBeVisible();
  await app.check('new rehearsal opened from the toast');
});

test.describe('band details save refused', () => {
  const editBand = async (app: App) => {
    await openHub(app);
    const band = app.page.getByRole('region', { name: app.t('Current band') });
    await band.getByRole('button', { name: app.t('Edit band details'), exact: true }).click();
    const form = band.locator('form');
    await expect(form.getByRole('button', { name: app.t('Save details') })).toBeVisible();
    await app.settle();
    return form;
  };

  test('@smoke 270/276: no "Saved", an error by Save with Try again, the form stays', async ({ app }) => {
    const form = await editBand(app);
    await form.locator('#hub-band-name').fill('Velvet Static NYC');
    await setWriteFaults(app, { bands: 'zero' });
    await form.getByRole('button', { name: app.t('Save details') }).click();
    await expect(actionError(app, /not saved/i, form)).toBeVisible();
    // All of it on screen: it opens above Save, and was cut at the bottom of the tablet and the open Duo.
    await expect(form.getByRole('button', { name: app.t('Try again'), exact: true })).toBeInViewport({ ratio: 1 });
    await expect(toast(app, /^Saved$/)).toHaveCount(0);
    await expect(form.locator('#hub-band-name')).toHaveValue('Velvet Static NYC');
    await expectNoRawServerText(app);
    await shot(app, '270-band-details-refused');
    await app.check('band details refused');

    // The server is back: Try again saves it.
    await setWriteFaults(app, {});
    await form.getByRole('button', { name: app.t('Try again'), exact: true }).click();
    await expect(form).toBeHidden({ timeout: 15_000 });
    expect((await app.readDb()).bands[0].name).toBe('Velvet Static NYC');
  });
});

test.describe('a gig answer refused', () => {
  test.use({ role: 'member' });

  test('@smoke 271: Accept refused keeps the gig open with the error, and Accept again works', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) m.status = 'pending';
      db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
    });
    await openEvent(app, SEED.wedding);
    await setWriteFaults(app, { event_members: 'refuse' });
    await app.page.getByRole('button', { name: app.t("I'm in"), exact: true }).click();
    const error = app.page.locator('[data-bw-toast-live="alert"] .bw-toast, [data-bw-action-error]').filter({ visible: true }).first();
    await expect(error).toBeVisible();
    await expect(eventDetail(app)).toBeVisible();
    // Back to the question: nothing on the page says "Going" (77).
    await expect(eventDetail(app).getByTestId('ed-gig-answered')).toHaveCount(0);
    await expectNoRawServerText(app);
    // The error stays, so it never sits on the bar it is about.
    // Once it has slid in.
    await expect
      .poll(async () => {
        const bar = (await eventDetail(app).getByTestId('ed-answer-bar').boundingBox())!;
        const box = (await error.boundingBox())!;
        return bar.y - (box.y + box.height);
      }, { message: 'the error ends above the answer bar' })
      .toBeGreaterThanOrEqual(0);
    await shot(app, '271-accept-refused');
    await app.check('gig Accept refused');

    await setWriteFaults(app, {});
    await app.page.getByRole('button', { name: app.t("I'm in"), exact: true }).click();
    await expect(app.page.getByText(app.t("You're in")).first()).toBeVisible();
    // Case 77: the gig stays open on the answer.
    await expect(eventDetail(app).getByTestId('ed-gig-answered').first()).toBeVisible();
  });
});

test('@smoke 316: a gear save refused says it in words, with no database text', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  await visible(app, app.t('Edit {name}', { name: 'Shure SM58' })).first().click();
  const form = itemForm(app, 'Shure SM58');
  await openDetails(app, form);
  const where = form.getByLabel(app.t('Location / who has it'));
  await expect(where).toBeVisible();
  await app.settle();
  await where.fill('Studio B, Brooklyn');
  await setWriteFaults(app, { inventory: 'refuse' });
  await form.getByRole('button', { name: app.t('Save changes'), exact: true }).click();
  await expect(actionError(app, app.t('Not saved. Only band admins can do this.'), form)).toBeVisible();
  // A permission refusal: the way forward is an admin, not Try again.
  await expect(form.getByRole('button', { name: app.t('Ask an admin'), exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: app.t('Try again'), exact: true })).toHaveCount(0);
  await expect(app.page.getByText(/row-level security/i)).toHaveCount(0);
  await expectNoRawServerText(app);
  await expect(toast(app, /^Saved$/)).toHaveCount(0);
  await shot(app, '316-gear-refused');
  await app.check('gear save refused');
});
