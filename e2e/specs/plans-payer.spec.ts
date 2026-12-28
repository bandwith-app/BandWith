import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { bandOf, daysFromNow, longDay, openPlan, planSection, setBandPlan, switchPlansOn, type Db } from '../support/plans';
import { openHubPage } from '../support/hub';

/**
 * Who pays always knows where they stand, and nobody pays twice (walk of 28 December, G1 to G13). One person's story,
 * with the server's answers written in the demo's rows: Free, the send that uses the month, a payment on its way,
 * Pro, a refused card (as an admin and as a member), the card that works again, canceled.
 */
const plansSold = (db: Db) => {
  switchPlansOn(db);
  db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
  db.plan_settings = [{ key: 'grace_days', value: 7 }];
};
const paid = (over: Record<string, unknown> = {}, bandRow: Record<string, unknown> = {}) => (db: Db, { me }: { me: string }) => {
  plansSold(db);
  setBandPlan(db, me, { plan: 'pro', source: 'paddle', status: 'active', ...bandRow });
  Object.assign(db.billing_accounts.find((a) => a.id === 'e2e-account')!, { band_id: bandOf(db, me), current_period_end: daysFromNow(30), ...over });
};
const refused = paid({ status: 'past_due' }, { status: 'past_due', past_due_since: daysFromNow(0) });
const buy = (app: App) => planSection(app).getByRole('button', { name: /^(Monthly|Yearly)|a month|a year/ });
const homeCard = (app: App) => app.page.getByTestId('plan-card-refused-home').filter({ visible: true });

test('a payment on its way: no way to pay again, through leaving and coming back, then Pro is on', async ({ app }) => {
  await app.editDb((db) => plansSold(db as Db));
  await openPlan(app);
  await expect(buy(app).first()).toBeVisible();
  const band = bandOf((await app.readDb()) as Db, DEMO_USER_ID);
  // What the checkout leaves when it says the payment went through (planArrival.ts).
  await app.page.evaluate(([key]) => localStorage.setItem(key, JSON.stringify({ plan: 'pro', at: Date.now() })), [`bw-paid:${DEMO_USER_ID}:${band}`]);
  await app.page.reload();
  await openPlan(app);
  // Nor from the plan's card beside it (the pane, the Band page).
  await expect(app.page.getByTestId('plan-card-upgrade').filter({ visible: true })).toHaveCount(0);
  await expect(planSection(app).getByTestId('plan-arriving')).toContainText(app.t('Payment received, turning your plan on'));
  await expect(buy(app)).toHaveCount(0);
  await app.check('Plan: payment on its way');
  // The payment reaches the server.
  await app.editDb((db, ids) => paid()(db as Db, ids));
  await openPlan(app);
  await expect(planSection(app)).toContainText(app.t('Paid by you. Renews on {date}.', { date: longDay(30) }));
  await expect(planSection(app).getByTestId('plan-arriving')).toHaveCount(0);
  await app.check('Plan: Pro, paid by me');
});

test('@smoke a refused card: on Home with the last day, "Update the card" in Plan, nothing to buy; and gone when it works', async ({ app }) => {
  await app.editDb((db, ids) => refused(db as Db, ids));
  const line = app.t('The last payment didn’t go through. Update the card by {date} to keep {plan}.', { plan: 'Pro', date: longDay(7) });
  await expect(homeCard(app)).toContainText(line);
  await app.check('Home: refused card');
  await openPlan(app);
  await expect(planSection(app)).toContainText(line);
  await expect(planSection(app).getByTestId('plan-card-refused').getByRole('button', { name: app.t('Update the card') })).toBeVisible();
  await expect(buy(app)).toHaveCount(0);
  await app.check('Plan: refused card');
  await app.editDb((db, ids) => paid()(db as Db, ids));
  await expect(homeCard(app)).toHaveCount(0);
});

test('the payer is no longer an admin: still told, on Home', async ({ app }) => {
  await app.editDb((db, ids) => refused(db as Db, ids));
  await app.setRole('member');
  await expect(homeCard(app)).toContainText(longDay(7));
  await expect(homeCard(app).getByRole('button', { name: app.t('Update the card') })).toBeVisible();
  await app.check('Home: refused card, member');
});

