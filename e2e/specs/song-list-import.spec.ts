import { test, expect, type App } from '../fixtures';
import { openRepertoire } from '../support/songs';

/**
 * Partner 12-02: importing a .txt list added ~120 songs named "a", "b"…
 * straight into the library, and deleting them meant one by one. Now: a
 * preview with the count and Confirm before anything is made, junk lines
 * and songs already in the library left out, Undo right after, and
 * "Delete songs" in the Repertoire options to tick many at once.
 */

const options = (app: App) => app.page.getByRole('dialog', { name: app.t('Options') }).filter({ visible: true });
const rows = (app: App) => app.page.getByTestId('rep-song-row').filter({ visible: true });

// Made-up songs (NY area), and one already in the demo library.
const LIST = ['Setlist', '1. Hudson Nights – The Ferry Lights', '• Brooklyn Rain - June Avenue', 'a', 'b', '-', '', 'Paper Boats', '3) Route 9 Diner'].join('\n');

async function pickList(app: App) {
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
  const chooser = app.page.waitForEvent('filechooser');
  await options(app).getByRole('button', { name: app.t('Import song list') }).click();
  await (await chooser).setFiles({ name: 'setlist.txt', mimeType: 'text/plain', buffer: Buffer.from(LIST, 'utf-8') });
  await app.settle();
}

test('@smoke a .txt list shows a preview first; Cancel adds nothing, Add then Undo', async ({ app }) => {
  await openRepertoire(app);
  const before = await rows(app).count();

  await pickList(app);
  const preview = app.page.getByRole('dialog', { name: app.t('Import song list') });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(app.t('{count} new songs in this file.', { count: 3 }));
  await expect(preview).toContainText(app.t('{count} already in your library: left out.', { count: 1 }));
  await expect(preview).toContainText('“a”');
  await expect(preview.getByRole('checkbox')).toHaveCount(3);
  for (const title of ['Hudson Nights', 'Brooklyn Rain', 'Route 9 Diner']) await expect(preview.getByRole('checkbox', { name: new RegExp(title) })).toBeChecked();
  await app.check('song list import preview');

  // Cancel: nothing made.
  await preview.getByRole('button', { name: app.t('Cancel'), exact: true }).click();
  await app.settle();
  await expect(rows(app)).toHaveCount(before);

  // Again, untick one, add two.
  await pickList(app);
  await preview.getByRole('checkbox', { name: /Route 9 Diner/ }).click();
  await preview.getByRole('button', { name: app.t('Add {count} songs', { count: 2 }) }).click();
  await app.settle();
  await expect(rows(app)).toHaveCount(before + 2);
  await expect(rows(app).filter({ hasText: 'Hudson Nights' })).toHaveCount(1);
  await expect(rows(app).filter({ hasText: /^a$/ })).toHaveCount(0);

  // Undo takes exactly those two back out.
  await app.page.getByRole('status').filter({ hasText: app.t('Imported {count} songs.', { count: 2 }) }).getByRole('button', { name: app.t('Undo') }).click();
  await app.settle();
  await expect(rows(app)).toHaveCount(before);
  await expect(rows(app).filter({ hasText: 'Hudson Nights' })).toHaveCount(0);
});

test('@smoke Delete songs: tick several, confirm once', async ({ app }) => {
  await openRepertoire(app);
  const before = await rows(app).count();
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
  await options(app).getByRole('button', { name: new RegExp(`^${app.t('Delete songs')}`) }).click();
  await app.settle();
  const sheet = app.page.getByRole('dialog', { name: app.t('Delete songs') });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('checkbox').first()).not.toBeChecked();
  await sheet.getByRole('checkbox').nth(0).click();
  await sheet.getByRole('checkbox').nth(1).click();
  await app.check('delete songs sheet');
  await sheet.getByRole('button', { name: app.t('Delete {count} songs', { count: 2 }) }).click();
  const confirm = app.page.getByRole('dialog', { name: app.t('Delete {count} songs?', { count: 2 }) });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: app.t('Delete {count} songs', { count: 2 }) }).click();
  await app.settle();
  await expect(app.page.getByRole('status').filter({ hasText: app.t('Deleted {count} songs.', { count: 2 }) })).toBeVisible();
  await expect(rows(app)).toHaveCount(before - 2);
});
