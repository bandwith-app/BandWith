import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { back, SEED, openEvent, eventDetail, eventOptionRows, openEventOptions } from '../support/flows';
import { stageName } from '../support/live';

/**
 * Review of 2.0, points 1 to 3: the gig's page for who plays it. Days before it
 * is read, with no large button; on the day the way there, then Live.
 */
test.use({ role: 'member' });

const START = '118 Kent Ave, Brooklyn';
const shot = async (app: App, name: string) => {
  if (process.env.MEMBER_SHOTS) await app.page.screenshot({ path: `${process.env.MEMBER_SHOTS}/${name}-${test.info().project.name}.png` });
};
const toTop = (app: App, id: string) =>
  eventDetail(app).getByTestId(id).evaluate((e) => {
    e.style.scrollMarginTop = '90px';
    e.scrollIntoView({ block: 'start' });
  });

/** Where they start from, typed in the sheet the tile opens. */
async function startFrom(app: App) {
  await eventDetail(app).getByTestId('tile-travel').click();
  const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('Only you see this') });
  await sheet.getByLabel(app.t('Address'), { exact: true }).fill(START);
  const first = app.page.getByRole('option').first();
  await first.click();
  const save = sheet.getByRole('button', { name: app.t('Save'), exact: true });
  await app.settle();
  if (await save.isVisible()) await save.click();
  await expect(sheet.getByRole('group', { name: app.t('Time to spare') })).toBeVisible();
  return sheet;
}

test('@smoke days before: what concerns me, when to leave, and no large button', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  await expect(page.getByTestId('tile-play')).toContainText(app.t('{count} sets', { count: 3 }));
  await expect(page.getByTestId('gig-rehearsal')).toContainText('Blackbox Studios');
  await expect(page.getByTestId('ed-primary-bar')).toHaveCount(0);
  await app.settle();
  await shot(app, 'before-nostart');

  const sheet = await startFrom(app);
  await app.settle();
  await app.check('getting there');
  await shot(app, 'leave');
  const at = await page.getByTestId('tile-travel').innerText();
  await sheet.getByRole('button', { name: app.t('{count} min', { count: 30 }), exact: true }).click();
  await expect.poll(() => page.getByTestId('tile-travel').innerText()).not.toBe(at);
  // Told by the phone, once somebody wants it.
  const tell = sheet.getByRole('switch', { name: app.t('Tell me when to leave') });
  await expect(tell).not.toBeChecked();
  await tell.click();
  await expect(tell).toBeChecked();
  await tell.scrollIntoViewIfNeeded();
  await app.settle();
  await app.check('getting there, told when to leave');
  await shot(app, 'leave-notice');
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await app.settle();
  await app.check('the gig of who plays it');
  await shot(app, 'before');
  await toTop(app, 'gig-band-list');
  await app.settle();
  await shot(app, 'before-band');
  // On this device, never in the band's data.
  expect(JSON.stringify(await app.readDb())).not.toContain('Kent Ave');
  // "Live" is the word of the gig's day: before it, it is among the options.
  await expect((await openEventOptions(app)).locator('[data-action="live"]')).toBeVisible();
});

test('a time that changed is said on top until it is closed', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  const page = eventDetail(app);
  await expect(page.getByTestId('tile-play')).toBeVisible();
  await expect(page.getByTestId('gig-changed')).toHaveCount(0);
  await back(app);
  await app.editDb((db) => {
    db.events.find((e) => e.title === SEED.wedding)!.load_in_time = '14:00';
  });
  await openEvent(app, SEED.wedding);
  const card = page.getByTestId('gig-changed');
  await expect(card).toContainText(app.t('Load-in'));
  await expect(card).toBeInViewport({ ratio: 1 });
  await app.settle();
  await app.check('a gig that changed');
  await shot(app, 'changed');
  await card.getByRole('button', { name: app.t('Close'), exact: true }).click();
  await expect(card).toHaveCount(0);
});

test('@smoke on the day: the way there, and how to get in', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const page = eventDetail(app);
  await expect(page.getByTestId('ed-primary-bar').getByRole('button')).toContainText(app.t('Directions'));
  await expect(page.getByTestId('gig-getting-in')).toContainText('side door');
  const sheet = await startFrom(app);
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(page.getByTestId('leave-how')).toBeVisible();
  await app.settle();
  await app.check('the day of the gig');
  await shot(app, 'day');
  await toTop(app, 'gig-for-you');
  await app.settle();
  await shot(app, 'day-tonight');
});

