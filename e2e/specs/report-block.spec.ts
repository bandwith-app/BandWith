import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { openChatTab, openHubPage } from '../support/hub';
import { showKeyboard } from '../support/keyboard';
import { cutText, largeText } from '../support/largeText';
import { escapeRe, eventOption, openEvent, SEED } from '../support/flows';

/**
 * Report, block and the word filter in chat (App Store guideline 1.2,
 * migration 314), on every device profile.
 */

const chatItem = (app: App, name: string) =>
  app.page.getByRole('button', { name: new RegExp(`^${escapeRe(name)}(,|$)`) }).first();
const composer = (app: App) => app.page.getByRole('textbox', { name: app.t('Message') });
const THEIRS = '+1, then straight into September!';
const bubble = (app: App, text: string) => app.page.locator('[data-message-id]').filter({ hasText: text });

const shot = async (app: App, name: string) => {
  const dir = process.env.BW_SHOTS_DIR;
  if (!dir) return;
  await app.page.waitForTimeout(600);
  await app.page.screenshot({ path: `${dir}/${test.info().project.name}-${name}.png` });
};

/** Hold with a finger, right-click with a mouse. */
async function openMenu(app: App, text: string) {
  const b = bubble(app, text).last();
  await expect(b).toBeVisible();
  const touch = await app.page.evaluate(() => matchMedia('(hover: none)').matches);
  if (!touch) {
    await b.getByText(text).click({ button: 'right' });
    return;
  }
  const hold = b.locator('[data-hold-reply]');
  const at = (await hold.boundingBox())!;
  const p = { clientX: at.x + at.width / 2, clientY: at.y + at.height / 2, pointerType: 'touch', button: 0, isPrimary: true };
  await hold.dispatchEvent('pointerdown', p);
  await app.page.waitForTimeout(700);
  await hold.dispatchEvent('pointerup', p);
}
const openBandChat = async (app: App) => {
  await openChatTab(app);
  await chatItem(app, 'Velvet Static').click();
  await expect(composer(app)).toBeVisible();
};
/** A tablet's nav and an open Duo's rail stay lit beside a sheet: a tap there never leaves the sheet on top of another page. */
const isTablet = () => test.info().project.name.startsWith('ipad');
async function tapNav(app: App) {
  const home = app.page.locator('[data-tab-key="Home"]').or(app.page.getByRole('button', { name: app.t('Home'), exact: true }));
  const at = (await home.filter({ visible: true }).first().boundingBox())!;
  await app.page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
}
const report = (app: App) => app.page.getByRole('dialog', { name: app.t('Report this message') });

test('@smoke report a message and block its sender: thanks, and their messages are gone', async ({ app }) => {
  await openBandChat(app);
  await openMenu(app, THEIRS);
  await expect(app.page.getByRole('button', { name: app.t('Copy'), exact: true })).toBeVisible();
  // iPad, Dec 23: iOS selected the sheet's words under the finger. Held, nothing on
  // the page can be selected but text fields; lifted, it is as before.
  const select = (sel: string, held: boolean) =>
    app.page.evaluate(([q, h]) => {
      const c = document.documentElement.classList;
      if (h) c.add('bw-holding');
      const v = getComputedStyle(document.querySelector(q as string)!).webkitUserSelect;
      if (h) c.remove('bw-holding');
      return v;
    }, [sel, held] as const);
  await expect.poll(() => app.page.evaluate(() => document.documentElement.classList.contains('bw-holding'))).toBe(false);
  expect(await select('[data-action="report"]', true)).toBe('none');
  expect(await select('[data-action="report"]', false)).not.toBe('none');
  expect(await select('textarea', true)).not.toBe('none');
  await shot(app, 'report-0-menu');
  await app.page.getByRole('button', { name: app.t('Report'), exact: true }).click();
  const sheet = report(app);
  await expect(sheet).toBeVisible();
  const send = sheet.getByRole('button', { name: app.t('Send report') });
  await expect(send).toBeDisabled();
  for (const label of ['Spam', 'Harassment or threats', 'Sexual or violent content', 'Something else']) {
    const row = sheet.locator('label').filter({ hasText: app.t(label) });
    expect((await row.boundingBox())!.height, label).toBeGreaterThanOrEqual(44);
  }
  await sheet.locator('label').filter({ hasText: app.t('Harassment or threats') }).click();
  await sheet.getByRole('switch', { name: app.t('Also block {name}', { name: 'Marta C.' }) }).click();
  await app.check('report sheet');
  await shot(app, 'report-1-sheet');
  await expect(send).toBeInViewport({ ratio: 1 });
  await send.click();
  await expect(app.page.getByText(app.t('Thanks. We look at every report within 24 hours.'))).toBeVisible();
  await app.check('report sent');
  await shot(app, 'report-2-sent');
  await app.page.getByRole('button', { name: app.t('Done'), exact: true }).filter({ visible: true }).click();

  await expect(bubble(app, THEIRS)).toHaveCount(0);
  await expect(bubble(app, 'Can we open with Superstition tonight?')).toBeVisible();
  const db = await app.readDb();
  expect(db.content_reports).toEqual([expect.objectContaining({ kind: 'message', reason: 'harassment', content_text: THEIRS })]);
  expect(db.user_blocks).toHaveLength(1);
});

