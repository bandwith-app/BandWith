import { test, expect, type App } from '../fixtures';
import { openChatTab } from '../support/hub';

/**
 * UX audit 12-15 · chat: B-3 who is in this chat (every screen size, not only
 * the side pane), B-6 who read my message, B-7 line breaks kept, B-10 mute.
 */

const chatItem = (app: App, name: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).first();
const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });
const shot = async (app: App, name: string) => {
  const dir = process.env.BW_SHOTS_DIR;
  if (!dir) return;
  await app.page.waitForTimeout(600);
  await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

test('@smoke a band chat shows its people, keeps line breaks, tells who read my message, and mutes', async ({ app }) => {
  await openChatTab(app);
  await chatItem(app, 'Velvet Static').click();
  await expect(composer(app)).toBeVisible();

  // B-3: the member count opens the list.
  await app.page.getByRole('button', { name: app.t('People in this chat') }).first().click();
  const people = app.page.getByRole('list', { name: app.t('People in this chat') });
  await expect(people).toBeVisible();
  await expect(people.getByText(app.t('You'), { exact: true })).toBeVisible();
  await shot(app, 'b3-people-in-this-chat');
  await app.page.getByRole('dialog', { name: app.t('People in this chat') }).getByRole('button', { name: app.t('Close'), exact: true }).click();
  await expect(people).toHaveCount(0);

  // B-7: a pasted address keeps its lines.
  const text = 'Load-in 5 PM\nPark on Wythe Ave';
  await composer(app).fill(text);
  await expect(composer(app)).toHaveValue(text);
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  const bubble = app.page.getByText('Park on Wythe Ave').first();
  await expect(bubble).toBeVisible();
  expect(await bubble.evaluate((el) => (el.closest('p') as HTMLElement).innerText)).toContain('Load-in 5 PM\nPark on Wythe Ave');
  await shot(app, 'b7-line-breaks');

  // B-6: my message's info.
  const more = app.page.getByRole('button', { name: new RegExp(`^${app.t('Message options: {text}', { text: 'Load-in 5 PM' })}`) });
  await expect(more).toHaveCount(1, { timeout: 15_000 });
  await bubble.hover().catch(() => {});
  await more.click({ force: true });
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Message info')}`) }).click();
  await expect(app.page.getByRole('region', { name: app.t('Read by') })).toBeVisible();
  await shot(app, 'b6-message-info');
  await app.page.getByRole('dialog', { name: app.t('Message info') }).getByRole('button', { name: app.t('Close'), exact: true }).click();
  await expect(composer(app)).toBeVisible();

  // B-10: mute from Options.
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Mute this chat')}`) }).click();
  await app.page.getByRole('button', { name: app.t('Options'), exact: true }).last().click();
  await expect(app.page.getByRole('button', { name: new RegExp(`^${app.t('Unmute this chat')}`) })).toBeVisible();
  await shot(app, 'b10-unmute-in-options');
});
