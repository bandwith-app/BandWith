import { test, expect, type App } from '../fixtures';
import { openEvent, eventOption, SEED } from '../support/flows';
import { EVENT_IDS, editSheet, saveSheet } from '../support/event';

/**
 * Owner 12-16 (258): a confirmed gig's new date asks the musicians again. The
 * sheet says so before Save; once saved, everyone who said yes is back to
 * "not answered" (the editor keeps their own answer).
 */
async function moveTheWedding(app: App) {
  await openEvent(app, SEED.wedding);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  const note = sheet.getByRole('note');
  await expect(note).toHaveCount(0);

  // A new day: the picker's Tomorrow (the wedding is in 5 days).
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Tomorrow'), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
  await expect(note).toHaveText(app.t('Everyone who said yes will be asked again for the new date.'));
  await note.scrollIntoViewIfNeeded();
  await app.check('the sheet says the lineup is asked again');

  await saveSheet(app, sheet);
  const db = await app.readDb();
  const rows = db.event_members.filter((m) => m.event_id === EVENT_IDS.wedding);
  const me = db.profiles.find((p) => /^Leo/.test(String(p.full_name)))?.id;
  expect(rows.length).toBeGreaterThan(1);
  for (const r of rows) expect(r.status, String(r.user_id)).toBe(r.user_id === me ? 'confirmed' : 'pending');
  await app.check('gig after the new date: answers back to not answered');
}

test('a new date: the sheet says the lineup is asked again, and their yes goes back to not answered', async ({ app }) => {
  await moveTheWedding(app);
});

// The Duo in book posture (the sheet in one pane of two).
test('a new date asks the lineup again on the Duo @duo-book', async ({ app }) => {
  await moveTheWedding(app);
});
