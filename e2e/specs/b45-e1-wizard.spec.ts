import { test, expect, type App } from '../fixtures';
import { askTheBand, isWide, openCreate, openMonth, openRow, pickGigDate } from '../support/flows';

/**
 * Dec 20 feedback, block 4 piece E1 "Create", the wizards: a gig and a
 * rehearsal ask in the same order (what, when and where, who and fees, check
 * and create), a rehearsal's people, songs, cost and day survive the poll and
 * back, and an empty roster is allowed and explained. Every test saves the
 * screen it ends on (e2e/.results/shots/<case>-<device>.png).
 */

const shot = (app: App, name: string) =>
  app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
const project = () => test.info().project.name;
const next = (app: App) => app.page.getByRole('button', { name: app.t('Next'), exact: true }).filter({ visible: true }).last();

test('@smoke 96 a new gig on a phone: one page, day, time, place, name and who plays, then the optional rows', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  test.skip(await isWide(app), 'the tablet composer is one screen, already in this order');
  await openCreate(app, 'New gig');
  const page = app.page.getByTestId('gig-one-page').filter({ visible: true }).last();
  await expect(page).toBeVisible();
  await expect(next(app)).toHaveCount(0);
  // As read, not as drawn (the small labels are in capitals).
  const text = (await page.innerText()).replace(/\s+/g, ' ').toLowerCase();
  const order = ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who plays', 'Add only if you need it'].map((w) => text.indexOf(w.toLowerCase()));
  expect(order.every((n) => n >= 0), text).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  // Create is always in sight: without a day it says so, with one it says what can still be added.
  await expect(app.page.getByTestId('gig-date-needed').filter({ visible: true })).toHaveCount(1);
  await pickGigDate(app);
  await expect(app.page.getByTestId('gig-date-needed').filter({ visible: true })).toHaveCount(0);
  await expect(app.page.getByTestId('gig-still-missing').filter({ visible: true })).toHaveText(/^Still missing: the place/);
  await expect(app.page.getByRole('button', { name: 'Create gig' }).filter({ visible: true }).last()).toBeEnabled();
  await shot(app, '96-gig');
});

test('@smoke 96 a new rehearsal on a phone: one page, a day already proposed, then the optional rows', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  test.skip(await isWide(app), 'the tablet composer is one screen');
  await openCreate(app, 'New rehearsal');
  const page = app.page.getByTestId('rehearsal-one-page').filter({ visible: true }).last();
  await expect(page).toBeVisible();
  await expect(next(app)).toHaveCount(0);
  const text = (await page.innerText()).replace(/\s+/g, ' ').toLowerCase();
  const order = ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who comes', 'Not sure of the day?', 'Add only if you need it', 'Repeats', 'What to practice', 'To-dos & notes'];
  const at: number[] = [];
  for (const w of order) at.push(text.indexOf(w.toLowerCase(), at.length ? at[at.length - 1] : 0));
  expect(at.every((n) => n >= 0), text).toBe(true);
  // A day is there already, and the place the band usually rehearses in: nothing is missing. Without
  // the place it says so, and the rehearsal can still be created.
  const place = page.getByPlaceholder(app.t('Studio or address'));
  await expect(place).not.toHaveValue('');
  await expect(app.page.getByTestId('rehearsal-still-missing')).toHaveCount(0);
  await place.fill('');
  await expect(app.page.getByTestId('rehearsal-still-missing').filter({ visible: true })).toHaveText(/^Still missing: the place/);
  await expect(app.page.getByRole('button', { name: /^Create (rehearsal|and invite)$/ }).filter({ visible: true }).last()).toBeEnabled();
  await shot(app, '96-rehearsal');
});

