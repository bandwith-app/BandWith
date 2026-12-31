import { test, expect, type App } from '../fixtures';
import { addGigAbroad } from '../support/abroad';
import { shot } from '../support/b2';
import { cutText, largeText } from '../support/largeText';
import { moneyCard, openMoneyFlow as toMoneyFlow, openMoneyPage } from '../support/money';

/**
 * Money in, money out, left (hub, Dec 22). Home, Money flow and Analytics each had a "Revenue"
 * of their own: Money flow's counted only what was typed by hand, so a client's payment recorded
 * on the gig read $0 there. Now Money flow and Analytics show the same three numbers, a payment
 * typed twice counts once, and one the app can't place is listed "To check".
 *
 * Demo band, New York, by payment day in 2026: in $3,160, out $2,300, left $860. Expected
 * profit goes by the gigs' own dates, so it is another number.
 */
type DB = Parameters<Parameters<App['editDb']>[0]>[0];

const seen = (app: App, id: string) => app.page.getByTestId(id).filter({ visible: true }).first();
const cash = (app: App) => seen(app, 'money-cash-chart');
/** Cents only when there are some, as everywhere in Money. */
const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;

/** A musician the band paid this year (never a gig abroad), and the gig. */
function paid(db: DB) {
  const gigOf = (id: unknown) => db.events.find((e) => e.id === id);
  const pay = db.event_members.find(
    (m) => m.paid_at && String(m.paid_on ?? m.paid_at) >= '2026-01-01' && Number(m.fee) > 0 && (gigOf(m.event_id)?.currency ?? 'USD') === 'USD',
  )!;
  return { pay, gig: gigOf(pay.event_id)! };
}
/** That musician has not tapped Received yet. */
const notConfirmed = (app: App) =>
  app.editDb((db) => {
    paid(db).pay.received_at = null;
  });
/**
 * The gig's pays of that amount typed by hand as well, and one more: each recorded payment is one
 * typed entry, the last has none left.
 */
const typedTwice = (app: App) =>
  app.editDb((db, { me }) => {
    const { pay, gig } = paid(db);
    const day = String(pay.paid_on ?? pay.paid_at).slice(0, 10);
    const now = new Date().toISOString();
    const same = db.event_members.filter((m) => m.event_id === gig.id && m.paid_at && Number(m.fee) === Number(pay.fee)).length;
    for (let i = 0; i <= same; i += 1) {
      db.transactions.push({
        id: `e2e00000-0000-4000-8000-0000000c00${10 + i}`, band_id: gig.band_id, event_id: gig.id, title: `Cash ${i + 1}`, amount: Number(pay.fee), type: 'expense', category: 'OTHER', date: day,
        created_by: me, description: null, created_at: now, updated_at: now,
      });
    }
  });

async function openAnalytics(app: App) {
  await openMoneyPage(app);
  // The year's numbers and the chart: folded on a phone.
  await moneyCard(app, 'money-overview');
  await moneyCard(app, 'money-cash-chart');
}
/** Back from Money flow to the months: on two columns their row is beside it. */
async function backToMonths(app: App) {
  if (!(await app.page.getByTestId('money-row-months').filter({ visible: true }).count()))
    await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
  await moneyCard(app, 'money-cash-chart');
}
async function openMoneyFlow(app: App) {
  await toMoneyFlow(app);
  await expect(seen(app, 'flow-in')).toBeVisible();
  await app.settle();
}

