import { test, expect } from '../fixtures';
import { openChatTab } from '../support/hub';

/** On one page at a time Chat with conversations is the list alone: "Start a conversation" stands beside it on two columns only. */
test('@smoke one column: the chats with one New chat on top, no start page', async ({ app }) => {
  const { width, height } = app.page.viewportSize()!;
  test.skip(width > height, 'one page at a time');
  await openChatTab(app);
  await expect(app.page.getByRole('button', { name: /^Velvet Static(,|$)/ }).first()).toBeVisible();
  await expect(app.page.getByRole('heading', { name: app.t('Start a conversation') })).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: app.t('New chat'), exact: true }).filter({ visible: true })).toHaveCount(1);
});
