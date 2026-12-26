import { test, expect, type App } from '../fixtures';
import { openHubPage } from '../support/hub';

/**
 * Audit of #754 (12-22), M4 and M5, on every device: a contract changed by
 * another admin while it is being edited is never written over unasked. The
 * page says so by the button; the latest version can be loaded, and what was
 * typed waits above it as a draft. In German too, the longest texts.
 */
type Row = Record<string, unknown>;
const TITLE = 'Year-end gala agreement';

const editElsewhere = (app: App) =>
  app.page.evaluate((title) => {
    const row = (globalThis as unknown as { __bwDemoDb: () => Record<string, Row[]> }).__bwDemoDb().contracts.find((c) => c.title === title)!;
    row.content = 'Two sets, the second one acoustic.';
    row.updated_at = new Date(Date.now() + 1000).toISOString();
  }, TITLE);
const contentNow = (app: App) =>
  app.page.evaluate(
    (title) => (globalThis as unknown as { __bwDemoDb: () => Record<string, Row[]> }).__bwDemoDb().contracts.find((c) => c.title === title)!.content,
    TITLE,
  );

const run = async (app: App) => {
  await openHubPage(app, 'Contracts & docs');
  await app.page.getByRole('button', { name: app.t('Actions for {title}').replace('{title}', TITLE) }).first().click();
  await app.page.getByRole('dialog', { name: app.t('Options'), exact: true }).getByRole('button', { name: app.t('Edit'), exact: true }).click();
  const notes = app.page.getByLabel(app.t('Notes & terms'));
  await notes.fill('Three sets.');
  await editElsewhere(app);
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).click();

  const changed = app.page.getByTestId('contract-changed');
  await expect(changed).toBeVisible();
  await expect(notes).toHaveValue('Three sets.');
  expect(await contentNow(app)).toBe('Two sets, the second one acoustic.');
  await app.settle();
  await expect(changed.getByRole('button', { name: app.t('Save mine instead') })).toBeInViewport({ ratio: 1 });
  await app.check('contract edited by someone else: load theirs or save mine');

  await changed.getByRole('button', { name: app.t('Load the latest version') }).click();
  await expect(notes).toHaveValue('Two sets, the second one acoustic.');
  const offer = app.page.getByTestId('contract-draft-offered');
  await offer.scrollIntoViewIfNeeded();
  await app.settle();
  await app.check('contract form: an older draft is offered');
  await offer.getByRole('button', { name: app.t('Open it') }).click();
  await expect(notes).toHaveValue('Three sets.');
  await app.page.getByRole('button', { name: app.t('Save changes'), exact: true }).click();
  await expect(notes).toHaveCount(0);
  expect(await contentNow(app)).toBe('Three sets.');
};

test('A contract changed by someone else while editing', async ({ app }) => {
  await run(app);
});

test.describe('in German', () => {
  test.use({ lang: 'de' });
  test('A contract changed by someone else while editing', async ({ app }) => {
    await run(app);
  });
});