// The tablet's composer: the phone's page of rows inside the columns, so the order is the phone's.
for (const [item, order] of [
  ['New gig', ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who plays', 'Add only if you need it', 'Live preview']],
  ['New rehearsal', ['Date', 'Starts', 'Ends', 'Place', 'Name', 'Who comes', 'Not sure of the day?', 'Add only if you need it', 'Live preview']],
] as const) {
  test(`@smoke 96 on a tablet ${item} asks in the same order, on one screen`, async ({ app }) => {
    test.skip(app.locale !== 'en', 'English copy');
    test.skip(!(await isWide(app)), 'phones and the Duo have the one page above');
    await openCreate(app, item);
    const composer = app.page.locator('[data-bw-composer]').filter({ visible: true }).last();
    await expect(next(app)).toHaveCount(0);
    const text = (await composer.innerText()).replace(/\s+/g, ' ').toLowerCase();
    const at: number[] = [];
    for (const w of order) at.push(text.indexOf(w.toLowerCase(), at.length ? at[at.length - 1] + 1 : 0));
    expect(at.every((n) => n >= 0), text).toBe(true);
    await expect(composer.getByRole('button', { name: item.replace('New', 'Create') })).toBeInViewport();
    await shot(app, item === 'New gig' ? '96-gig' : '96-rehearsal');
  });
}

/** From the poll back to the rehearsal: its own button in the tablet's composer, Back on phones. */
async function backToWizard(app: App) {
  const direct = app.page.getByRole('button', { name: app.t('Schedule directly') }).filter({ visible: true });
  if (await direct.count()) await direct.first().click();
  else await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
}

/** "New rehearsal" on its roster: behind Who comes on the one page; the composer shows it. */
async function rosterOf(app: App) {
  await openRow(app, 'Who comes');
  const roster = app.page.getByText(/^Band roster/).or(app.page.getByRole('heading', { name: /^Who.s invited/ })).filter({ visible: true }).first();
  await expect(roster).toBeVisible();
  // Phones show four people first: show them all.
  const more = app.page.getByRole('button', { name: /^\+ \d+ more$/ }).filter({ visible: true });
  if (await more.count()) await more.first().click();
  // The roster's people (rows of the list), not the session tiles above it.
  return app.page.locator('li > button[aria-pressed="true"]').filter({ visible: true });
}

test('@smoke 106 a rehearsal roster can be left empty, and says why', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  // A band with no singer: the admin plays keys here.
  await app.editDb((db, { me }) => {
    for (const m of db.band_members) if (m.user_id === me) m.instrument = 'Keys';
    for (const p of db.profiles) if (p.id === me) p.instrument = 'Keys';
  });
  await openCreate(app, 'New rehearsal');
  await openRow(app, 'Who comes');
  await app.page.getByRole('radio', { name: /^Vocals/ }).or(app.page.getByRole('button', { name: /^Vocals/ })).filter({ visible: true }).first().click();
  const picked = await rosterOf(app);
  // Nobody sings: nobody is picked, and the roster says so (not the whole band, silently).
  await expect(picked).toHaveCount(0);
  const note = app.page.getByTestId('roster-nobody').filter({ visible: true }).first();
  await expect(note).toContainText('Nobody sings in this band yet. Pick people one by one.');
  // One picked, then unticked: still nobody, never everyone again.
  const first = app.page.locator('li > button[aria-pressed="false"]').filter({ hasText: /Marta/ }).filter({ visible: true }).first();
  await first.click();
  await expect(picked).toHaveCount(1);
  await picked.first().click();
  await expect(picked).toHaveCount(0);
  await expect(note).toBeVisible();
  await note.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '106-empty');
});

test('@smoke 104 people and cost set in New rehearsal reach the poll, and come back', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English copy');
  await openCreate(app, 'New rehearsal');
  const picked = await rosterOf(app);
  // Leave two people on (you and one more).
  for (let i = 0; i < 8 && (await picked.count()) > 2; i++) await picked.last().click();
  await expect(picked).toHaveCount(2);
  await openRow(app, 'Room cost');
  await app.page.getByRole('radio', { name: app.t('Paid') }).filter({ visible: true }).first().click();
  await app.page.getByLabel(app.t('Total studio cost')).filter({ visible: true }).first().fill('40');
  await askTheBand(app);
  // Each on its own row; a tablet has them open, in its cards.
  if (await isWide(app)) {
    await expect(app.page.getByText(/^2 of \d+$/).filter({ visible: true }).first()).toBeVisible();
    const cost = app.page.getByLabel(app.t('Room cost'), { exact: true }).filter({ visible: true }).first();
    await expect(cost).toHaveValue('40');
    await cost.scrollIntoViewIfNeeded();
  } else {
    await expect(app.page.getByTestId('poll-who').filter({ visible: true })).toContainText('2 musicians');
    const cost = app.page.getByTestId('poll-cost').filter({ visible: true });
    await expect(cost).toContainText(/\$40\b/);
    await cost.scrollIntoViewIfNeeded();
  }
  await app.settle();
  await shot(app, '104-poll');
  // The live preview (tablets): no word of the title is cut in two.
  // Unnamed, it is shown as the rehearsal it will make (walk 2 B5).
  const title = app.page.locator('h3').filter({ hasText: new RegExp(`^${app.t('Rehearsal')}$`) }).filter({ visible: true }).first();
  if (await isWide(app)) {
    const broken = await title.evaluate((el) => {
      const text = el.firstChild as Text;
      return (text.data.match(/\S+/g) ?? []).filter((w) => {
        const r = document.createRange();
        const at = text.data.indexOf(w);
        r.setStart(text, at);
        r.setEnd(text, at + w.length);
        return r.getClientRects().length > 1;
      });
    });
    expect(broken).toEqual([]);
  }
  // Back to Schedule directly: the same two, the same cost.
  await backToWizard(app);
  const back = await rosterOf(app);
  await expect(back).toHaveCount(2);
  await openRow(app, 'Room cost');
  await expect(app.page.getByLabel(app.t('Total studio cost')).filter({ visible: true }).first()).toHaveValue('40');
});

test('@smoke 301 the day picked for a rehearsal survives the poll and back', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English day names');
  await app.tab('Calendar');
  await openMonth(app);
  // Laptop pose: the Planner's days are grid cells, with Rehearsal in its day panel.
  const day = app.page.getByRole(project() === 'duo-laptop' ? 'gridcell' : 'button', { name: /^Friday, November 27/ }).filter({ visible: true }).first();
  await day.scrollIntoViewIfNeeded();
  await day.click();
  await app.page.getByRole('button', { name: /^Rehearsal$/ }).filter({ visible: true }).last().click();
  await app.settle();
  await askTheBand(app);
  await backToWizard(app);
  const friday = app.page.getByText(/Fri, Nov 27/).filter({ visible: true }).first();
  await expect(friday).toBeVisible();
  await expect(app.page.getByText(/Tue, Nov 17/).filter({ visible: true })).toHaveCount(0);
  await shot(app, '301-day');
});
