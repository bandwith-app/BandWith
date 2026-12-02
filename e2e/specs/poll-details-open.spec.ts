import { test, expect } from '../fixtures';
import { openPollDetails, toPollCards } from '../models/poll.steps.ts';
import { SEED } from '../support/flows';

/**
 * openPollDetails returns with the details open and still. They grow for
 * 0.2 s; a tap on Delete poll during that pressed the button and released
 * on the text it had moved over, so nothing opened ("Availability poll: …
 * PUBLISH → DELETE_POLL", about 1 run in 10).
 */
test.describe('poll details', () => {
  test.use({ role: 'admin' });

  test('openPollDetails waits until the details are fully open', async ({ app }) => {
    await toPollCards(app);
    await openPollDetails(app, SEED.poll);
    const del = app.page.getByRole('button', { name: app.t('Delete poll'), exact: true }).first();
    // The panel shows all of itself: not still growing under its clip.
    expect(await del.evaluate((el) => {
      const panel = el.closest('.overflow-hidden') as HTMLElement;
      return panel.offsetHeight >= panel.scrollHeight;
    })).toBe(true);
  });
});