test('@smoke a message with a slur isn’t sent, says why and stays in the box', async ({ app }) => {
  await openBandChat(app);
  await composer(app).fill('shut up faggot');
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  await expect(app.page.getByRole('alert').filter({ hasText: app.t('This message has a word that isn’t allowed on BandWith. Change it to send it.') })).toBeVisible();
  await expect(composer(app)).toHaveValue('shut up faggot');
  await expect(bubble(app, 'shut up faggot')).toHaveCount(0);
  await app.check('word not allowed');
  await shot(app, 'report-3-word');
  // Changed: it goes.
  await composer(app).fill('The Fagott part is in the folder');
  await app.page.getByRole('button', { name: app.t('Send message'), exact: true }).click();
  await expect(bubble(app, 'The Fagott part is in the folder')).toBeVisible();
});

test('@smoke block from a person’s card, then unblock in Settings', async ({ app }) => {
  await openHubPage(app, 'Members');
  await app.page.getByRole('button', { name: /Marta C\./ }).filter({ visible: true }).first().click();
  const block = app.page.getByRole('button', { name: app.t('Block {name}', { name: 'Marta C.' }), exact: true });
  await block.scrollIntoViewIfNeeded();
  await app.check('person card');
  await shot(app, 'report-4-card');
  for (const b of [block, app.page.getByRole('button', { name: app.t('Report {name}', { name: 'Marta C.' }), exact: true })]) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await block.click();
  const ask = app.page.getByRole('alertdialog', { name: app.t('Block {name}?', { name: 'Marta C.' }) });
  await expect(ask).toContainText(app.t('You won’t see {name}’s messages, in band chats too. They aren’t told. Gigs, lineups and fees stay as they are.', { name: 'Marta C.' }));
  await expect(ask).toContainText(app.t('We are told too, and look at it within 24 hours.'));
  await app.check('block question');
  await shot(app, 'report-5-block');
  // Above the person's card, with the focus; Escape (Android's Back) closes the question, not the card.
  await expect.poll(() => ask.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await app.page.keyboard.press('Tab');
  expect(await ask.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await app.page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(block).toBeVisible();
  await block.click();
  if (isTablet()) {
    await tapNav(app);
    await expect(ask).toHaveCount(0);
    await expect(block).toBeVisible();
    await block.click();
  }
  await ask.getByRole('button', { name: app.t('Block'), exact: true }).click();
  await expect(app.page.getByRole('button', { name: app.t('Unblock {name}', { name: 'Marta C.' }), exact: true })).toBeVisible();

  // Their direct chat is not in the list; the band's is.
  await app.open();
  await openChatTab(app);
  await expect(chatItem(app, 'Velvet Static')).toBeVisible();
  await expect(chatItem(app, 'Marta C.')).toHaveCount(0);

  await app.open();
  await openHubPage(app, 'Settings & account');
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Privacy & account'))}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Blocked people'))}`) }).click();
  const list = app.page.getByRole('dialog', { name: app.t('Blocked people') });
  await expect(list.getByText('Marta C.')).toBeVisible();
  await app.check('blocked people');
  await shot(app, 'report-6-blocked-people');
  if (isTablet()) {
    const row = app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Blocked people'))}`) });
    await tapNav(app);
    await expect(list).toHaveCount(0);
    await row.click();
    await expect(list.getByText('Marta C.')).toBeVisible();
  }
  await list.getByRole('button', { name: app.t('Unblock {name}', { name: 'Marta C.' }) }).click();
  await expect(list.getByText(app.t('You haven’t blocked anyone. You can block a person from their card in the band, or when you report a message.'))).toBeVisible();
  await app.open();
  await openChatTab(app);
  await expect(chatItem(app, 'Marta C.')).toBeVisible();
});

