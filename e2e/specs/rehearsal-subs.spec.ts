import { test, expect, type App } from '../fixtures';
import { cancelThisDate, escapeRe, eventDetail, eventOption, leaveForm, openCreate, openEvent, openPollBuilder, openRow, SEED } from '../support/flows';
import { songsEdit } from '../support/event';
import { openPoll } from '../models/poll.steps.ts';
import { openHubPage } from '../support/hub';
import { isLaptop } from '../support/live';

/**
 * Rehearsals with subs (block 4-5, piece H1, Dec 20 feedback):
 * 120 the demo rehearsals have songs, notes and tasks.
 * 189 New rehearsal has a "Subs" group: the gig's booked sub is ticked.
 * 190 the gig lists its rehearsals ("Ivo M. invited") and adds one, filled in.
 * 191 the sub (on BandWith) reads the rehearsal: for which gig, its songs,
 *     "I'm in" / "I can't".
 * 231 New rehearsal starts from a saved setlist: its songs enter.
 * 234 a rehearsal is edited on its own page, never on the old Edit page.
 * 285 the sub answers the rehearsal poll for the gig; the admin picks the gig
 *     in the poll form and sees the subs' answers.
 * 284 a date taken off: a sub with no account and no email is listed for the admin
 *     at once, with no notice over the sheet; with nobody to tell, the notice
 *     with Undo stays; a date restored later is said again.
 * Demo band (New York): Leo M. (me); subs Luca T., Noa B., Ivo M.
 */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/${name}-${test.info().project.name}.png` });
}

test('120: the weekly rehearsal shows its songs, notes and tasks @smoke', async ({ app }) => {
  await openEvent(app, SEED.rehearsalTomorrow);
  const page = eventDetail(app);
  // 2.0: the songs are the page's own title, by its day.
  await expect(page.getByText(app.t('SONGS FOR TOMORROW')).first()).toBeAttached();
  await expect(page.getByText(app.t('No songs yet'), { exact: true })).toHaveCount(0);
  await expect(page.getByText('Superstition').first()).toBeVisible();
  await app.check('rehearsal with songs');
  await page.getByText('Superstition').first().scrollIntoViewIfNeeded();
  await shot(app, '120-weekly');
});

test('190: the wedding lists its rehearsal and Add a rehearsal starts one filled in (189 Subs) @smoke', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  const section = page.getByRole('region', { name: app.t('Rehearsals for this gig') });
  await section.scrollIntoViewIfNeeded();
  await expect(section).toContainText(app.t('{names} invited', { names: 'Ivo' }));
  await app.check('gig: rehearsals for this gig');
  await shot(app, '190-gig');
  await section.getByRole('button', { name: app.t('Add a rehearsal'), exact: true }).click();
  await app.settle();
  // Started from the gig: its row is open.
  const forGig = app.page.getByLabel(app.t('For a gig (optional)')).filter({ visible: true }).first();
  await expect(forGig).toHaveValue(/.+/);
  // The pill's own look, not WebKit's square select.
  await expect(forGig).toHaveCSS('appearance', 'none');
  await forGig.scrollIntoViewIfNeeded();
  await shot(app, '284-gig-picker');
  const subs = app.page.getByRole('group', { name: app.t('Subs') }).filter({ visible: true }).first();
  const ivo = subs.getByRole('button', { name: /Ivo M\./ });
  await expect(ivo).toHaveAttribute('aria-pressed', 'true');
  await ivo.scrollIntoViewIfNeeded();
  await app.check('new rehearsal: subs');
  await shot(app, '189-wizard');
});

test('191: the sub reads the rehearsal for the gig and answers it (285 poll) @smoke', async ({ app }) => {
  await openHubPage(app, 'Sub gigs');
  // The first request waiting stands open; this one is a row that opens its page.
  await app.page.locator('[data-hub-row]').filter({ hasText: app.t('New rehearsal') }).filter({ visible: true }).click();
  await app.settle();
  const card = app.page.getByTestId('deputy-pane');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText(app.t('For {gig}', { gig: 'Nutley Wedding' }));
  await expect(card.getByRole('button', { name: app.t("I'm in") })).toBeVisible();
  await app.check('sub: rehearsal card');
  await shot(app, '191-sub');
  // The poll is on the booked gig: its row, after this page on one column.
  // Its Back is on the page, or on the Duo's bar.
  if ((await card.getAttribute('role')) === 'dialog') {
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
    await expect(card).toHaveCount(0);
  }
  await app.page.locator('[data-hub-row]').filter({ hasText: 'Nutley Wedding' }).filter({ visible: true }).click();
  await app.settle();
  const poll = app.page.getByRole('group', { name: app.t('When can you rehearse?') }).first();
  await poll.scrollIntoViewIfNeeded();
  await poll.getByRole('button').first().click();
  await poll.getByRole('button', { name: app.t('Send my dates') }).click();
  await expect(poll).toContainText(app.t('Sent'));
  await shot(app, '285-sub-poll');
});

test('231: New rehearsal starts from a saved setlist @smoke', async ({ app }) => {
  await openCreate(app, 'New rehearsal');
  await openRow(app, 'What to practice');
  await app.page.getByRole('button', { name: app.t('Start from a saved setlist') }).filter({ visible: true }).first().click();
  await app.page.getByRole('button', { name: /Rooftop set/ }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(app.page.getByText(app.t('No songs yet'), { exact: true })).toHaveCount(0);
  await app.check('new rehearsal: songs from a saved setlist');
  await shot(app, '231-setlist');
});

test('234: a rehearsal is edited on its own page @smoke', async ({ app }) => {
  await openEvent(app, SEED.rehearsalTomorrow);
  const page = eventDetail(app);
  await page.getByText('Superstition').first().scrollIntoViewIfNeeded();
  const edits = songsEdit(app);
  if (await edits.count()) {
    await edits.first().click();
    await app.settle();
  }
  await expect(app.page.getByText(app.t('Edit rehearsal'), { exact: true })).toHaveCount(0);
  await app.check('rehearsal: setlist edit stays on the page');
  await shot(app, '234-rehearsal');
});

test('285: the poll form asks the gig’s subs too, and the band sees their answers @smoke', async ({ app }) => {
  await openPollBuilder(app);
  await openRow(app, 'For a gig');
  const forGig = app.page.getByLabel(app.t('For a gig (optional)')).filter({ visible: true }).first();
  await forGig.scrollIntoViewIfNeeded();
  const wedding = await forGig.locator('option', { hasText: SEED.wedding }).first().getAttribute('value');
  await forGig.selectOption(wedding!);
  const asked = app.page.getByText(app.t('{name} is asked for dates too.', { name: 'Ivo M.' })).filter({ visible: true }).first();
  await expect(asked).toBeVisible();
  await asked.scrollIntoViewIfNeeded();
  await app.check('poll form: for a gig');
  await shot(app, '285-poll-form');
});

test('285: the band sees what the gig’s subs answered @smoke', async ({ app }) => {
  await openPoll(app, SEED.poll);
  const subs = app.page.getByRole('region', { name: app.t('Subs') }).filter({ visible: true }).first();
  await subs.scrollIntoViewIfNeeded();
  await expect(subs).toContainText('Ivo M.');
  await expect(subs).not.toContainText(app.t('No answer yet'));
  await app.check('poll: the subs’ answers');
  await shot(app, '285-admin');
});

/** The weekly rehearsal with Noa B. asked: a sub with a phone and no email (or nobody). Then this date is deleted. */
async function deleteDateWithNoa(app: App, asked = true) {
  await app.editDb((db) => {
    const rows = db as Record<string, Record<string, unknown>[]>;
    const ev = rows.events.find((e) => e.title === SEED.rehearsalTomorrow)!;
    ev.is_recurring = true;
    ev.recurrence_rule = { frequency: 'weekly', interval: 1 };
    const noa = rows.band_deputies.find((d) => d.name === 'Noa B.')!;
    if (asked)     rows.deputy_requests.push({ ...rows.deputy_requests[0], id: '100005dc-0000-4000-8000-000000002299', event_id: ev.id, deputy_id: noa.id, deputy_name: 'Noa B.', role: 'Drums', token: '9'.repeat(64), status: 'available' });
  });
  await openEvent(app, SEED.rehearsalTomorrow);
  await cancelThisDate(app);
}
const tellSheet = (app: App, said: string) => app.page.getByRole('dialog').filter({ hasText: app.t(said, { name: 'Noa B.' }) });
const OFF = '{name} was not emailed. Tell them the date is off.';
const ON = '{name} was not emailed. Tell them the date is on again.';
const undoButton = (app: App) => app.page.getByRole('button', { name: app.t('Undo'), exact: true });

test('284: a date taken off, a sub we could not email is listed at once, with the message ready @smoke', async ({ app }) => {
  await deleteDateWithNoa(app);
  const sheet = tellSheet(app, OFF);
  // Well before the 8 s of the Undo notice: closing the app loses nothing.
  await expect(sheet).toBeVisible({ timeout: 5_000 });
  await expect(undoButton(app)).toHaveCount(0);
  await expect(app.page.getByText(app.t('Rehearsal date canceled'))).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await app.check('skipped date: who to tell');
  await shot(app, '284-tell');
});

test('284: nobody to tell, the notice with Undo stays and takes the date back @smoke', async ({ app }) => {
  await deleteDateWithNoa(app, false);
  await expect(undoButton(app)).toBeVisible();
  await app.page.waitForTimeout(2000);
  await expect(undoButton(app)).toBeVisible();
  await expect(tellSheet(app, OFF)).toHaveCount(0);
  await shot(app, '284-undo-notice');
  await undoButton(app).click();
  await expect(app.page.getByText(app.t('Rehearsal date restored'))).toBeVisible();
  await expect(app.page.getByRole('dialog').filter({ hasText: 'Noa B.' })).toHaveCount(0);
});

test('284: a date restored later, the sub who was told it was off is listed to hear it is on @smoke', async ({ app }) => {
  await deleteDateWithNoa(app);
  const off = tellSheet(app, OFF);
  await expect(off).toBeVisible({ timeout: 15_000 });
  await off.getByRole('button', { name: app.t('Done') }).click();
  await expect(off).toBeHidden();
  await openEvent(app, SEED.rehearsalTomorrow);
  const restore = eventDetail(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Restore {date}', { date: '' }).trim())}`) }).first();
  await restore.scrollIntoViewIfNeeded();
  await restore.click();
  const on = tellSheet(app, ON);
  await expect(on).toBeVisible();
  await expect(on.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  // No notice over it: the sheet itself says the date is on again.
  await expect(app.page.getByText(app.t('Rehearsal date restored'))).toHaveCount(0);
  await app.check('restored date: who to tell');
  await shot(app, '284-back');
});

