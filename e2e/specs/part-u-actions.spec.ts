import { test, expect, type App } from '../fixtures';
import { openHub, openHubPage, openChatTab } from '../support/hub';
import { isLaptop } from '../support/live';

/**
 * Part U · U1.1 one primary + Options: a hub has ONE add action (the worded
 * button at the bottom, no "+" in the header as well), and what is secondary
 * or dangerous (import, export, delete) is in the Options sheet (•••), not a
 * bin in the header or on every row.
 */

const visible = (app: App, name: string | RegExp) =>
  app.page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true });

const options = (app: App) => app.page.getByRole('dialog', { name: app.t('Options') }).filter({ visible: true });

test('@smoke Band members: one Invite member', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Invite member'))).toHaveCount(1);
});

test('@smoke Gear: one Add equipment; delete is in the row Options', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  await expect(visible(app, app.t('Add equipment'))).toHaveCount(1);
  // No bin on the rows: each row has "…" with Edit and Delete.
  await expect(visible(app, new RegExp(`^${app.t('Delete {name}', { name: '' })}`))).toHaveCount(0);
  const more = visible(app, new RegExp(`^${app.t('Actions for {name}', { name: '' })}`)).first();
  await more.click();
  const sheet = options(app);
  await expect(sheet.getByRole('button', { name: app.t('Edit') })).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Delete item') })).toBeVisible();
  await app.check('Gear row Options');
});

test('@smoke Repertoire: one Add song; import is in Options', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Add song'))).toHaveCount(1);
  await expect(visible(app, app.t('Import song list'))).toHaveCount(0);
  await visible(app, app.t('Options')).first().click();
  await expect(options(app).getByRole('button', { name: app.t('Import song list') })).toBeVisible();
});

test('@smoke Contracts: one Create document', async ({ app }) => {
  await openHubPage(app, 'Contracts & docs');
  // One, and it is the worded button at the bottom (not an icon "+" in the header).
  await expect(visible(app, app.t('Create document'))).toHaveCount(1);
  await expect(visible(app, app.t('Create document')).filter({ hasText: app.t('Create document') })).toHaveCount(1);
});

test('@smoke Setlist editor: export and delete are in Options', async ({ app }) => {
  // On main already: in the laptop pose a song row of the editor lands on the fold (follow-up).
  test.skip(isLaptop(), 'the setlist editor has no laptop layout yet');
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Setlists')}`) }).filter({ visible: true }).first().click();
  await app.page.getByRole('list', { name: new RegExp(app.t('All setlists ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) })
    .getByRole('button').filter({ visible: true }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Delete setlist'))).toHaveCount(0);
  await visible(app, app.t('Options')).last().click();
  const sheet = options(app);
  await expect(sheet.getByRole('button', { name: app.t('Export setlist as PDF') })).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Delete setlist') })).toBeVisible();
});

test('@smoke Chat: no bin in the header; Delete chat is in Options', async ({ app }) => {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Delete chat'))).toHaveCount(0);
  await visible(app, app.t('Options')).last().click();
  await expect(options(app).getByRole('button', { name: app.t('Delete chat') })).toBeVisible();
});
