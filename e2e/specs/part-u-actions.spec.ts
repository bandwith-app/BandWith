import { test, expect, type App } from '../fixtures';
import { hubRow, openHub, openHubPage, openChatTab } from '../support/hub';

/**
 * Part U · U1.1 one primary + Options: a hub has ONE add action (the worded
 * button at the bottom, no "+" in the header as well), and what is secondary
 * or dangerous (import, export, delete) is in the Options sheet (•••), not a
 * bin in the header or on every row.
 */

const visible = (app: App, name: string | RegExp) =>
  app.page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true });

const options = (app: App) => app.page.getByRole('dialog', { name: app.t('Options') }).filter({ visible: true });

test('@smoke Band members: one Invite the band', async ({ app }) => {
  await openHub(app);
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Members ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Invite the band'))).toHaveCount(1);
});

test('@smoke Gear: one Add gear; an item opens with its delete inside', async ({ app }) => {
  await openHubPage(app, 'Gear & inventory');
  await expect(visible(app, app.t('Add gear'))).toHaveCount(1);
  // No bin and no "…" on the rows (2.0): a row has one arrow, and Delete is on the item it opens.
  // (On two columns that item is beside the list from the start: the list alone is looked at.)
  const list = app.page.locator('.bw-pane-hub, .bw-hub-list').filter({ visible: true }).last();
  await expect(list.getByRole('button', { name: /XR18 mixer/ }).first()).toBeVisible();
  await expect(list.getByRole('button', { name: new RegExp(`^${app.t('Delete {name}', { name: '' })}`) })).toHaveCount(0);
  await expect(list.getByRole('button', { name: new RegExp(`^${app.t('Actions for {name}', { name: '' })}`) })).toHaveCount(0);
  await visible(app, new RegExp(`^${app.t('Edit {name}', { name: '' })}`)).first().click();
  const del = visible(app, app.t('Delete item'));
  await del.scrollIntoViewIfNeeded();
  await expect(del).toBeVisible();
  await app.check('Gear item');
});

test('@smoke Repertoire: one Add song; import is in Options', async ({ app }) => {
  await openHub(app);
  await hubRow(app, 'Repertoire').click();
  await app.settle();
  await expect(visible(app, app.t('Add song'))).toHaveCount(1);
  await expect(visible(app, app.t('Import song list'))).toHaveCount(0);
  await visible(app, app.t('Options')).first().click();
  await expect(options(app).getByRole('button', { name: app.t('Import song list') })).toBeVisible();
});

test('@smoke Contracts: one New contract', async ({ app }) => {
  await openHubPage(app, 'Contracts & docs');
  // One, and it is the worded button at the bottom (not an icon "+" in the header).
  await expect(visible(app, app.t('New contract'))).toHaveCount(1);
  await expect(visible(app, app.t('New contract')).filter({ hasText: app.t('New contract') })).toHaveCount(1);
});

test('@smoke Setlist editor: export and delete are in Options', async ({ app }) => {
  // Duo laptop: the page health check at the end also asserts no song row
  // lies across the fold (it did before the editor's laptop layout).
  await openHub(app);
  await hubRow(app, 'Repertoire').click();
  await app.settle();
  // A toggle on phones, a tab of the hub shell on a tablet (U1.5 b).
  const setlistsName = new RegExp(`^${app.t('Setlists')}`);
  await app.page
    .getByRole('button', { name: setlistsName })
    .or(app.page.getByRole('tab', { name: setlistsName }))
    .filter({ visible: true })
    .first()
    .click();
  await app.page.getByRole('list', { name: new RegExp(app.t('All setlists ({count})', { count: '\\d+' }).replace(/[()]/g, '\\$&')) })
    .getByRole('button').filter({ visible: true }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Delete setlist'))).toHaveCount(0);
  await visible(app, app.t('Options')).last().click();
  const sheet = options(app);
  await expect(sheet.getByRole('button', { name: app.t('Export setlist as PDF') })).toBeVisible();
  await expect(sheet.getByRole('button', { name: app.t('Delete setlist') })).toBeVisible();
});

// UX audit B-2: nothing erases a chat for everyone; Options removes it from my list only.
test('@smoke Chat: no bin in the header; Remove from my list is in Options', async ({ app }) => {
  await openChatTab(app);
  await app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first().click();
  await app.settle();
  await expect(visible(app, app.t('Delete chat'))).toHaveCount(0);
  await visible(app, app.t('Options')).last().click();
  await expect(options(app).getByRole('button', { name: new RegExp(`^${app.t('Remove from my list')}`) })).toBeVisible();
  await expect(options(app).getByRole('button', { name: app.t('Delete chat') })).toHaveCount(0);
});
