import { test, expect } from '../fixtures';
import { SEED_POLL, closePoll, openPoll, pollRow, pollSheet } from '../models/poll.steps.ts';
import { SEED } from '../support/flows';

/**
 * App 2.0: a poll is one row on the Calendar. Its sheet keeps all that the
 * card had for an admin: every date with who voted and Lock in, Delete poll.
 */
test.describe('poll row', () => {
  test.use({ role: 'admin' });

  test('@smoke the row opens everything the poll can do, and closes back to it', async ({ app }) => {
    await openPoll(app, SEED.poll);
    const sheet = pollSheet(app, SEED.poll);
    const dates = (await app.readDb()).rehearsal_poll_options.filter((o) => o.poll_id === SEED_POLL).length;
    await expect(sheet.getByRole('button', { name: app.t('Lock in'), exact: true })).toHaveCount(dates);
    await expect(sheet.getByRole('button', { name: app.t('Delete poll'), exact: true })).toBeVisible();
    await app.check('the whole poll');
    await closePoll(app, SEED.poll);
    await expect(pollRow(app, SEED.poll).or(app.page.getByRole('region', { name: app.t('Band desk') })).first()).toBeVisible();
  });
});
