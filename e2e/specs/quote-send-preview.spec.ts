import { test, expect, type App } from '../fixtures';
import { escapeRe, isWide, openCreate, pickQuoteDate } from '../support/flows';

/**
 * Before a new quote goes out (owner, Dec 15): Preview & send shows every page
 * of the PDF as the client gets it, with Send to client as the way forward.
 * Send to client saves the quote and opens the share screen, which emails the
 * client's link by itself and keeps the other channels at hand.
 */
async function openPreview(app: App) {
  await openCreate(app, 'New quote');
  await app.page.getByPlaceholder(app.t('Client full name')).filter({ visible: true }).first().fill('Rachel Kim');
  await app.page.getByPlaceholder('client@example.com').filter({ visible: true }).first().fill('rachel@example.com');
  const next = async () => {
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('NEXT'))}$`, 'i') }).filter({ visible: true }).last().click();
    await app.settle();
  };
  const wide = await isWide(app);
  if (!wide) await next();
  await pickQuoteDate(app);
  if (!wide) await next();
  await app.page.getByRole('button', { name: app.t('Preview & send') }).filter({ visible: true }).last().click();
  const preview = app.page.getByTestId('quote-send-preview');
  await expect(preview.getByRole('img').first()).toBeVisible({ timeout: 20_000 });
  return preview;
}

test('Preview & send: the client’s PDF first, then Send to client emails it from the share screen', async ({ app }, info) => {
  const preview = await openPreview(app);
  await expect(preview.getByRole('img').first()).toHaveAttribute('src', /^data:image\/jpeg/);
  await expect(app.page.getByText(app.t('Saves the quote and emails {email} the link to it, with the PDF.', { email: 'rachel@example.com' }))).toBeVisible();
  await app.page.screenshot({ path: `/tmp/claude-502/s/910367975779/scratchpad/shotsG/${info.project.name}-preview.png` });
  await app.page.getByRole('button', { name: app.t('Send to client') }).filter({ visible: true }).last().click();
  // The share screen opens on the saved quote and says it is sending (or sent) the email.
  await expect(app.page.getByRole('dialog', { name: new RegExp(`^(${escapeRe(app.t('Quote PDF ready'))}|${escapeRe(app.t('Quote sent'))})$`) })).toBeVisible({ timeout: 20_000 });
  await expect(app.page.getByRole('status').filter({ hasText: 'rachel@example.com' }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await app.page.screenshot({ path: `/tmp/claude-502/s/910367975779/scratchpad/shotsG/${info.project.name}-sent.png` });
});

test('Other ways saves the quote and opens the share screen without sending anything', async ({ app }) => {
  await openPreview(app);
  await app.page.getByRole('button', { name: app.t('Other ways') }).filter({ visible: true }).last().click();
  // 12-20 #138: the send screen is "Send to Rachel", the ways to send first.
  await expect(app.page.getByRole('heading', { level: 1, name: app.t('Send to {name}', { name: 'Rachel' }) }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect(app.page.getByText(app.t('Sending the quote to {email}…', { email: 'rachel@example.com' }))).toHaveCount(0);
});
