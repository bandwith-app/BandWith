import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';

/**
 * Codex audit 12-17 #11: a member's "Date confirmed" card (246) named only the
 * day, time and place; with two bands it could be acknowledged under the
 * wrong one. It says the band first.
 */
test.describe('member: a confirmed date names its band', () => {
  test.use({ role: 'member' });

  test('Your turn: band · day · time · place, and Got it', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.tentativeGig)!;
      const q = db.quotes.find((x) => x.id === ev.quote_id || x.converted_to_event_id === ev.id)!;
      q.status = 'accepted';
      (db.quote_date_reminders ||= []).push({ quote_id: q.id, user_id: me, acked_at: null });
    });
    const row = app.page.getByRole('button', { name: `${app.t('Got it')}: ${app.t('Date confirmed')}` }).filter({ visible: true }).last();
    await expect(row).toBeVisible();
    const card = app.page.getByTestId('your-turn').filter({ visible: true }).last();
    const db = await app.readDb();
    const ev = db.events.find((e) => e.title === SEED.tentativeGig)!;
    const name = String(db.bands.find((b) => b.id === ev.band_id)?.name);
    await expect(card).toContainText(name);
    await expect(card).toContainText(/Blue Lantern, New York/);
    const dir = process.env.BW_SHOTS_DIR;
    if (dir) await app.page.screenshot({ path: `${dir}/${test.info().project.name}-audit11-date-confirmed-band.png` });
    await app.check('Date confirmed with the band');
  });
});