test('@smoke @desktop Analytics and Money flow say the same: in, out, left', async ({ app }) => {
  await notConfirmed(app);
  const sent = usd(Number(paid(await app.readDb()).pay.fee));
  await openAnalytics(app);
  for (const text of ['$3,160', '$2,300', '$860', app.t('Left')]) await expect(cash(app)).toContainText(text);
  await expect(cash(app)).toContainText(app.t('Money out includes {amount} sent to musicians and not received yet.', { amount: sent }));
  await moneyCard(app, 'money-overview');
  await expect(seen(app, 'money-tile-net')).toContainText(app.t('Expected profit'));
  const tile = async (id: string) => Number((await seen(app, `money-tile-${id}`).innerText()).match(/\$([\d,.]+)/)![1].replace(/,/g, ''));
  expect(await tile('net')).toBe((await tile('booked')) - (await tile('musicians')) - (await tile('expenses')));
  await shot(app, 's1-analytics');
  await moneyCard(app, 'money-cash-chart');
  await cash(app).scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, 's2-analytics-cash');
  await app.check('Analytics, money in and out');

  await openMoneyFlow(app);
  await expect(seen(app, 'flow-in')).toContainText('$3,160');
  await expect(seen(app, 'flow-out')).toContainText('$2,300');
  await expect(seen(app, 'flow-left')).toContainText('$860');
  await expect(seen(app, 'flow-notes')).toContainText(sent);
  await shot(app, 's3-flow');
  await app.check('Money flow, in, out and left');
  await backToMonths(app);
  await expect(cash(app)).toBeVisible();
});

test('@smoke a pay typed by hand too: it counts once and says so, one too many is to check', async ({ app }) => {
  await typedTwice(app);
  const db = await app.readDb();
  const { pay, gig } = paid(db);
  const typed = (db.transactions as { title: string }[]).filter((x) => /^Cash \d+$/.test(x.title)).length;
  await openAnalytics(app);
  await expect(cash(app)).toContainText(app.t('Some entries may be counted twice: check them in Money flow.'));
  await openMoneyFlow(app);
  await expect(seen(app, 'flow-out')).toContainText(usd(2300 + Number(pay.fee)));
  const list = seen(app, 'flow-check');
  await expect(list.getByRole('button')).toHaveCount(1);
  await expect(seen(app, 'flow-once')).toContainText(String(gig.title));
  await list.scrollIntoViewIfNeeded();
  await app.settle();
  await shot(app, 's4-check');
  await app.check('Money flow with an entry to check');
  await list.getByRole('button').click();
  await app.settle();
  await shot(app, 's5-check-row');
  // It was that payment: deleted here, it is gone from Analytics too, which stayed open underneath.
  await app.page.getByRole('button', { name: new RegExp(`Cash ${typed}\\b`) }).filter({ visible: true }).last().click();
  const sheet = app.page.getByRole('dialog', { name: app.t('Edit transaction') });
  await sheet.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await app.page.getByRole('dialog', { name: app.t('Delete this transaction?') }).getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect(list).toHaveCount(0);
  await expect(seen(app, 'flow-out')).toContainText('$2,300');
  // A list caught halfway through a scroll can have a row on the fold: the test ends on Analytics.
  await backToMonths(app);
  await expect(cash(app)).toContainText('$2,300');
  await expect(cash(app)).not.toContainText(app.t('Some entries may be counted twice: check them in Money flow.'));
  await app.settle();
});

for (const lang of ['de', 'fr'] as const) {
  test.describe(`the phone's text at 200% (${lang})`, () => {
    test.use({ lang });
    test('@smoke every word is whole', async ({ app }) => {
      test.skip(!['phone-portrait', 'android', 'duo-closed'].includes(test.info().project.name), 'phones');
      await app.editDb((db) => addGigAbroad(db));
      await notConfirmed(app);
      await typedTwice(app);
      await openAnalytics(app);
      await cash(app).scrollIntoViewIfNeeded();
      await shot(app, `s6-analytics-${lang}`);
      await openMoneyFlow(app);
      await shot(app, `s7-flow-${lang}`);
      await largeText(app);
      await app.settle();
      await shot(app, `s8-flow-200-${lang}`);
      const page = seen(app, 'flow-in').locator('xpath=ancestor::*[.//*[@data-testid="flow-check"]][1]');
      expect(await cutText(page)).toEqual([]);
      await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).last().click();
      // Back on Money the months are folded to their row again.
      await moneyCard(app, 'money-cash-chart');
      await cash(app).scrollIntoViewIfNeeded();
      await app.settle();
      await shot(app, `s9-analytics-200-${lang}`);
      expect(await cutText(cash(app).locator('dl'))).toEqual([]);
    });
  });
}