test('canceled: until which day, and what then', async ({ app }) => {
  await app.editDb((db, ids) => paid({ cancel_at: daysFromNow(30) })(db as Db, ids));
  await openPlan(app);
  await expect(planSection(app)).toContainText(app.t('Canceled. {plan} until {date}, then Free: nothing is deleted.', { plan: 'Pro', date: longDay(30) }));
  await expect(planSection(app).getByTestId('plan-manage')).toBeVisible();
  await app.check('Plan: canceled');
});

test('Free: the send that uses this month’s client event says so before it goes', async ({ app }) => {
  await app.editDb((db) => {
    plansSold(db as Db);
    (db as Db).plan_limits = [{ plan: 'free', key: 'client_events_month', value: 1 }];
    for (const t of ['quote_links', 'quote_link_retired', 'contracts']) (db as Db)[t] = [];
  });
  await openHubPage(app, 'Contracts & docs');
  await app.button('New contract').first().click();
  await app.settle();
  await app.page.getByTestId('contract-gig-picker').getByRole('button', { name: new RegExp(app.t('From the quote')) }).first().click();
  await app.settle();
  await app.button('Send', { exact: true }).last().click();
  await expect(app.page.getByTestId('contract-send')).toBeVisible();
  await expect(app.page.getByTestId('client-event-note')).toContainText('Uses this month’s client event. The next one opens on');
  await app.check('Contract: what this send uses');
});

test('two subscriptions on one band: both, with a way out each, and that they are paid twice', async ({ app }) => {
  await app.editDb((db, ids) => {
    paid()(db as Db, ids);
    const accounts = (db as Db).billing_accounts;
    accounts.push({ ...accounts.find((a) => a.id === 'e2e-account')!, id: 'e2e-second', provider: 'google' });
  });
  await openPlan(app);
  const two = planSection(app).getByTestId('plan-two-subscriptions');
  await expect(two).toContainText(app.t('You pay twice for this band'));
  await expect(two.getByRole('listitem')).toHaveCount(2);
  await two.scrollIntoViewIfNeeded();
  await app.check('Plan: two subscriptions');
});

// Third payments review 12-28, M4: "Update the card" here made both of them pay.
test('another admin pays for the band now, and my own card is refused: cancel mine, on Home and in Plan', async ({ app }) => {
  await app.editDb((db, ids) => {
    refused(db as Db, ids);
    const accounts = (db as Db).billing_accounts;
    const mine = accounts.find((a) => a.id === 'e2e-account')!;
    mine.past_due_since = daysFromNow(-2);
    accounts.push({ ...mine, id: 'e2e-other', payer_user_id: 'someone-else', status: 'active', past_due_since: null });
    Object.assign((db as Db).band_plans.find((r) => r.band_id === bandOf(db as Db, ids.me))!, { billing_account_id: 'e2e-other', status: 'active', past_due_since: null });
  });
  const line = app.t('Another admin pays for this band now, and the last payment for your own {plan} didn’t go through. Cancel yours: if your card works again, you both pay.', { plan: 'Pro' });
  await expect(homeCard(app)).toContainText(line);
  await expect(homeCard(app).getByRole('button', { name: app.t('Cancel yours') })).toBeVisible();
  await app.check('Home: my own card refused, another admin pays');
  await openPlan(app);
  await expect(planSection(app)).toContainText(line);
  await expect(planSection(app).getByTestId('plan-card-refused').getByRole('button', { name: app.t('Cancel yours') })).toBeVisible();
  await expect(planSection(app).getByRole('button', { name: app.t('Update the card') })).toHaveCount(0);
  await expect(buy(app)).toHaveCount(0);
  await app.check('Plan: my own card refused, another admin pays');
});

test('before buying: another admin’s paused Pro is still there', async ({ app }) => {
  await app.editDb((db, ids) => {
    plansSold(db as Db);
    const d = db as Db;
    const band = bandOf(d, ids.me);
    const other = d.band_members.find((m) => m.band_id === band && m.user_id !== ids.me && m.is_active !== false)!;
    other.role = 'admin';
    d.billing_accounts = [...(d.billing_accounts ?? []), { id: 'e2e-paused', payer_user_id: other.user_id, plan: 'pro', status: 'paused', provider: 'google', band_id: band, current_period_end: daysFromNow(10) }];
  });
  await openPlan(app);
  await expect(buy(app).first()).toBeVisible();
  await expect(planSection(app).getByTestId('plan-other-running')).toHaveText(app.t('Another admin still has a Pro for this band. Yours will be the one in use, but theirs can charge them again: ask them to cancel it.'));
  await app.check('Plan: another admin’s paused Pro, before buying');
});
