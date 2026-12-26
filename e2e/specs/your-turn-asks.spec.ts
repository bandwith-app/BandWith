import { test, expect, type App } from '../fixtures';
import { back, SEED } from '../support/flows';

/**
 * Hub N10 (Dec 22): a person who only looks at Home never misses a question. Everything Notifications
 * files under "Needs your answer" has a row in "Your turn". The demo's admin is asked if they're free
 * for Jazz Club Night, a gig not confirmed yet: it was in Notifications only.
 */
test.use({ role: 'admin' });

const ASKED = 'Jazz Club Night';

async function rows(app: App) {
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  await expect(list).toBeVisible();
  const more = list.getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  if (await more.isVisible()) await more.click();
  return list.getByRole('listitem');
}

test('@smoke every question in Notifications has its row in Your turn, and the answer takes it away', async ({ app }) => {
  const { page } = app;
  const asked = (await rows(app)).filter({ hasText: ASKED });
  await expect(asked).toHaveCount(1);
  await expect(asked).toContainText(app.t('Possible gig'));
  await expect((await rows(app)).filter({ hasText: app.t('Rehearsal poll') })).toHaveCount(1);
  await app.check('Home, asked if free for a gig not confirmed yet');

  // The same two questions, and no other, are what Notifications waits for.
  await page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true }).first().click();
  await app.settle();
  const waiting = page.getByRole('group', { name: app.t('Your turn'), exact: true }).filter({ visible: true }).first().locator('[data-inbox-row]');
  await expect(waiting.first()).toBeVisible();
  // A poll's row carries the notice's own words until the poll has loaded, then the poll's name.
  const known = new RegExp(`${ASKED}|${SEED.poll}`);
  await expect.poll(async () => (await waiting.allTextContents()).filter((w) => !known.test(w)), 'a question with no row on Home').toEqual([]);
  await page.goto('/');
  await app.settle();

  // The row opens the gig on the question.
  await (await rows(app)).filter({ hasText: ASKED }).locator('[data-card-primary]').first().click();
  await expect(page.getByRole('group', { name: app.t('Are you free?') }).filter({ visible: true }).last()).toBeInViewport();
  await app.settle();
  await back(app);
  // 2.0: answered on the row itself. Undo takes it back; left alone it is sent, and the row is gone.
  const row = (await rows(app)).filter({ hasText: ASKED });
  await row.getByRole('button', { name: new RegExp(`^${app.t("I can't")}: `) }).click();
  await row.getByRole('button', { name: new RegExp(`^${app.t('Undo')}`) }).click();
  await row.getByRole('button', { name: new RegExp(`^${app.t("I'm free")}: `) }).click();
  await expect(row).toContainText(app.t("You said you're free"));
  await expect((await rows(app)).filter({ hasText: ASKED })).toHaveCount(0, { timeout: 20_000 });
});

test('@smoke a gig whose quote the client declined asks nobody any more', async ({ app }) => {
  await expect((await rows(app)).filter({ hasText: ASKED })).toHaveCount(1);
  await app.editDb((db) => {
    const gig = db.events.find((e) => e.title === ASKED)!;
    const quote = db.quotes.find((q) => q.converted_to_event_id === gig.id) ?? db.quotes.find((q) => q.status === 'negotiating')!;
    quote.converted_to_event_id = gig.id;
    quote.status = 'declined';
  });
  await expect((await rows(app)).first()).toBeVisible();
  await expect((await rows(app)).filter({ hasText: ASKED })).toHaveCount(0);
});
