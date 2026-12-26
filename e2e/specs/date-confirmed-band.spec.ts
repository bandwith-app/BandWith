import { test, expect } from '../fixtures';

/**
 * Codex audit 12-17 #11: a member's "Date confirmed" card (246) named only the
 * day, time and place; with two bands it could be acknowledged under the
 * wrong one. It says the band first.
 */
test.describe('member: a confirmed date names its band', () => {
  test.use({ role: 'member' });

  test('@smoke Your turn: band · day · time · place, and Got it', async ({ app }) => {
    await app.editDb((db, { me }) => {
      // The seed's accepted quote (the wedding, already a gig): 246 leaves the member a reminder.
      const q = db.quotes.find((x) => String(x.status) === 'accepted')!;
      (db.quote_date_reminders ||= []).push({ quote_id: q.id, user_id: me, acked_at: null });
      // 294: the gig's own lineup hears "Gig confirmed" from the gig; the card is for who was asked for the date and is not in it.
      db.event_members = db.event_members.filter((m) => !(m.event_id === q.converted_to_event_id && m.user_id === me));
    });
    const row = app.page.getByRole('button', { name: new RegExp(`^${app.t('Got it')}: .*, ${app.t('Date confirmed')}$`) }).filter({ visible: true }).last();
    await expect(row).toBeVisible();
    const card = app.page.getByTestId('your-turn').filter({ visible: true }).last();
    const db = await app.readDb();
    const q = db.quotes.find((x) => String(x.status) === 'accepted')!;
    const name = String(db.bands.find((b) => b.id === q.band_id)?.name);
    await expect(card).toContainText(name);
    await expect(card).toContainText(/Glenwood Manor, Rhinebeck/);
    const dir = process.env.BW_SHOTS_DIR;
    if (dir) await app.page.screenshot({ path: `${dir}/${test.info().project.name}-audit11-date-confirmed-band.png` });
    await app.check('Date confirmed with the band');
  });
});
