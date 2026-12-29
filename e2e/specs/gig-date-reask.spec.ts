import { test, expect, type App } from '../fixtures';
import { openEvent, eventOption, SEED } from '../support/flows';
import type { Locator } from '@playwright/test';
import { EVENT_IDS, editSheet, saveSheet } from '../support/event';

/**
 * Owner 12-16 (258): a confirmed gig's new date asks the musicians again. The
 * sheet says so before Save; once saved, everyone who said yes is back to
 * "not answered" (the editor keeps their own answer).
 */
/** Picks a shortcut day (Tomorrow / Weekend) in the sheet's date picker. */
async function pickDay(app: App, sheet: Locator, shortcut: 'Tomorrow' | 'Weekend') {
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t(shortcut), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
}
const ASKED = 'Everyone who said yes will be asked again for the new date.';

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

/**
 * Rehearsals too (owner 12-16). A one-off one: as a gig. A repeating one has
 * one answer per member for the series: the whole series moved asks it again;
 * "Only this date" asks the lineup of that date's copy, the series' answers stay.
 */
const me = (db: Record<string, any[]>) => db.profiles.find((p) => /^Leo/.test(String(p.full_name)))?.id;
const others = (db: Record<string, any[]>, eventId: string) =>
  db.event_members.filter((m) => m.event_id === eventId && m.user_id !== me(db));

async function editRehearsalDate(app: App, scope?: 'This date' | 'All dates') {
  await openEvent(app, SEED.rehearsalTomorrow);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  await pickDay(app, sheet, 'Weekend');
  if (scope) await sheet.getByRole('radio', { name: app.t(scope), exact: true }).click();
  // "This date" also has its own note (e4733adb1): the one about the lineup is read by its words.
  const note = sheet.getByRole('note').filter({ hasText: app.t(ASKED) });
  await expect(note).toHaveText(app.t(ASKED));
  await note.scrollIntoViewIfNeeded();
  await app.check(`rehearsal: the sheet says the lineup is asked again${scope ? ` (${scope})` : ''}`);
  await saveSheet(app, sheet);
}

async function oneOffRehearsal(app: App) {
  await editRehearsalDate(app);
  const db = await app.readDb();
  const rows = others(db, EVENT_IDS.weeklyRehearsal);
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) expect(r.status, String(r.user_id)).toBe('pending');
}

const makeWeekly = (app: App) =>
  app.editDb((db) => {
    const ev = (db.events as Record<string, unknown>[]).find((e) => e.title === SEED.rehearsalTomorrow);
    if (ev) {
      ev.is_recurring = true;
      ev.recurrence_rule = { frequency: 'weekly', interval: 1 };
    }
  });

test('a one-off rehearsal: a new date asks its lineup again', async ({ app }) => {
  await oneOffRehearsal(app);
});

test('a one-off rehearsal on the Duo @duo-book', async ({ app }) => {
  await oneOffRehearsal(app);
});

test.describe('a repeating rehearsal', () => {
  test.beforeEach(async ({ app }) => {
    await makeWeekly(app);
  });

  test('only this date: that date asks again, the series keeps its answers', async ({ app }) => {
    await editRehearsalDate(app, 'This date');
    const db = await app.readDb();
    const copy = db.events.find((e) => e.parent_event_id === EVENT_IDS.weeklyRehearsal);
    expect(copy, 'the one-off copy of that date').toBeTruthy();
    const moved = others(db, copy!.id as string);
    expect(moved.length).toBeGreaterThan(0);
    for (const r of moved) expect(r.status, String(r.user_id)).toBe('pending');
    for (const r of others(db, EVENT_IDS.weeklyRehearsal)) expect(r.status, String(r.user_id)).toBe('confirmed');
  });

  test('the whole series: every yes is asked again', async ({ app }) => {
    await editRehearsalDate(app, 'All dates');
    const db = await app.readDb();
    for (const r of others(db, EVENT_IDS.weeklyRehearsal)) expect(r.status, String(r.user_id)).toBe('pending');
  });
});
