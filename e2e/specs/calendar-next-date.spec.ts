/**
 * A phone's Calendar opens on the whole month and the next date is in view without a scroll, its
 * day, title and time over the tab bar (12-28): in a month of five rows and of six, with an open
 * rehearsal poll and without one.
 */
import { test, expect, type App } from '../fixtures';
import { openWith } from '../support/rehearsal';

test.use({ autoOpen: false });

const PHONES = [
  [360, 740],
  [390, 844],
  [466, 678], // the Duo, closed
] as const;

/** Where the next date's title and time end, and where the tab bar starts. */
async function nextDate(app: App) {
  const card = app.page.getByTestId('upcoming-list').locator(':scope > *:not(h3)').filter({ visible: true }).first();
  await expect(card).toBeVisible();
  const time = card.getByText(/\d\s?(AM|PM)/).first();
  // The + stands a little over the bar: the line is its top.
  const bar = await app.page.locator('[data-tour="create"]').filter({ visible: true }).first().boundingBox();
  const line = await time.boundingBox();
  return { bottom: line!.y + line!.height, limit: bar!.y };
}

for (const polls of [true, false]) {
  test(`@phone-portrait-only the next date is in view under the whole month, ${polls ? 'with' : 'without'} an open poll`, async ({ app, page }) => {
    await openWith(app, polls ? () => {} : (db) => { db.rehearsal_polls = []; });
    for (const [width, height] of PHONES) {
      await page.setViewportSize({ width, height });
      await app.tab('Calendar');
      await app.settle();
      // The demo's November is six rows, December five: the month changes, the dates under it stay.
      for (const month of ['November', 'December']) {
        if (month === 'December') await app.button('Next month').click();
        await app.settle();
        const { bottom, limit } = await nextDate(app);
        expect(bottom, `${width}x${height}, ${month}`).toBeLessThanOrEqual(limit);
      }
      await app.button('Previous month').click();
      await app.tab('Home');
    }
  });
}
