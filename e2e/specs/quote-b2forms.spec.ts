import { test, expect, type App } from '../fixtures';
import { quoteMore, quotePage } from '../support/flows';

/**
 * Dec 20 feedback, quotes (block 7 b2 forms):
 * 158 "Mark as sent" on a draft says "Marked as sent" with Undo; the quote
 *     stays open, now Sent, and Undo puts it back to Draft.
 * 159 a notification about a quote that is gone says "This quote was
 *     deleted." with See all quotes, never the list in silence.
 *
 * Demo quote (src/lib/demo/seed.ts): Q-2026-0012 Rachel Kim, 40th birthday party (draft).
 */

const BIRTHDAY = '10000384-0000-4000-8000-000000000900';
const GONE = '10000399-0000-4000-8000-000000000999';

const toast = (app: App, message: string) => app.page.locator('.bw-toast').filter({ hasText: app.t(message) }).last();
const quoteRow = async (app: App, id: string) => (await app.readDb()).quotes.find((q) => q.id === id);

/** What a notification about a quote does (AuthenticatedApp's push-navigate). */
async function notifyQuote(app: App, quoteId: string) {
  await app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'quotes', quoteId: id } })), quoteId);
}

test('158: Mark as sent says so, keeps the quote open, and Undo takes it back', async ({ app }) => {
  await notifyQuote(app, BIRTHDAY);
  await expect(quotePage(app)).toBeVisible();
  await app.settle();
  await quoteMore(app, 'Mark as sent');

  const sent = toast(app, 'Marked as sent');
  await expect(sent).toBeVisible();
  await expect(quotePage(app)).toBeVisible();
  await expect.poll(async () => (await quoteRow(app, BIRTHDAY))?.status).toBe('sent');
  await app.check('158-marked-as-sent');

  await sent.getByRole('button', { name: app.t('Undo'), exact: true }).click();
  await expect.poll(async () => (await quoteRow(app, BIRTHDAY))?.status).toBe('draft');
  await expect(app.page.getByTestId('quote-state').filter({ visible: true }).first()).toHaveText(app.t('Not sent yet'));
});

test('159: a notification about a deleted quote says so', async ({ app }) => {
  await notifyQuote(app, GONE);
  await expect(app.page.getByText(app.t('This quote was deleted.')).first()).toBeVisible();
  await app.check('159-quote-deleted');
  await app.button('See all quotes').first().click();
  await expect(app.page.getByText(app.t('This quote was deleted.'))).toHaveCount(0);
});
