import { test, expect, type App } from '../fixtures';
import { escapeRe, quoteMore, quotePage } from '../support/flows';

/**
 * Another client name on a quote already sent makes a new link: the one the
 * client had is retired, the quote waits to be sent again. Spaces and letter
 * case are no other name.
 *
 * Demo quote Q-2026-0013: Northwind Conferences, Spring gala, sent.
 */
const GALA = '10000385-0000-4000-8000-000000000901';
const shot = async (app: App, name: string) => {
  if (process.env.POINT_SHOTS) await app.page.screenshot({ path: `${process.env.POINT_SHOTS}/${name}-${test.info().project.name}.png` });
};
const wizard = (app: App) => app.page.locator('[data-wizard-type=quote]').filter({ visible: true }).last();
const link = async (app: App) => (await app.readDb()).quote_links.find((l) => l.quote_id === GALA)!;

const note = (app: App) => wizard(app).getByText(app.t('The client gets a new link. The old one stops working.'));

async function renameClient(app: App, name: string, said = false) {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), GALA);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
  await quoteMore(app, 'Edit quote');
  await expect(wizard(app)).toBeVisible();
  await app.settle();
  await wizard(app).getByLabel(app.t('Client'), { exact: true }).filter({ visible: true }).first().fill(name);
  // Said on the spot, before the save.
  await expect(note(app)).toHaveCount(said ? 1 : 0);
  if (said) {
    // The old client's address is still in the form: named, never cleared.
    await expect(wizard(app).getByTestId('quote-new-link-note')).toContainText(app.t('The email is still {email}. Check it’s the new client’s.', { email: 'ops@northwind.example' }));
    await note(app).scrollIntoViewIfNeeded();
    await shot(app, 'quote-new-link-said');
  }
  await wizard(app).getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Save'))}$`) }).last().click();
  await expect(wizard(app)).toBeHidden();
}

test('@smoke another client name on a sent quote: a new link, still to send', async ({ app }) => {
  const before = await link(app);
  await renameClient(app, 'Harbor Events', true);
  await expect(app.page.getByText(app.t('New client, new link: the old one no longer works. Send the quote to the new client.')).first()).toBeVisible();
  await app.settle();
  await shot(app, 'quote-new-link');
  const after = await link(app);
  expect(after.token).not.toBe(before.token);
  expect(after.status).toBe('draft');
  const db = await app.readDb();
  expect(db.quote_link_retired.map((l) => l.token)).toContain(before.token);
  expect(db.quotes.find((q) => q.id === GALA)!.status).toBe('draft');

  // Send: where it goes is on the screen before it goes, with a way to change it.
  await app.page
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Send'))}|${escapeRe(app.t('Send to {name}', { name: 'Harbor Events' }))})$`) })
    .filter({ visible: true })
    .last()
    .click();
  const to = app.page.getByTestId('quote-send-to');
  await expect(to).toContainText(app.t('To {address}', { address: 'ops@northwind.example' }));
  await app.settle();
  if (process.env.POINT_SHOTS) await expect(app.page.getByText(app.t('New client, new link: the old one no longer works. Send the quote to the new client.')).filter({ visible: true })).toHaveCount(0, { timeout: 20_000 });
  await shot(app, 'quote-send-to');
  await to.getByRole('button', { name: app.t('Change') }).click();
  await expect(wizard(app)).toBeVisible();
  await expect(wizard(app).getByLabel(app.t('Client email'), { exact: true }).filter({ visible: true }).first()).toHaveValue('ops@northwind.example');
});

test('the same name written with other capitals and spaces keeps the link', async ({ app }) => {
  const before = await link(app);
  await renameClient(app, 'northwind  CONFERENCES');
  await expect.poll(async () => (await app.readDb()).quotes.find((q) => q.id === GALA)!.client_name).toBe('northwind  CONFERENCES');
  await app.settle();
  expect((await link(app)).token).toBe(before.token);
});
