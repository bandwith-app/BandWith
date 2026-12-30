import { test, expect, type App } from '../fixtures';
import { systemBack } from '../support/flows';

/** Every road out of an accepted quote leads back to it, not to the list (the walk of 12-30, A6). */
const openGig = (app: App) => app.page.getByRole('button', { name: app.t('Open gig'), exact: true }).filter({ visible: true }).first();

async function openWedding(app: App) {
  await app.page.getByRole('button', { name: new RegExp(app.t('ACTIVE QUOTES'), 'i') }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: /Hudson Valley Wedding Emma/ }).filter({ visible: true }).first().click();
  await app.settle();
}

async function back(app: App) {
  await systemBack(app);
  await app.settle();
}

test('@smoke a quote, Prepare contract, Save for later, Back: the quote again', async ({ app }) => {
  await app.editDb((db: any) => { db.contracts = db.contracts.filter((c: any) => c.title !== 'Wedding performance agreement'); });
  await app.settle();
  await openWedding(app);
  await app.page.getByRole('button', { name: app.t('Prepare contract'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Save for later'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  const close = app.page.getByRole('button', { name: app.t('Close'), exact: true }).filter({ visible: true });
  if (await close.count()) await close.first().click();
  await app.settle();
  await back(app);
  await expect(app.page.getByRole('button', { name: app.t('Prepare contract') }).or(app.page.getByRole('button', { name: /draft/i })).filter({ visible: true }).first()).toBeVisible();
  await expect(openGig(app)).toBeVisible();
});

test('@smoke a quote, Open gig, Back: the quote again', async ({ app }) => {
  await openWedding(app);
  await openGig(app).click();
  // The gig is up, over the quote.
  await expect(openGig(app)).toHaveCount(0);
  await expect(app.page.getByRole('button', { name: /LOAD-IN/i }).filter({ visible: true }).first()).toBeVisible();
  await app.settle();
  await back(app);
  await expect(openGig(app)).toBeVisible();
});
