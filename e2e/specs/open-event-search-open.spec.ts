import { test, expect } from '../fixtures';
import { eventDetail, openEvent, SEED, systemBack } from '../support/flows';

/**
 * openEvent with Search still open. An event opened from Search and then
 * closed (Back, or an answer that closes it) lands on the results, which
 * cover the Calendar: openEvent pressed the Calendar's Search button under
 * them and waited until it timed out ("RSVP (gig): INVITED → ACCEPT →
 * REOPEN", flaky on main and CI, when INVITED had opened the gig through
 * Search). It now looks for the event in the Search on screen.
 */

test.describe('open an event with Search still open', () => {
  test.use({ role: 'member' });

  test('openEvent finds the event in the Search that is open', async ({ app }) => {
    const { page } = app;
    await app.tab('Calendar');
    await page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
    await page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill(SEED.wedding);
    await app.settle();
    const search = page.getByRole('dialog', { name: app.t('Search events') }).last();
    await search.getByRole('button', { name: new RegExp(SEED.wedding, 'i') }).first().click();
    await expect(eventDetail(app)).toBeVisible();

    // Back from the event lands on the results, still open.
    await systemBack(app);
    await expect(eventDetail(app)).toBeHidden();
    await expect(search).toBeVisible();

    await openEvent(app, SEED.rehearsalTomorrow);
    await expect(eventDetail(app).getByText(SEED.rehearsalTomorrow, { exact: false }).first()).toBeVisible();
  });
});
