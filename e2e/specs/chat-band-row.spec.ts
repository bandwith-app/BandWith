import { test, expect, DB_KEY, type App } from '../fixtures';
import { openChatTab } from '../support/hub';

/**
 * UX audit 12-15 · B-1: a band with no chat yet (a new band) still shows its
 * band chat in the Chat tab, never an empty tab. Opening it creates the chat.
 */

const shot = async (app: App, name: string) => {
  const dir = process.env.BW_SHOTS_DIR;
  if (dir) await app.page.waitForTimeout(600);
  if (dir) await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

test('@smoke a band with no chat yet shows its band chat, and opening it starts the chat', async ({ app }) => {
  // A brand-new band: no band chat, no event chats, no direct chats.
  // The offline cache would show the old chats first: clear it too.
  // Done before the app starts (init script, once): an edit while the demo
  // runs can be written over by the app's own next save of its stored data.
  await app.page.addInitScript((k) => {
    if (sessionStorage.getItem('bw-e2e-no-chats')) return;
    sessionStorage.setItem('bw-e2e-no-chats', '1');
    const d = JSON.parse(localStorage.getItem(k) || '{}');
    d.chats = [];
    d.messages = [];
    d.chat_participants = [];
    localStorage.setItem(k, JSON.stringify(d));
    for (const key of Object.keys(localStorage)) if (key.startsWith('bw:')) localStorage.removeItem(key);
    indexedDB.deleteDatabase('bandwith_offline_db');
  }, DB_KEY);
  await app.page.reload();
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
  await openChatTab(app);

  const row = app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(app.t('Say hi to the band'));
  await expect(app.page.getByText(app.t('No chats yet'))).toHaveCount(0);
  await shot(app, 'b1-band-chat-row');
  await app.check('band chat row in an empty inbox');

  await row.click();
  const composer = app.page.getByRole('textbox', { name: app.t('Message') });
  await expect(composer).toBeVisible();
  const text = 'Hi all, first rehearsal Thursday';
  await composer.fill(text);
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  await expect(app.page.getByText(text).first()).toBeVisible();

  const db = await app.readDb();
  const chats = (db as unknown as { chats: Array<{ type: string; band_id: string | null }> }).chats;
  expect(chats.filter((c) => c.type === 'band')).toHaveLength(1);
  await app.check('band chat opened from the row');
});
