import { test, expect, type App } from '../fixtures';
import { isWide, offerNextWeek, openPollBuilder, rehearsalPlace, rehearsalTitle, SEED, systemBack, wholeTurn } from '../support/flows';

/**
 * Rehearsal polls (#175): the poll builder's Back paths and discard sheet,
 * the venue autocomplete on its location, and fast voting on Home.
 */

const POLL_ID = '100005dc-0000-4000-8000-000000001500';

const builderTitle = (app: App) => app.page.getByRole('textbox', { name: app.t('Poll title'), exact: true }).filter({ visible: true }).first();
const discardSheet = (app: App) => app.page.getByRole('dialog').filter({ hasText: app.t('Discard this poll?') });

test.describe('poll builder', () => {
  // Phones and the Duo: the poll is its own page, with one way back.
  // Tablets build the poll in the one-screen composer (no step back).
  test.beforeEach(async ({ app }) => {
    test.skip(await isWide(app), 'tablets use the one-screen composer');
  });
  const backs: { name: string; go: (app: App) => Promise<void> }[] = [
    { name: 'header Back', go: (app) => app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click() },
    { name: 'Escape (system Back)', go: (app) => systemBack(app) },
  ];

  for (const b of backs) {
    // Owner L1 (Dec 15): rehearsal ↔ poll is one flow. Back takes the title
    // along to the rehearsal wizard without asking.
    test(`${b.name}: with a title typed it returns to the rehearsal wizard with that title, without asking`, async ({ app }) => {
      await openPollBuilder(app);
      await app.check('poll builder');
      await builderTitle(app).fill('Horn section run-through');
      await b.go(app);
      await expect(rehearsalTitle(app)).toHaveValue('Horn section run-through');
      await expect(builderTitle(app)).toBeHidden();
      await expect(discardSheet(app)).toHaveCount(0);
    });

    // What can't come along (more than one date) asks first.
    test(`${b.name}: with several dates added it asks first (Keep editing / Discard), then returns to the rehearsal wizard`, async ({ app }) => {
      await openPollBuilder(app);
      await builderTitle(app).fill('Horn section run-through');
      await offerNextWeek(app, [0, 1, 2, 3]);
      await b.go(app);
      await expect(discardSheet(app)).toBeVisible();
      await app.check('discard this poll?');
      await discardSheet(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).last().click();
      await expect(discardSheet(app)).toBeHidden();
      await expect(builderTitle(app)).toHaveValue('Horn section run-through');

      await b.go(app);
      await discardSheet(app).getByRole('button', { name: app.t('Discard'), exact: true }).click();
      await expect(rehearsalTitle(app)).toBeVisible();
      await expect(builderTitle(app)).toBeHidden();
    });
  }

  test('with nothing typed, Back returns to the rehearsal wizard without asking', async ({ app }) => {
    await openPollBuilder(app);
    await backs[0].go(app);
    await expect(rehearsalTitle(app)).toBeVisible();
    await expect(discardSheet(app)).toHaveCount(0);
  });

});

test('@smoke every day taken off: Publish poll is off, and the page says what to do', async ({ app }) => {
  await openPollBuilder(app);
  const publish = app.page.getByRole('button', { name: app.t('Publish poll'), exact: true }).filter({ visible: true }).first();
  await expect(publish).toBeEnabled();
  await offerNextWeek(app, []);
  await expect(app.page.getByText(app.t('No days yet. Tap the days above to offer them.')).filter({ visible: true }).first()).toBeVisible();
  await expect(publish).toBeDisabled();
  await app.check('Ask the band with no day');
  // One day back on: it can go out again.
  await app.page.getByRole('group', { name: app.t('Days to vote on'), exact: true }).filter({ visible: true }).first().getByRole('button').nth(1).click();
  await expect(publish).toBeEnabled();
});

test.describe('poll location', () => {
  test('the location field suggests venues while typing', async ({ app }) => {
    await openPollBuilder(app);
    const where = rehearsalPlace(app);
    await where.fill('Blackbox');
    const option = app.page.getByRole('option', { name: /Blackbox Studios/ });
    await expect(option).toBeVisible();
    await app.check('poll location suggestions');
    await option.click();
    await expect(where).toHaveValue(/Blackbox Studios/);
  });
});

test.describe('poll on Home', () => {
  const pad = (app: App, day: RegExp) =>
    app.page.getByRole('dialog').locator('[aria-pressed]').filter({ hasText: day }).first();

  const myVotes = async (app: App) => {
    const db = await app.readDb();
    return db.rehearsal_poll_votes
      .filter((v) => v.poll_id === POLL_ID && v.user_id === '10000001-0000-4000-8000-000000000001')
      .map((v) => String(v.option_id));
  };

  // Part U: Home lists the poll in "Your turn"; a tap on its name opens it in its sheet.
  const openFromHome = async (app: App) => {
    // 2.0: the dates are on the row; its name opens the whole poll.
    await wholeTurn(app);
    await app.page.locator('[data-turn="vote"] [data-card-primary]').filter({ visible: true }).first().click();
    await expect(app.page.getByRole('dialog').getByText(SEED.poll, { exact: false }).first()).toBeVisible();
  };

  test('fast taps: the pads follow at once and the last tap wins', async ({ app }) => {
    await openFromHome(app);
    const wed = pad(app, /25/);
    const thu = pad(app, /26/);
    // Wed: on, off, on → on. Thu: on, off → off.
    await wed.click();
    await thu.click();
    await wed.click();
    await thu.click();
    await wed.click();
    await expect(wed).toHaveAttribute('aria-pressed', 'true');
    await expect(thu).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => myVotes(app), { timeout: 15_000 }).toEqual(['100005e6-0000-4000-8000-000000001510']);
    await app.check('poll after fast votes');
  });

  test('the admin locks in a date: the rehearsal is on the calendar', async ({ app }) => {
    await openFromHome(app);
    await app.page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${app.t('Lock in')}$`, 'i') }).first().click();
    // Lock-in may ask for the room first; confirm whatever it needs, in that
    // sheet only: once it closes, Home's "CONFIRMED GIGS" also starts with
    // "Confirm" and would filter the calendar to gigs.
    const confirm = app.page.locator('[role="dialog"], [role="alertdialog"]').getByRole('button', { name: new RegExp(`^(${app.t('Lock in')}|${app.t('Confirm')}|${app.t('Lock in this date')}|${app.t('Confirm rehearsal')})`, 'i') });
    await expect
      .poll(async () => {
        const db = await app.readDb();
        const poll = db.rehearsal_polls.find((p) => p.id === POLL_ID);
        if (poll?.confirmed_event_id) return 'locked';
        if (await confirm.last().isVisible().catch(() => false)) await confirm.last().click().catch(() => {});
        return poll?.status;
      }, { timeout: 20_000 })
      .toBe('locked');
    await app.tab('Calendar');
    await expect(app.page.getByRole('button', { name: new RegExp(SEED.poll, 'i') }).first()).toBeVisible();
  });
});