test('a rehearsal deleted: the sub we could not email is listed with the message, before it goes (#743) @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const rows = db as Record<string, Record<string, unknown>[]>;
    const ev = rows.events.find((e) => e.title === SEED.rehearsalTomorrow)!;
    const noa = rows.band_deputies.find((d) => d.name === 'Noa B.')!;
    rows.deputy_requests.push({ ...rows.deputy_requests[0], id: '100005dc-0000-4000-8000-000000002298', event_id: ev.id, deputy_id: noa.id, deputy_name: 'Noa B.', role: 'Drums', token: '8'.repeat(64), status: 'available' });
  });
  await openEvent(app, SEED.rehearsalTomorrow);
  await eventOption(app, 'Delete this rehearsal');
  const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('{name} has no account. Tell them the rehearsal is off.', { name: 'Noa B.' }) });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'WhatsApp' })).toBeVisible();
  await app.check('rehearsal deleted: who to tell');
  await shot(app, '743-delete-tell');
  await sheet.getByRole('button', { name: app.t('Confirm delete') }).click();
  await app.settle();
  const db = await app.readDb();
  expect((db.events as Record<string, unknown>[]).some((e) => e.title === SEED.rehearsalTomorrow)).toBe(false);
});

test('a rehearsal for a gig: an admin asks the booked sub who is not asked yet (#743) @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const rows = db as Record<string, Record<string, unknown>[]>;
    const ev = rows.events.find((e) => e.title === SEED.rehearsalTomorrow)!;
    rows.deputy_requests = rows.deputy_requests.filter((r) => r.event_id !== ev.id);
  });
  await openEvent(app, SEED.rehearsalTomorrow);
  const section = eventDetail(app).getByRole('region', { name: app.t('Subs for this rehearsal') });
  await section.scrollIntoViewIfNeeded();
  const ask = section.getByRole('button', { name: app.t('Ask {name}', { name: 'Ivo M.' }) });
  await expect(ask).toBeVisible();
  await app.check('rehearsal: ask the gig’s subs');
  await shot(app, '743-ask');
  await ask.click();
  await app.settle();
  await expect(section).toHaveCount(0);
});

