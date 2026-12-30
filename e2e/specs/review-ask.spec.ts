import { test, expect } from '../fixtures';
import { openHub } from '../support/hub';

/**
 * The store's review card (lib/reviewAsk): the day after a gig, Home left alone. A browser has no
 * store, so the app is stood in for (lib/storeReview's development hook), which counts the asks.
 */
test('the day after a gig, Home left alone: the store is asked once', async ({ app }) => {
  const { page } = app;
  await page.addInitScript(() => {
    const g = globalThis as unknown as { __bwStoreReview: unknown; __bwReviewIdle: number; Date: DateConstructor };
    g.__bwReviewIdle = 1500;
    g.__bwStoreReview = {
      platform: 'ios',
      version: '9.9.9',
      ask: () => localStorage.setItem('bw-e2e-asked', String(Number(localStorage.getItem('bw-e2e-asked') ?? 0) + 1)),
    };
    if (!localStorage.getItem('bw-e2e-next-day')) return;
    // The next morning: 24 hours on from the moment the test lives at.
    const Then = g.Date;
    const Next = function (...args: unknown[]) {
      return args.length ? new (Then as unknown as new (...a: unknown[]) => Date)(...args) : new Then(Then.now() + 86_400_000);
    } as unknown as DateConstructor;
    Object.assign(Next, { now: () => Then.now() + 86_400_000, parse: Then.parse, UTC: Then.UTC });
    (Next as unknown as { prototype: Date }).prototype = Then.prototype;
    g.Date = Next;
  });
  const asked = () => page.evaluate(() => Number(localStorage.getItem('bw-e2e-asked') ?? 0));

  // Tonight's gig (Rooftop Session), no question waiting to be answered on the way, and a free day
  // after it: the demo's rehearsal tomorrow would take it.
  await app.editDb((db) => {
    db.events = db.events.filter((e) => e.title !== 'Weekly rehearsal');
    db.notifications.forEach((n) => (n.read = true));
  });
  await page.waitForTimeout(5000);
  expect(await asked(), 'the day of the gig').toBe(0);

  await page.evaluate(() => localStorage.setItem('bw-e2e-next-day', '1'));
  await page.reload();
  await expect.poll(asked, { timeout: 30_000 }).toBe(1);

  await page.reload();
  await page.waitForTimeout(6000);
  expect(await asked(), 'the same version again').toBe(1);
});

test('@desktop on a computer, "Leave a review" offers both stores in front of the page beside the list', async ({ app }, info) => {
  test.skip(info.project.name !== 'desktop', 'a phone or a tablet goes to its own store, with no sheet');
  const { page } = app;
  // The row is on the Band page's "You & settings" (2.0).
  await openHub(app, 'you');
  await page.getByRole('button', { name: /Leave a review/ }).click();
  for (const name of ['App Store', 'Google Play']) {
    // A trial click fails on a button something else is lying over.
    await page.getByRole('button', { name, exact: true }).click({ trial: true });
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Google Play', exact: true })).toBeHidden();
});