test('@smoke the direct chat of a blocked person only offers Unblock', async ({ app }) => {
  await openChatTab(app);
  await chatItem(app, 'Marta C.').click();
  await expect(composer(app)).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Options') }).first().click();
  await app.page.getByRole('button', { name: app.t('Block {name}', { name: 'Marta C.' }) }).click();
  await app.page.getByRole('alertdialog').getByRole('button', { name: app.t('Block'), exact: true }).click();
  // The app never writes two periods in a row ("Marta C..").
  await expect(app.page.getByText(app.t('You blocked {name}.', { name: 'Marta C' })).first()).toBeVisible();
  await expect(composer(app)).toHaveCount(0);
  await expect(bubble(app, 'Do you have the click track for the new arrangement?')).toHaveCount(0);
  await app.check('direct chat, blocked');
  await shot(app, 'report-7-direct');
  await app.page.getByRole('button', { name: app.t('Unblock'), exact: true }).filter({ visible: true }).click();
  await expect(composer(app)).toBeVisible();
  await expect(bubble(app, 'Do you have the click track for the new arrangement?')).toBeVisible();
});

test('@smoke Duo: with the keyboard up for the note, Send report is still in reach', async ({ app }) => {
  test.skip(!/^duo-(open|book|laptop|closed)$/.test(test.info().project.name), 'the foldable, held as people write on it');
  await openBandChat(app);
  const open = async () => {
    await openMenu(app, THEIRS);
    await app.page.getByRole('button', { name: app.t('Report'), exact: true }).click();
    await expect(report(app)).toBeVisible();
  };
  await open();
  if (test.info().project.name === 'duo-book') {
    await tapNav(app);
    await expect(report(app)).toHaveCount(0);
    await app.open();
    await openBandChat(app);
    await open();
  }
  await report(app).locator('label').filter({ hasText: app.t('Something else') }).click();
  const note = report(app).getByRole('textbox', { name: app.t('Add a note (optional)') });
  const kb = await showKeyboard(app, note);
  await note.pressSequentially('Every day');
  await expect(note).toBeInViewport({ ratio: 0.5 });
  const send = report(app).getByRole('button', { name: app.t('Send report') });
  await expect(send).toBeInViewport({ ratio: 1 });
  await shot(app, 'report-8-keyboard');
  await send.click();
  await expect(app.page.getByText(app.t('Thanks. We look at every report within 24 hours.'))).toBeVisible();
  await kb.hide();
});

test('@smoke offline: the report says so and keeps what was typed', async ({ app }) => {
  await openBandChat(app);
  await openMenu(app, THEIRS);
  await app.page.getByRole('button', { name: app.t('Report'), exact: true }).click();
  await report(app).locator('label').filter({ hasText: app.t('Spam') }).click();
  await report(app).getByRole('textbox', { name: app.t('Add a note (optional)') }).fill('Every day');
  await app.page.context().setOffline(true);
  await report(app).getByRole('button', { name: app.t('Send report') }).click();
  await expect(report(app).getByText(app.t('No connection. What you wrote is kept: send it when you’re back online.'))).toBeVisible();
  await report(app).getByRole('button', { name: app.t('Close') }).click();
  await expect(report(app)).toHaveCount(0);
  await app.page.context().setOffline(false);
  await openMenu(app, THEIRS);
  await app.page.getByRole('button', { name: app.t('Report'), exact: true }).click();
  await expect(report(app).getByRole('radio', { name: app.t('Spam') })).toBeChecked();
  await expect(report(app).getByRole('textbox', { name: app.t('Add a note (optional)') })).toHaveValue('Every day');
  await report(app).getByRole('button', { name: app.t('Send report') }).click();
  await expect(app.page.getByText(app.t('Thanks. We look at every report within 24 hours.'))).toBeVisible();
});