test('the sub’s list says a rehearsal repeats and that it is a new date (#743) @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const rows = db as Record<string, Record<string, unknown>[]>;
    const gig = rows.demo_deputy_gigs.find((g) => g.event_type === 'rehearsal')!;
    gig.repeats = { freq: 'weekly', every: 1, until: null };
    gig.new_date = true;
  });
  await openHubPage(app, 'Sub gigs');
  // The first request waiting stands open; this one is a row that opens its page.
  await app.page.locator('[data-hub-row]').filter({ hasText: app.t('New rehearsal') }).filter({ visible: true }).click();
  await app.settle();
  const card = app.page.getByTestId('deputy-pane');
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText(app.t('Every week'));
  await expect(card).toContainText(app.t('This is a new date. Can you make this one?'));
  await app.check('sub: a repeating rehearsal in the list');
  await shot(app, 'h1-sub-list');
});

test('the sub’s page says a rehearsal repeats and that it is a new date (#743) @smoke', async ({ app }) => {
  await app.page.goto('/deputy.html?t=demo&l=en');
  await expect(app.page.getByText(/^Every week until /)).toBeVisible();
  await expect(app.page.getByText('This is a new date. Can you make this one?')).toBeVisible();
  await expect(app.page.getByRole('button', { name: "I'm in" })).toBeVisible();
  // A rehearsal has a time, not a show.
  await expect(app.page.getByText('Time', { exact: true })).toBeVisible();
  await expect(app.page.getByText('Show', { exact: true })).toHaveCount(0);
  await shot(app, 'h1-sub-page');
});

test('a setlist’s own New rehearsal: its songs are in, and leaving at once goes back to it @smoke', async ({ app }) => {
  await openHubPage(app, 'Repertoire');
  await app.page.getByRole('tab', { name: new RegExp(`^${escapeRe(app.t('Setlists'))}`) }).or(app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Setlists'))}`) })).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: /Rooftop set/i }).filter({ visible: true }).last().click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).last().click();
  await app.settle();
  await app.page.getByRole('dialog').getByRole('button', { name: app.t('New rehearsal'), exact: true }).click();
  await app.settle();
  // One page on the phone, the composer on wide screens: the songs are counted on both.
  await expect(app.page.getByText(app.t('{count} songs', { count: 11 })).filter({ visible: true }).last()).toBeVisible();
  await shot(app, 'setlist-new-rehearsal');
  await leaveForm(app, 'rehearsal');
  await app.settle();
  await expect(app.page.getByText(app.t('Save this rehearsal as a draft?'))).toHaveCount(0);
  await expect(app.page.getByRole('heading', { name: /Rooftop set/i }).filter({ visible: true }).first()).toBeVisible();
});
