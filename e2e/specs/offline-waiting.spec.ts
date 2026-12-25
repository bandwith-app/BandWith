import { test, expect, type App } from '../fixtures';
import { openEvent, openEventOptions, eventDetail, escapeRe, SEED } from '../support/flows';
import { EVENT_IDS } from '../support/event';
import { openHubPage } from '../support/hub';
import { shot } from '../support/b2';

/**
 * Offline everywhere (Dec 24): what is done with no signal is kept on the device, says so, and is
 * sent once when the network is back; Offline & live says which of the next dates are ready.
 */
const TECH = '1000025d-0000-4000-8000-000000000605';
const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });
const online = async (app: App, on: boolean) => {
  await app.page.context().setOffline(!on);
  await app.settle();
};

test.describe('admin, no signal', () => {
  test.use({ role: 'admin' });
  test.afterEach(async ({ app }) => app.page.context().setOffline(false));

  test('@smoke a new expense waits, then is there once', async ({ app }) => {
    const mine = async () => (await app.readDb()).transactions.filter((t) => t.title === 'Garage on 48th St');
    await openEvent(app, SEED.gigToday);
    await app.page.getByRole('button', { name: new RegExp(escapeRe(app.t('FEE & PAYOUTS'))) }).filter({ visible: true }).first().click();
    await online(app, false);
    const add = app.page.getByRole('button', { name: app.t('Add expense'), exact: true }).filter({ visible: true }).last(); // the sheet's own, over the gig page's
    await add.scrollIntoViewIfNeeded();
    await add.click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Add expense') });
    await sheet.getByRole('button', { name: app.t('Parking & tolls'), exact: true }).click();
    await sheet.getByLabel(app.t('Amount'), { exact: true }).fill('40');
    await sheet.getByLabel(app.t('Description'), { exact: false }).first().fill('Garage on 48th St');
    await sheet.getByRole('button', { name: app.t('Add {amount}', { amount: '$40' }), exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(app.page.getByTestId('gig-expenses').filter({ visible: true }).last()).toContainText('Garage on 48th St');
    expect(await mine()).toHaveLength(0);
    await shot(app, 'offline-18-expense-waits');
    await online(app, true);
    await expect.poll(async () => (await mine()).length, { timeout: 20_000 }).toBe(1);
  });

  test('@smoke a gig cancelled with no signal is cancelled when the network is back', async ({ app }) => {
    const status = async () => (await app.readDb()).events.find((e) => e.id === TECH)?.status;
    await openEvent(app, SEED.corporateGig);
    await online(app, false);
    const sheet = await openEventOptions(app);
    await sheet.locator('[data-action="cancel"]').click();
    await expect(eventDetail(app).getByTestId('ed-gig-cancelled')).toBeVisible();
    expect(await status()).toBe('confirmed');
    await shot(app, 'offline-17-cancel-waits');
    await online(app, true);
    await expect.poll(status, { timeout: 20_000 }).toBe('cancelled');
  });

  // Dec 25 (two phones, one in airplane mode): it opened from the Chat tab only.
  test('@smoke with no signal, the gig’s own button opens its chat', async ({ app }) => {
    await openEvent(app, SEED.gigToday);
    await online(app, false);
    const open = eventDetail(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('EVENT CHAT'))}`) }).filter({ visible: true }).first();
    await open.scrollIntoViewIfNeeded();
    await open.click();
    await expect(composer(app)).toBeVisible();
    await expect(app.page.locator('.bw-toast').getByText(app.t('Could not open the event chat.'))).toHaveCount(0);
    await shot(app, 'offline-event-chat');
  });

  test('@smoke Offline & live lists the next 7 days, and what is missing is downloaded in one tap', async ({ app }) => {
    expect((await app.readDb()).events.some((e) => e.id === EVENT_IDS.rooftop)).toBe(true);
    await openHubPage(app, 'Settings & account');
    const section = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Offline & live'))}`) }).filter({ visible: true }).first();
    await section.scrollIntoViewIfNeeded();
    await section.click();
    const list = app.page.getByRole('region', { name: app.t('Your next 7 days') }).filter({ visible: true }).first();
    await expect(list).toContainText(SEED.gigToday);
    await expect(list).toContainText(app.t('Songs not downloaded yet'));
    await app.check('Offline & live, next 7 days');
    await shot(app, 'offline-04-missing');
    await list.getByRole('button', { name: app.t('Download what’s missing'), exact: true }).click();
    await expect(list).not.toContainText(app.t('Songs not downloaded yet'), { timeout: 20_000 });
    await shot(app, 'offline-04-after');
  });
});
