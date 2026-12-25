import { test, expect, type App } from '../fixtures';
import { isWide, openCreate, pickGigDate, openMonth } from '../support/flows';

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
const stepOf = (app: App, n: number, of: number) => app.page.getByText(new RegExp(`^Step ${n} of ${of}$`)).filter({ visible: true }).first();

/** Phone and Duo wizards: Next until `target` shows (a place is given on When and where). */
async function nextUntil(app: App, target: ReturnType<App['page']['locator']>, place?: string) {
  for (let i = 0; i < 4 && !(await target.isVisible().catch(() => false)); i++) {
    const venue = app.page.getByPlaceholder(app.t('Search venue or studio…')).filter({ visible: true }).first();
    if (place && (await venue.isVisible().catch(() => false)) && !(await venue.inputValue())) {
      await venue.fill(place);
      await app.page.keyboard.press('Escape');
    }
    await next(app).click();
    await app.settle();
  }
}

test('@smoke 96 a new gig asks what, when and where, who and fees, then check and create', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English step names');
  test.skip(await isWide(app), 'the tablet composer is one screen, already in this order');
  await openCreate(app, 'New gig');
  await expect(stepOf(app, 1, 4)).toBeVisible();
  await expect(app.page.getByRole('textbox', { name: app.t('Event title') }).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByText(app.t('Event date'), { exact: true }).filter({ visible: true })).toHaveCount(0);
  await next(app).click();
  await expect(stepOf(app, 2, 4)).toBeVisible();
  await pickGigDate(app);
  await next(app).click();
  await expect(stepOf(app, 3, 4)).toBeVisible();
  await expect(app.page.getByText(/^Musicians · \d+ of \d+$/).filter({ visible: true }).first()).toBeVisible();
  await next(app).click();
  await expect(stepOf(app, 4, 4)).toBeVisible();
  // The gig as it will be saved comes last, under the optional extras, right above Create.
  const summary = app.page.getByRole('button', { name: app.t('Edit date & venue'), exact: true }).filter({ visible: true }).first();
  const extras = app.page.getByRole('button', { name: /^To-dos & band notes/ }).filter({ visible: true }).first();
  const [s, e] = [await summary.boundingBox(), await extras.boundingBox()];
  expect(s && e && s.y > e.y, 'the summary is under the extras').toBe(true);
  await summary.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '96-gig');
});

test('@smoke 96 a new rehearsal asks in the same order', async ({ app }) => {
  test.skip(app.locale !== 'en', 'English step names');
  test.skip(await isWide(app), 'the tablet composer is one screen');
  await openCreate(app, 'New rehearsal');
  await expect(stepOf(app, 1, 4)).toBeVisible();
  await expect(app.page.getByRole('textbox', { name: app.t('Rehearsal title (optional)') }).filter({ visible: true }).first()).toBeVisible();
  // Who comes is asked after when and where, not first.
  await expect(app.page.getByText(/^Band roster · /).filter({ visible: true })).toHaveCount(0);
  const roster = app.page.getByText(/^Band roster · /).filter({ visible: true }).first();
  await nextUntil(app, roster, 'Blackbox');
  await expect(stepOf(app, 3, 4)).toBeVisible();
  await next(app).click();
  await app.settle();
  await expect(stepOf(app, 4, 4)).toBeVisible();
  await shot(app, '96-rehearsal');
});

/** The composer's numbered cards, by their number: the gig's five sit in two columns. */
const cards = async (app: App) => {
  const heads = await app.page.locator('section > div').filter({ visible: true, has: app.page.locator('h2') }).allInnerTexts();
  return heads.map((x) => x.trim().match(/^(\d)\s+(.+)/s)).filter((m) => m !== null)
    .sort((a, b) => Number(a[1]) - Number(b[1])).map((m) => m[2].split('\n')[0].trim());
};

for (const [item, order] of [
  ['New gig', ['Event', 'Date & time', 'Venue', 'Lineup', 'Fee']],
  ['New rehearsal', ['Session', 'Date & time', 'Place & cost']],
] as const) {
  test(`@smoke 96 on a tablet ${item} asks in the same order, on one screen`, async ({ app }) => {
    test.skip(app.locale !== 'en', 'English card names');
    test.skip(!(await isWide(app)), 'phones and the Duo ask step by step');
    await openCreate(app, item);
    const seen = (await cards(app)).map((x) => x.toLowerCase());
    expect(seen.slice(0, order.length), `cards on screen: ${seen.join(' | ')}`).toEqual(order.map((name) => name.toLowerCase()));
    await shot(app, item === 'New gig' ? '96-gig' : '96-rehearsal');
  });
}

/** From the poll back to the rehearsal: the tablet's mode switch, or Back on phones. */
async function backToWizard(app: App) {
  const direct = app.page.getByRole('radio', { name: app.t('Schedule directly') }).filter({ visible: true });
  if (await direct.count()) await direct.first().click();
  else await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
}

/** "New rehearsal" on its roster: the phone and Duo wizards go to Who and fees; the composer shows it. */
async function rosterOf(app: App) {
  const roster = app.page.getByText(/^Band roster/).or(app.page.getByRole('heading', { name: /^Who.s invited/ })).filter({ visible: true }).first();
  if (!(await roster.isVisible().catch(() => false))) await nextUntil(app, roster, 'Blackbox');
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
  await app.page.getByRole('radio', { name: app.t('Paid') }).filter({ visible: true }).first().click();
  await app.page.getByLabel(app.t('Total studio cost')).filter({ visible: true }).first().fill('40');
  // Back to the first step on phones, where the scheduling mode is.
  const mode = app.page.getByRole('radio', { name: app.t('Poll availability') }).filter({ visible: true }).first();
  for (let i = 0; i < 3 && !(await mode.isVisible().catch(() => false)); i++) {
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await app.settle();
  }
  await mode.click();
  await app.settle();
  const already = app.page.getByTestId('poll-already-set').filter({ visible: true }).first();
  await expect(already).toContainText(app.t('Already set'));
  await expect(already).toContainText('2 people');
  await expect(already).toContainText(/\$40\b/);
  await already.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, '104-poll');
  // The live preview (tablets): no word of the title is cut in two.
  const title = app.page.locator('h3').filter({ hasText: /rehearsal availability/i }).filter({ visible: true }).first();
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
  await app.page.getByRole('radio', { name: app.t('Poll availability') }).filter({ visible: true }).first().click();
  await app.settle();
  await backToWizard(app);
  const friday = app.page.getByText(/Fri, Nov 27/).filter({ visible: true }).first();
  await nextUntil(app, friday);
  await expect(friday).toBeVisible();
  await expect(app.page.getByText(/Tue, Nov 17/).filter({ visible: true })).toHaveCount(0);
  await shot(app, '301-day');
});
