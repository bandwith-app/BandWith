import { test, expect, type App } from '../fixtures';
import { openChatTab } from '../support/hub';

/**
 * UX audit 12-15 · B-2: taking a chat off your list never erases anything for
 * anyone ("Remove from my list"); deleting for everyone is one of your own
 * messages at a time, after a confirmation. On every device profile.
 */

const chatItem = (app: App, name: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).first();
const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });
const shot = async (app: App, name: string) => {
  const dir = process.env.BW_SHOTS_DIR;
  if (dir) await app.page.waitForTimeout(600);
  if (dir) await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

test('@smoke a chat leaves my list without erasing; my own message can be deleted for everyone', async ({ app }) => {
  await openChatTab(app);
  await chatItem(app, 'Velvet Static').click();
  await expect(composer(app)).toBeVisible();

  // My own message: its options offer Delete for everyone, behind a confirmation.
  const text = 'Wrong address, ignore this';
  await composer(app).fill(text);
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  const bubble = app.page.getByText(text).first();
  await expect(bubble).toBeVisible();
  const more = app.page.getByRole('button', { name: app.t('Message options: {text}', { text }) });
  await expect(more).toHaveCount(1, { timeout: 15_000 });
  await bubble.hover().catch(() => {});
  await more.click({ force: true });
  await app.page.getByRole('button', { name: app.t('Delete for everyone') }).first().click();
  const confirm = app.page.getByRole('alertdialog', { name: app.t('Delete this message for everyone?') });
  await expect(confirm).toBeVisible();
  await shot(app, 'b2-confirm-delete-message');
  await confirm.getByRole('button', { name: app.t('Delete for everyone') }).click();
  await expect(app.page.getByText(app.t('Message deleted')).first()).toBeVisible();
  await expect(app.page.getByText(text)).toHaveCount(0);
  await app.check('message deleted for everyone');

  // Options: Remove from my list, never a chat-wide erase.
  await app.page.getByRole('button', { name: app.t('Options') }).first().click();
  await expect(app.page.getByText(app.t('Delete chat'), { exact: true })).toHaveCount(0);
  await app.page.getByText(app.t('Remove from my list'), { exact: true }).click();
  const sheet = app.page.getByRole('alertdialog', { name: app.t('Remove {name} from your list?', { name: 'Velvet Static' }) });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(app.t('Everyone else keeps every message. The chat comes back if someone writes, with the new messages only.'));
  await shot(app, 'b2-remove-from-list');
  await sheet.getByRole('button', { name: app.t('Remove'), exact: true }).click();
  await expect(composer(app)).toBeHidden();
  // Dec 27: a band's chat came back as an empty row, and went and came again at every read of the list.
  await expect(chatItem(app, 'Velvet Static')).toHaveCount(0, { timeout: 15_000 });
  await app.page.waitForTimeout(1500);
  await expect(chatItem(app, 'Velvet Static')).toHaveCount(0);
  await app.check('chat removed from my list');
});

// Codex audit 12-17 #4: a reply kept the deleted message's words in its quote.
test('@smoke a message deleted for everyone also leaves the replies that quote it', async ({ app }) => {
  await openChatTab(app);
  await chatItem(app, 'Velvet Static').click();
  await expect(composer(app)).toBeVisible();

  const text = 'Load-in code is 4471';
  await composer(app).fill(text);
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  const bubble = app.page.getByText(text).first();
  await expect(bubble).toBeVisible();
  const more = app.page.getByRole('button', { name: app.t('Message options: {text}', { text }) });
  await expect(more).toHaveCount(1, { timeout: 15_000 });

  // Reply to it: the reply quotes it.
  await bubble.hover().catch(() => {});
  await more.click({ force: true });
  await app.page.getByRole('button', { name: app.t('Reply'), exact: true }).click();
  await composer(app).fill('Thanks, noted');
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  await expect(app.page.getByText('Thanks, noted').first()).toBeVisible();
  await expect(app.page.getByText(text)).toHaveCount(2);

  // Delete the original for everyone: gone from its bubble and from the quote. (The list goes to
  // the reply just sent: at rest first, or the tap lands where the button was.)
  await app.settle();
  await bubble.hover().catch(() => {});
  await more.click({ force: true });
  await app.page.getByRole('button', { name: app.t('Delete for everyone') }).first().click();
  const confirm = app.page.getByRole('alertdialog', { name: app.t('Delete this message for everyone?') });
  await confirm.getByRole('button', { name: app.t('Delete for everyone') }).click();
  await expect(app.page.getByText(text)).toHaveCount(0);
  await expect(app.page.getByText(app.t('Message deleted'))).toHaveCount(2);
  await shot(app, 'audit4-deleted-quote');
  await app.check('quote of a deleted message');
});
