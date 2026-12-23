import { test, expect, type App } from '../fixtures';
import { back } from '../support/flows';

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
  await expect((await rows(app)).getByRole('button', { name: new RegExp(`^${app.t('Vote')}`) })).toHaveCount(1);
  await app.check('Home, asked if free for a gig not confirmed yet');

  // The same two questions, and no other, are what Notifications waits for.
  await page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true }).first().click();
  await app.settle();
  // A section's name is the heading of its first row.
  const waiting = await page.getByRole('heading', { name: app.t('Needs your answer') }).filter({ visible: true }).first().evaluate((h) => {
    const rows = [...h.closest('ul')!.querySelectorAll('li')];
    const from = rows.findIndex((li) => li.contains(h));
    const to = rows.findIndex((li, i) => i > from && !!li.querySelector('h3'));
    return rows.slice(from, to < 0 ? undefined : to).map((li) => li.textContent ?? '');
  });
  expect(waiting.length).toBeGreaterThan(0);
  for (const w of waiting) expect(w, 'a question with no row on Home').toMatch(new RegExp(`${ASKED}|rehearsal dates`));
  await page.goto('/');
  await app.settle();

  // Answer opens the gig on the question; answered, the row is gone.
  await (await rows(app)).filter({ hasText: ASKED }).getByRole('button').last().click();
  const question = page.getByRole('group', { name: app.t('Are you free?') }).filter({ visible: true }).last();
  await expect(question).toBeInViewport();
  await question.getByRole('button').first().click();
  await app.settle();
  await back(app);
  await expect((await rows(app)).filter({ hasText: ASKED })).toHaveCount(0);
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