// Owner, Dec 23 (1.0.36): the event's chat went on the server and stayed in the
// list, opened onto "No messages yet" and could not be removed.
test("@smoke a deleted event's chat leaves the list with it", async ({ app }) => {
  await openChatTab(app);
  await expect(chatItem(app, SEED.gigToday)).toBeVisible();
  await openEvent(app, SEED.gigToday);
  await eventOption(app, 'Delete this gig');
  const name = app.t('Delete {name}?', { name: SEED.gigToday });
  await app.page
    .getByRole('alertdialog', { name })
    .or(app.page.getByRole('dialog', { name }))
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Confirm delete'))}|${escapeRe(app.t('Delete'))})$`) })
    .click();
  await expect.poll(async () => (await app.readDb()).events.some((e) => e.title === SEED.gigToday)).toBe(false);
  await app.settle();
  await openChatTab(app);
  await expect(chatItem(app, 'Velvet Static')).toBeVisible();
  await expect(chatItem(app, SEED.gigToday)).toHaveCount(0);
});

// What was written for that chat and never went is not lost with it.
const UNSENT = 'I can bring the amp and both cables';
async function deleteGigWithUnsentText(app: App) {
  await openChatTab(app);
  await expect(chatItem(app, SEED.gigToday)).toBeVisible();
  const db = await app.readDb();
  const event = db.events.find((e) => e.title === SEED.gigToday)!;
  const chat = db.chats.find((c) => c.event_id === event.id)!;
  // The server said no to it while the phone was coming back online.
  await app.page.evaluate(({ uid, chatId, body }) => {
    localStorage.setItem(`bw:chat_outbox:${uid}`, JSON.stringify([{ chatId, clientId: 'e2e-unsent', body, createdAt: new Date().toISOString(), refused: '' }]));
  }, { uid: DEMO_USER_ID, chatId: chat.id as string, body: UNSENT });
  await openEvent(app, SEED.gigToday);
  await eventOption(app, 'Delete this gig');
  const name = app.t('Delete {name}?', { name: SEED.gigToday });
  await app.page
    .getByRole('alertdialog', { name })
    .or(app.page.getByRole('dialog', { name }))
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Confirm delete'))}|${escapeRe(app.t('Delete'))})$`) })
    .click();
}

const unsent = (app: App) => app.page.getByRole('dialog', { name: app.t('Message not sent') });

test('@smoke text not sent to a deleted event’s chat is shown, to copy', async ({ app }) => {
  await deleteGigWithUnsentText(app);
  await expect(unsent(app)).toContainText(app.t('Not sent: this event was deleted, and its chat with it.'));
  await expect(unsent(app)).toContainText(UNSENT);
  const copy = unsent(app).getByRole('button', { name: app.t('Copy the message: {text}', { text: UNSENT }) });
  expect((await copy.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await app.settle();
  await app.check('unsent text');
  await shot(app, 'report-9-unsent');
  await unsent(app).getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(unsent(app)).toHaveCount(0);
  await expect.poll(() => app.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bw:chat_outbox:')).map((k) => localStorage.getItem(k)).join(''))).not.toContain(UNSENT);
});

for (const lang of ['en', 'de'] as const) {
  test.describe(`text at 200%, ${lang}`, () => {
    test.use({ lang });
    test('@smoke every word of the report sheet and the block question is whole', async ({ app }) => {
      await openBandChat(app);
      await openMenu(app, THEIRS);
      await app.page.getByRole('button', { name: app.t('Report'), exact: true }).click();
      await expect(report(app)).toBeVisible();
      await largeText(app);
      expect(await cutText(report(app))).toEqual([]);
      await report(app).locator('label').filter({ hasText: app.t('Something else') }).click();
      await expect(report(app).getByRole('button', { name: app.t('Send report') })).toBeInViewport({ ratio: 1 });
      await report(app).getByRole('button', { name: app.t('Send report') }).click();
      const sent = app.page.getByRole('dialog', { name: app.t('Report sent') });
      await expect(sent).toBeVisible();
      expect(await cutText(sent)).toEqual([]);
    });
  });
}
