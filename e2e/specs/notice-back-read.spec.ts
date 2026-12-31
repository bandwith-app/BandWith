import { expect, test, type App } from '../fixtures';
import { systemBack } from '../support/flows';
import { hubRow, openHub, openHubPage } from '../support/hub';

/** Back after a notification returns to what was open (owner), a page only read included. */
const notify = async (app: App, detail: Record<string, unknown>) => {
  await app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);
  await app.settle();
};

for (const [name, from, row] of [['the Terms', 'Privacy & account', 'Terms of Service'], ['the Privacy Policy', 'Privacy & account', 'Privacy Policy'], ['the guide', 'Help & support', 'BandWith Academy']] as const)
  test(`${name}, open as a notification is tapped, is there again on Back`, async ({ app }) => {
    await openHubPage(app, from);
    await app.settle();
    await app.page.getByRole('button', { name: new RegExp(app.t(row)) }).filter({ visible: true }).first().click();
    await app.settle();
    const page = app.page.getByRole('dialog', { name: app.t(row) });
    await expect(page).toBeVisible();
    const db = (await app.readDb()) as { chats: { id: string }[] };
    await notify(app, { screen: 'chat', chatId: db.chats[0].id });
    await expect(page).toBeHidden();
    await systemBack(app);
    await app.settle();
    await expect(page).toBeVisible();
  });

test('My money, open as a notification is tapped, is there again on Back', async ({ app }) => {
  await openHub(app, 'you');
  await hubRow(app, 'My money').click();
  await app.settle();
  const years = app.page.getByRole('group', { name: app.t('Year') }).filter({ visible: true }).first();
  await expect(years).toBeVisible();
  const db = (await app.readDb()) as { chats: { id: string }[] };
  await notify(app, { screen: 'chat', chatId: db.chats[0].id });
  await expect(years).toBeHidden();
  await systemBack(app);
  await app.settle();
  await expect(years).toBeVisible();
});
