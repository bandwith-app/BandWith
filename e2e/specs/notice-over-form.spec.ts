import { test, expect, type App } from '../fixtures';
import { openHub, openHubPage } from '../support/hub';

/**
 * A notification tapped while a form is open: its page is what is seen, never one opened under the form.
 * Nothing typed: the form just goes. Something typed: the usual question first (saved or discarded, then the page).
 */
const gigTitle = 'Hudson Valley Wedding';
const tapNotice = async (app: App) => {
  const db = (await app.readDb()) as { events: Array<{ id: string; title: string }> };
  const gig = db.events.find((e) => e.title === gigTitle)!;
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), gig.id);
};
/** The gig's title is on screen with nothing drawn over it. */
const seen = (app: App) =>
  expect
    .poll(() =>
      app.page.evaluate((title) =>
        [...document.querySelectorAll('h1, h2')].some((h) => {
          if (!h.textContent?.toLowerCase().includes(title.toLowerCase())) return false;
          const r = h.getBoundingClientRect();
          const at = document.elementFromPoint(r.x + Math.min(r.width / 2, 20), r.y + r.height / 2);
          return !!at && (h.contains(at) || at.contains(h));
        }), gigTitle), { timeout: 8000 })
    .toBe(true);
const btn = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last();

const forms: Array<[string, (app: App) => Promise<void>]> = [
  ['the contract picker', async (app) => { await openHubPage(app, 'Contracts & docs'); await btn(app, 'New contract').click(); }],
  ['a new contract', async (app) => {
    await openHubPage(app, 'Contracts & docs');
    await btn(app, 'New contract').click();
    await app.settle();
    await app.page.getByTestId('contract-gig-picker').getByRole('button').filter({ hasText: 'Rooftop Session' }).first().click();
    await expect(app.page.getByTestId('contract-form')).toBeVisible();
  }],
  ['a new to-do list', async (app) => { await openHubPage(app, 'To-do lists'); await app.page.getByRole('button', { name: new RegExp(app.t('New list'), 'i') }).filter({ visible: true }).last().click(); }],
  ['the band’s details', async (app) => { await openHub(app); await app.page.locator('.bw-pane-hub').getByRole('button', { name: app.t('Edit band details'), exact: true }).click(); }],
  ['add gear', async (app) => { await openHubPage(app, 'Gear & inventory'); await btn(app, 'Add gear').click(); }],
  ['a sheet with a form (a new sub)', async (app) => {
    await openHubPage(app, 'Members');
    await app.page.getByRole('button', { name: app.t('Add sub'), exact: true }).filter({ visible: true }).first().click();
    await expect(app.page.locator('.bw-sheet')).toBeVisible();
  }],
  ['an item of the gear', async (app) => { await openHubPage(app, 'Gear & inventory'); await app.page.getByRole('button', { name: /Nord Stage 4/ }).filter({ visible: true }).first().click(); }],
];

for (const [name, open] of forms) {
  test(`a notification over ${name}: its page is seen`, async ({ app }) => {
    await open(app);
    await app.settle();
    await app.page.screenshot({ path: test.info().outputPath('form.png') });
    await tapNotice(app);
    await seen(app);
    await app.page.screenshot({ path: test.info().outputPath('after.png') });
  });
}

test('something typed: the usual question first; kept, the words stay; discarded, its page is seen', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('button', { name: new RegExp(app.t('New list'), 'i') }).filter({ visible: true }).last().click();
  const name = app.page.getByRole('textbox').filter({ visible: true }).last();
  await name.fill('Load-in');
  await tapNotice(app);
  await btn(app, 'Keep editing').click();
  await expect(name).toHaveValue('Load-in');
  await tapNotice(app);
  await btn(app, 'Discard').click();
  await seen(app);
});

test('a notification for a gig that is gone: said, and the form stays as it was', async ({ app }) => {
  await openHubPage(app, 'To-do lists');
  await app.page.getByRole('button', { name: new RegExp(app.t('New list'), 'i') }).filter({ visible: true }).last().click();
  const name = app.page.getByRole('textbox').filter({ visible: true }).last();
  await name.fill('Load-in');
  await app.page.evaluate(() => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: '00000000-0000-4000-8000-000000000000' } })));
  await expect(app.page.getByText(/on your calendar/).filter({ visible: true }).first()).toBeVisible();
  await expect(app.page.getByRole('button', { name: app.t('Keep editing'), exact: true })).toHaveCount(0);
  await expect(name).toHaveValue('Load-in');
});
