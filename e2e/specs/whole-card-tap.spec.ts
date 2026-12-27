import { test, expect, type App } from '../fixtures';
import { eventDetail, escapeRe, isWide, SEED } from '../support/flows';
import { openHub } from '../support/hub';
import { FOCUS, isLaptop, openWithFocusSongs, type SeedNote } from '../support/live';

/**
 * Owner, 11 Dec: "le card eventi, gigs, quote eccetera si aprono solo al tap
 * del pulsante mentre dovrebbero aprirsi anche al tocco dell'intera card".
 * A real tap on the card's body (not on its button) opens what the button
 * opens, on every device profile; a swipe over a card opens nothing.
 */

/** A tap on the element's own box, away from any button inside the card. */
async function tapBody(app: App, el: import('@playwright/test').Locator) {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  await app.page.mouse.click(box.x + Math.min(12, box.width / 4), box.y + box.height / 2);
}

test.describe('whole-card tap', () => {
  test('@smoke Home: a tap on the Next up card body opens the event (not Live, on the day)', async ({ app }) => {
    test.skip(isLaptop(), 'Duo Laptop pose: Home is the Band desk, whose gig poster is one big button');
    const card = app.page.getByTestId('next-up').filter({ visible: true }).first();
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-card-open', '');
    await tapBody(app, card.getByRole('heading').first());
    await app.settle();
    await expect(eventDetail(app)).toBeVisible();
    await expect(eventDetail(app)).toContainText(SEED.gigToday);
    await app.check('Next up card body → the event');
  });

  test('@smoke Home: a swipe that starts on the Next up card opens nothing', async ({ app }) => {
    test.skip(isLaptop(), 'Duo Laptop pose: Home is the Band desk');
    const card = app.page.getByTestId('next-up').filter({ visible: true }).first();
    await expect(card).toBeVisible();
    // Two panes (iPad landscape, Duo open) show the next event beside Home on
    // their own, so only one pane can tell a swipe that opened nothing.
    test.skip(
      (await isWide(app)) || test.info().project.name === 'duo-book',
      'two panes or pages: the next event opens beside Home by itself',
    );
    await app.settle();
    const before = await app.page.locator('.bw-event-detail').count();
    const box = (await card.getByRole('heading').first().boundingBox())!;
    const x = box.x + 12;
    const y = box.y + box.height / 2;
    await app.page.mouse.move(x, y);
    await app.page.mouse.down();
    await app.page.mouse.move(x, y - 40, { steps: 6 });
    await app.page.mouse.up();
    await app.settle();
    await expect(app.page.locator('.bw-event-detail')).toHaveCount(before);
  });
});

const LAST_WEEK: SeedNote[] = [
  { id: '20000000-0000-4000-8000-000000000c01', song: FOCUS[1], preset: 'tempo', body: 'Tempo: 96', forMe: true, byOther: true, daysBefore: 7 },
];

test.describe('whole-card tap, Your turn', () => {
  test.use({ role: 'member', autoOpen: false });

  test('@smoke Home: a tap on a Your turn row (not its button) does what the button says', async ({ app }) => {
    await openWithFocusSongs(app, undefined, LAST_WEEK);
    test.skip(isLaptop(), 'Duo Laptop pose: Home is the Band desk (action items are whole buttons)');
    const turn = app.page.getByTestId('your-turn').filter({ visible: true }).first();
    const more = turn.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
    if ((await turn.locator('[data-turn]').count()) >= 5 && (await more.isVisible())) await more.click();
    const row = turn.locator('[data-turn="practise"]', { hasText: FOCUS[1] });
    await expect(row).toBeVisible();
    await tapBody(app, row.getByText(FOCUS[1], { exact: true }));
    await app.settle();
    await expect(app.page.getByRole('group', { name: app.t('From rehearsals') })).toBeVisible();
    await app.check('Your turn row body → the song page');
  });
});

test.describe('whole-card tap, Band members', () => {
  test('@smoke Band members: a tap on the row padding opens the person; the … stays its own', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    const row = app.page.getByTestId('member-row').filter({ has: app.page.getByRole('button', { name: 'Open Marta C.' }) }).filter({ visible: true }).first();
    await expect(row).toBeVisible();
    // The … opens its Options, not the person.
    await row.getByRole('button', { name: /Marta C\./ }).last().click();
    await app.settle();
    await expect(app.page.locator('.bw-member-detail').filter({ hasText: 'Marta C.', visible: true })).toHaveCount(0);
    const options = app.page.getByRole('dialog', { name: app.t('Options') }).filter({ visible: true });
    await options.getByRole('button', { name: app.t('Close'), exact: true }).click();
    await expect(options).toHaveCount(0);
    await app.settle();
    // The row's own padding: the strip above the name, outside its button's box
    // (not the very corner: the row is rounded there).
    const box = (await row.boundingBox())!;
    const name = (await row.getByRole('button', { name: 'Open Marta C.' }).boundingBox())!;
    expect(name.y - box.y).toBeGreaterThan(8);
    await app.page.mouse.click(name.x + name.width / 2, box.y + (name.y - box.y) / 2);
    await app.settle();
    await expect(app.page.locator('.bw-member-detail').filter({ visible: true }).first()).toBeVisible();
    await app.check('member row padding → the person');
  });
});