test('from half an hour before the soundcheck the button is Live', async ({ app }) => {
  // The day's clock is fixed at ten: the gig's times come to it.
  await app.editDb((db) => {
    Object.assign(db.events.find((e) => e.title === SEED.gigToday)!, { load_in_time: '08:30', soundcheck_time: '10:15', start_time: '13:00', end_time: '15:30' });
  });
  await openEvent(app, SEED.gigToday);
  const live = eventDetail(app).getByTestId('ed-primary-bar').getByRole('button', { name: app.t('Open Live'), exact: true });
  await expect(live).toBeInViewport({ ratio: 1 });
  await app.settle();
  await shot(app, 'soundcheck');
  await live.click();
  await expect(app.page.getByRole('dialog', { name: stageName(app, SEED.gigToday) })).toBeVisible();
});

test('a rehearsal opened from the gig: Back is the gig again', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByTestId('gig-rehearsal').click();
  await expect(eventDetail(app).getByTestId('gig-rehearsal')).toHaveCount(0);
  await app.settle();
  await back(app);
  await expect(eventDetail(app).getByTestId('gig-rehearsal')).toBeVisible();
});

test('an address typed by hand: Enter leaves the suggestions, and Save is in reach', async ({ app }) => {
  await openEvent(app, SEED.wedding);
  await eventDetail(app).getByTestId('tile-travel').click();
  const sheet = app.page.getByRole('dialog').filter({ hasText: app.t('Only you see this') });
  const field = sheet.getByLabel(app.t('Address'), { exact: true });
  await field.fill(START);
  await expect(app.page.getByRole('option').first()).toBeVisible();
  await field.press('Enter');
  await expect(app.page.getByRole('option')).toHaveCount(0);
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet.getByRole('group', { name: app.t('Time to spare') })).toBeVisible();
});

test('@smoke a rehearsal before its day: Practice, and nobody asks where they start from', async ({ app }) => {
  await openEvent(app, SEED.rehearsalTomorrow);
  const bar = eventDetail(app).getByTestId('ed-primary-bar');
  await expect(bar.getByRole('button')).toContainText(app.t('Practice'));
  // Nobody is asked where they start from here.
  await expect(eventDetail(app).getByTestId('leave-line')).toHaveCount(0);
  await app.settle();
  await app.check('a rehearsal, before');
  await shot(app, 'rehearsal-before');
  await bar.getByRole('button').click();
  // The setlist's first song, on its page; Back is the rehearsal.
  await expect(eventDetail(app)).toBeHidden();
  await app.settle();
  await shot(app, 'rehearsal-practice');
  await back(app);
  await expect(bar.getByRole('button')).toContainText(app.t('Practice'));
});

test('@smoke a rehearsal on its day: when to leave, then Rehearse', async ({ app }) => {
  const bar = eventDetail(app).getByTestId('ed-primary-bar');
  // An hour before; where they start from was said on a gig.
  await app.page.evaluate((id) => localStorage.setItem(`bw:travel_start:${id}`, JSON.stringify({ label: '118 Kent Ave, Brooklyn' })), DEMO_USER_ID);
  const today = (start: string) =>
    app.editDb((db) => {
      Object.assign(db.events.find((e) => e.title === 'Weekly rehearsal')!, { event_date: '2026-11-16', date: '2026-11-16', start_time: start, end_time: '14:00' });
    });
  await today('12:30');
  await openEvent(app, SEED.rehearsalTomorrow);
  await expect(bar.getByRole('button')).toContainText(app.t('Practice'));
  await expect(eventDetail(app).getByTestId('leave-line')).toBeVisible();
  await app.settle();
  await app.check('a rehearsal, its day');
  await shot(app, 'rehearsal-leave');

  await today('10:25');
  await openEvent(app, SEED.rehearsalTomorrow);
  await expect(bar.getByRole('button')).toContainText(app.t('Rehearse'));
  await app.settle();
  await shot(app, 'rehearsal-now');
  await bar.getByRole('button').click();
  await expect(app.page.getByRole('dialog', { name: app.t('Rehearsal: {title}', { title: SEED.rehearsalTomorrow }) })).toBeVisible();
});
