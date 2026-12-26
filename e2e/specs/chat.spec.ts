import { test, expect, type App } from '../fixtures';
import { back, eventDetail, SEED } from '../support/flows';
import { openChatTab } from '../support/hub';

/**
 * Chat: the list, the band chat (send a message), the event chat's strip
 * that opens the gig, and Back at every step. Admin and member.
 */

const chatItem = (app: App, name: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${name}(,|$)`) }).first();

const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });

for (const role of ['admin', 'member'] as const) {
  test.describe(`chat as ${role}`, () => {
    test.use({ role });

    test('the list shows the band, event and direct chats; the band chat sends a message', async ({ app }) => {
      await openChatTab(app);
      await expect(chatItem(app, 'Velvet Static')).toBeVisible();
      await expect(chatItem(app, SEED.gigToday)).toBeVisible();
      // Direct chats: members only talk one-to-one with an admin
      // (src/lib/services/chats.ts), so the member doesn't list Marta's.
      if (role === 'admin') await expect(chatItem(app, 'Marta C.')).toBeVisible();
      else await expect(chatItem(app, 'Marta C.')).toHaveCount(0);
      await app.check('Chat list');

      await chatItem(app, 'Velvet Static').click();
      await expect(composer(app)).toBeVisible();
      await expect(app.page.getByText('+1, then straight into September').first()).toBeVisible();
      await app.check('Band chat');

      const text = `Soundcheck moved to 18:45 (${role})`;
      await composer(app).fill(text);
      await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
      await expect(app.page.getByText(text).first()).toBeVisible();
      await expect(composer(app)).toHaveValue('');
      await app.check('Band chat after sending');

      await back(app);
      await expect(composer(app)).toBeHidden();
      await expect(chatItem(app, 'Velvet Static')).toBeVisible();
      // The list shows the new last message.
      await expect(chatItem(app, 'Velvet Static')).toContainText('Soundcheck moved');
    });

    test('the event chat strip opens the gig, and Back returns to the chat, then to the list', async ({ app }) => {
      await openChatTab(app);
      await chatItem(app, SEED.gigToday).click();
      // With the gig in a third column (a wide screen), its Open gig is the way in and the strip is not there.
      const strip = app.page.getByRole('button', { name: new RegExp(`${app.t('Open event')}.*${SEED.gigToday}|^${app.t('Open gig')}$`) }).filter({ visible: true }).first();
      await expect(strip).toBeVisible();
      await app.check('Event chat');

      await strip.click();
      await expect(eventDetail(app)).toBeVisible();
      await expect(eventDetail(app).getByText(SEED.gigToday).first()).toBeVisible();
      await app.check('Gig opened from the chat');

      await back(app);
      await expect(eventDetail(app)).toBeHidden();
      await expect(composer(app)).toBeVisible();
      await expect(strip).toBeVisible();

      await back(app);
      await expect(composer(app)).toBeHidden();
      await expect(chatItem(app, 'Velvet Static')).toBeVisible();
    });
  });
}

/**
 * P6 (28 Nov): an event chat's tile has its event's colour (a rehearsal chat
 * showed as a gig) and a past event's is the same colour, desaturated; the
 * chat's own header matches. Today's gig is never greyed.
 */
test('@smoke event chats: rehearsal blue, past desaturated, today as it is', async ({ app }) => {
  await app.editDb((db, { me }) => {
    const ev = (title: string) => db.events.find((e) => e.title === title)!;
    const add = (n: number, title: string) => {
      const chatId = `e2e00000-0000-4000-8000-00000000c${n}00`.slice(0, 36);
      db.chats.push({ id: chatId, band_id: ev(title).band_id, event_id: ev(title).id, type: 'event', name: title, created_by: me, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      db.chat_participants.push({ id: `e2e00000-0000-4000-8000-00000000d${n}00`.slice(0, 36), chat_id: chatId, user_id: me, muted: false, joined_at: new Date().toISOString() });
    };
    add(1, SEED.rehearsalTomorrow);
    add(2, 'Summer Fest Opening');
  });
  await app.page.reload();
  await openChatTab(app);
  const bg = (name: string) =>
    app.page.getByTestId(`chat-tile-${name}`).filter({ visible: true }).first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const root = (v: string) => app.page.evaluate((name) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${name})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  }, v);
  await expect.poll(() => bg(SEED.rehearsalTomorrow)).toBe(await root('--accent-rehearsal'));
  expect(await bg(SEED.gigToday)).toBe(await root('--accent-gig'));
  const past = await bg('Summer Fest Opening');
  expect(past).not.toBe(await root('--accent-gig'));
  expect(past).not.toBe(await root('--accent-past'));
  // Five chats: in Duo Laptop pose the list reaches the fold (no row may lie across it).
  await app.check('Chat list, event colours');

  // The chat's header has the same tile.
  await app.page.getByRole('button', { name: new RegExp(`^${SEED.rehearsalTomorrow}(,|$)`, 'i') }).first().click();
  await expect(app.page.getByRole('textbox', { name: app.t('Message') })).toBeVisible();
  const header = app.page.getByTestId('chat-header-tile').filter({ visible: true }).first();
  expect(await header.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await root('--accent-rehearsal'));
});
