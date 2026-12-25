import { test, expect, type App } from '../fixtures';
import { openCreate, SEED } from '../support/flows';

/**
 * A push tapped while an admin types a NEW quote asks first and loses nothing: a push about
 * another quote, one about a gig, and "We couldn't email Noa" (its notice is read from the
 * server before it opens). Before the guard the quote closed without a question.
 */
const BIRTHDAY = '10000384-0000-4000-8000-000000000900'; // Q-2026-0012, Rachel Kim (draft)
const NOTICE = '1000ab09-0000-4000-8000-000000000009';
const TYPED = 'Dana Whitfield';

const push = (app: App, detail: Record<string, unknown>) =>
  app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);

const field = (app: App) =>
  app.page
    .getByPlaceholder(app.t('Client full name'))
    .or(app.page.getByRole('textbox', { name: app.t('Client full name'), exact: true }))
    .filter({ visible: true })
    .first();
const question = (app: App) => app.page.getByRole('dialog', { name: app.t('Save this quote as a draft?') });
const saved = async (app: App) => (await app.readDb()).quotes.filter((q) => q.client_name === TYPED).length;

async function noaNotEmailed(app: App) {
  await app.editDb((db) => {
    db.notifications = [
      {
        id: '1000ab09-0000-4000-8000-000000000009', user_id: db.band_members.find((m) => m.role === 'admin')?.user_id, band_id: '10000064-0000-4000-8000-000000000100', type: 'system',
        title: 'We couldn’t email Noa B.', body: 'Hudson Valley Wedding: send them a message.', read: false, priority: 'high', created_at: '2026-11-16T14:00:00.000Z',
        data: {
          kind: 'sub_not_emailed', server: true, email_kind: 'cancelled', band_id: '10000064-0000-4000-8000-000000000100', band_name: 'Velvet Static',
          deputy_name: 'Noa B.', email: null, phone: '+10000000002', event_title: 'Hudson Valley Wedding', event_date: '2026-11-21', venue: 'Glenwood Manor', role: 'Drums',
        },
      },
      ...(db.notifications ?? []),
    ];
  });
}

const PUSHES = [
  {
    name: 'about another quote',
    detail: async () => ({ screen: 'quotes', quoteId: BIRTHDAY }),
    opened: (app: App) => app.page.getByTestId('quote-state').filter({ visible: true }).first(),
  },
  {
    name: 'about a gig',
    detail: async (app: App) => ({ screen: 'event', eventId: (await app.readDb()).events.find((e) => e.title === SEED.gigToday)!.id }),
    opened: (app: App) => app.page.getByText(SEED.gigToday).filter({ visible: true }).first(),
  },
  {
    name: '"We couldn’t email Noa"',
    detail: async () => ({ screen: 'notice', noticeId: NOTICE }),
    opened: (app: App) => app.page.getByRole('group', { name: app.t('Message {name}', { name: 'Noa B.' }) }).filter({ visible: true }).first(),
  },
];

for (const p of PUSHES) {
  test(`@smoke a push ${p.name}, tapped while typing a new quote, asks first and loses nothing`, async ({ app }) => {
    await noaNotEmailed(app);
    const detail = await p.detail(app);
    await openCreate(app, 'New quote');
    await field(app).fill(TYPED);

    // Keep editing: the quote is still there with what was typed, and nothing opened.
    await push(app, detail);
    await expect(question(app)).toBeVisible();
    await app.check(`push ${p.name}: the question over the new quote`);
    await question(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
    await expect(question(app)).toHaveCount(0);
    await expect(field(app)).toHaveValue(TYPED);
    expect(await saved(app)).toBe(0);

    // Save draft: saved once, then the push opens its screen.
    await push(app, detail);
    await question(app).getByRole('button', { name: app.t('Save draft'), exact: true }).click();
    await expect(p.opened(app)).toBeVisible();
    await expect(field(app)).toHaveCount(0);
    expect(await saved(app)).toBe(1);
  });
}

test('@smoke typed while the "We couldn’t email Noa" notice is still loading: it asks then too', async ({ app }) => {
  await noaNotEmailed(app);
  await openCreate(app, 'New quote');
  await expect(field(app)).toBeVisible();
  await app.page.evaluate(() => {
    (window as unknown as { __bwDemoReads?: Record<string, string> }).__bwDemoReads = { notifications: 'slow' };
  });
  await push(app, { screen: 'notice', noticeId: NOTICE }); // nothing typed yet: no question
  await field(app).fill(TYPED);
  await expect(question(app)).toBeVisible();
  await question(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).click();
  await expect(field(app)).toHaveValue(TYPED);
});

test('Discard in the question of a "We couldn’t email Noa" push: the notice opens, nothing is saved', async ({ app }) => {
  await noaNotEmailed(app);
  await openCreate(app, 'New quote');
  await field(app).fill(TYPED);
  await push(app, { screen: 'notice', noticeId: NOTICE });
  await question(app).getByRole('button', { name: app.t('Discard'), exact: true }).click();
  await expect(PUSHES[2].opened(app)).toBeVisible();
  await expect(field(app)).toHaveCount(0);
  expect(await saved(app)).toBe(0);
});
