import { test, expect, DEMO_USER_ID, type App } from '../fixtures';
import { escapeRe, openEvent, SEED } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';
import { bandOf, planSection, switchPlansOn, type Db } from '../support/plans';

/**
 * Paid plans, P3b (docs/plans/paid-plans.md §5.2): the limit prompt. The demo
 * refuses like the server's 161 (BW_PLAN_LIMIT:<key>) and reports it like
 * planAwareFetch does, so the prompt opens from the action that hit it.
 */

const prompt = (app: App) => app.page.getByTestId('plan-limit-sheet').filter({ visible: true });
const promptActions = (app: App) => app.page.getByTestId('plan-limit-actions').filter({ visible: true });

/**
 * A refusal the app did not cause itself (as planAwareFetch would report it).
 * The urgent pop-up of an unanswered invitation shows up a moment after
 * launch: it is closed first, like a person would, so the fixture's handler
 * never has to reach it under the prompt's scrim.
 */
async function refuse(app: App, key: string, used?: number, limit?: number, near = false) {
  const urgent = app.page.getByRole('button', { name: app.t('Dismiss alert'), exact: true });
  if (await urgent.waitFor({ state: 'visible', timeout: 3_000 }).then(() => true, () => false)) {
    await urgent.click().catch(() => {});
    await expect(urgent).toHaveCount(0);
  }
  await app.page.evaluate(
    ([k, u, l, n]) => window.dispatchEvent(new CustomEvent('bw:plan-limit', { detail: { key: k, used: u, limit: l, ...(n ? { near: true } : {}) } })),
    [key, used ?? null, limit ?? null, near] as const,
  );
}

/**
 * Plans on, with an old band gear limit row at what the demo already has:
 * since 218 gear has no limit, so the row is ignored.
 */
const oldGearLimit = (db: Db) => {
  switchPlansOn(db);
  const band = bandOf(db, DEMO_USER_ID);
  const bandGear = (db.inventory ?? []).filter((r) => r.band_id === band && !r.owner_id).length;
  db.plan_limits.push({ plan: 'free', key: 'gear_items', value: bandGear });
};

test.describe('Limit prompt (admin)', () => {
  test('@smoke a new client event over this month’s: the prompt says what counts, no prices, the way to the plan', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await refuse(app, 'client_events_month', 1, 1);
    await expect(prompt(app)).toBeVisible();
    await expect(prompt(app)).toHaveAttribute('data-key', 'client_events_month');
    await expect(app.page.getByRole('heading', { name: app.t('No room for a new client event this month') })).toBeVisible();
    await expect(prompt(app)).toContainText(
      app.t('{plan} includes one client event a month, and this month’s is used. A gig counts once, when its first quote or contract reaches the client. Your draft is saved: nothing is lost.', { plan: 'Free' }),
    );
    expect(await prompt(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Limit prompt: client event');
    await promptActions(app).getByRole('button', { name: app.t('See your plan') }).click();
    await expect(planSection(app)).toBeVisible();
  });

  test('@smoke band gear has no limit (218): saved past an old limit row, no prompt', async ({ app }) => {
    await app.editDb(oldGearLimit);
    await openHubPage(app, 'Gear & inventory');
    await app.page.getByRole('button', { name: app.t('Add equipment'), exact: true }).first().click();
    const sheet = app.page.getByRole('dialog').filter({ has: app.page.getByPlaceholder(app.t('e.g. Vocal mic, drum kit, DI box')) });
    await sheet.getByPlaceholder(app.t('e.g. Vocal mic, drum kit, DI box')).fill('Spare IEM pack');
    await sheet.getByRole('button', { name: app.t('Save item'), exact: true }).click();
    await expect.poll(async () => ((await app.readDb()).inventory ?? []).some((r) => r.name === 'Spare IEM pack')).toBe(true);
    await expect(app.page.getByTestId('plan-limit-sheet')).toHaveCount(0);
    await app.check('Gear past an old limit row');
  });

  // UX audit 12-15 E-9: the prompt comes before the New band form, not after filling it in.
  test('@smoke New band at the Free band limit: the prompt first, no form', async ({ app }) => {
    let freeAsAdmin = 0;
    await app.editDb((db, { me }) => {
      switchPlansOn(db);
      const paid = new Set((db.band_plans ?? []).filter((r) => r.plan !== 'free').map((r) => r.band_id));
      freeAsAdmin = (db.band_members ?? []).filter((m) => m.user_id === me && m.role === 'admin' && m.is_active !== false && !paid.has(m.band_id)).length;
      db.plan_limits.push({ plan: 'free', key: 'bands_as_admin', value: freeAsAdmin });
    });
    expect(freeAsAdmin).toBeGreaterThan(0);
    await openHub(app);
    await app.page.getByRole('button', { name: app.t('New band'), exact: true }).filter({ visible: true }).first().click();
    await expect(prompt(app)).toBeVisible();
    await expect(app.page.getByRole('heading', { name: app.t('No room for another Free band') })).toBeVisible();
    await expect(app.page.getByRole('dialog', { name: app.t('New band') })).toHaveCount(0);
    await app.check('Limit prompt before New band');
  });

  test('a second Free band: the account wording with the real number, no way to a plan from here', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await refuse(app, 'bands_as_admin', 2, 2);
    await expect(prompt(app)).toBeVisible();
    // Owner 12-13: the old title said "One Free band per account"; the limit is 2.
    await expect(app.page.getByRole('heading', { name: app.t('No room for another Free band') })).toBeVisible();
    await expect(prompt(app)).toContainText(
      app.t('Your account already runs {limit} Free bands as admin. To run another, make one of your bands Pro, or let someone else create it and invite you.', { limit: '2' }),
    );
    await expect(promptActions(app).getByRole('button', { name: app.t('See your plan') })).toHaveCount(0);
    await app.check('Limit prompt: second band');
    await promptActions(app).getByRole('button', { name: app.t('OK') }).click();
    await expect(prompt(app)).toHaveCount(0);
  });
});

/** Upgrade nudges (owner 12-13, "Sì, costruisci gli avvisi di upgrade"). */
const checkoutOn = (db: Db) => {
  switchPlansOn(db);
  db.platform_switches = [...db.platform_switches.filter((r) => r.key !== 'plans_checkout'), { key: 'plans_checkout', enabled: true }];
};

test.describe('Upgrade nudges (admin)', () => {
  test('@smoke checkout on: "Upgrade to Pro" first, to the plan screen', async ({ app }) => {
    await app.editDb(checkoutOn);
    await refuse(app, 'client_events_month', 7, 7);
    await expect(prompt(app)).toBeVisible();
    await expect(promptActions(app).getByRole('button').first()).toHaveText(app.t('Upgrade to Pro'));
    await expect(promptActions(app).getByRole('button', { name: app.t('See your plan') })).toHaveCount(0);
    await app.check('Limit prompt: Upgrade to Pro');
    await promptActions(app).getByRole('button', { name: app.t('Upgrade to Pro') }).click();
    await expect(planSection(app)).toBeVisible();
  });

  test('@smoke heads-up after the month’s last client event: when the next one opens, Upgrade to Pro', async ({ app }) => {
    await app.editDb(checkoutOn);
    await refuse(app, 'client_events_month', 7, 7, true);
    await expect(prompt(app)).toHaveAttribute('data-near', 'true');
    await expect(app.page.getByRole('heading', { name: app.t('That was this month’s last client event') })).toBeVisible();
    expect(await prompt(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Heads-up: last client event');
    await promptActions(app).getByRole('button', { name: app.t('Not now') }).click();
    await expect(prompt(app)).toHaveCount(0);
  });

  test('heads-up near full storage: the amounts, files stay', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await refuse(app, 'storage_mb', 46, 50, true);
    await expect(app.page.getByRole('heading', { name: app.t('Your band’s storage is almost full') })).toBeVisible();
    await expect(prompt(app)).toContainText(
      app.t('Your band uses {used} of {limit} MB. Files already there stay; once it is full, a new upload needs room.', { used: '46', limit: '50' }),
    );
    await app.check('Heads-up: storage');
  });

  test('@smoke Make admin over the limit is no dead end: it opens the plan sheet', async ({ app }) => {
    await app.editDb((db) => {
      checkoutOn(db);
      db.plan_limits.push({ plan: 'free', key: 'admins', value: 1 });
    });
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Members'))} \\(\\d+\\)`) }).first().click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Actions for {name}', { name: 'Marta C.' }) }).filter({ visible: true }).first().click();
    const makeAdmin = app.page.getByRole('menuitem', { name: new RegExp(escapeRe(app.t('Make admin'))) }).filter({ visible: true });
    await expect(makeAdmin).toBeEnabled();
    await expect(makeAdmin).toContainText(app.t('Your band’s plan has room for one admin.'));
    await makeAdmin.click();
    await expect(prompt(app)).toHaveAttribute('data-key', 'admins');
    await expect(app.page.getByRole('heading', { name: app.t('No room for another admin') })).toBeVisible();
    await expect(promptActions(app).getByRole('button').first()).toHaveText(app.t('Upgrade to Pro'));
    await app.check('Make admin → plan sheet');
  });
});

test.describe('Limit prompt (member)', () => {
  test('@smoke a member is told to ask the band admin: no plan, no prices, one button', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await app.setRole('member');
    await refuse(app, 'client_events_month', 7, 7);
    await expect(prompt(app)).toBeVisible();
    await expect(prompt(app)).toContainText(app.t('Your band’s plan has no room for this. Ask your band admin about the plan.'));
    await expect(promptActions(app).getByRole('button')).toHaveCount(1);
    expect(await prompt(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Limit prompt: member');
  });

  test('a member never gets the heads-up', async ({ app }) => {
    await app.editDb(checkoutOn);
    await app.setRole('member');
    await refuse(app, 'client_events_month', 7, 7, true);
    await app.settle();
    await expect(app.page.getByTestId('plan-limit-sheet')).toHaveCount(0);
  });
});

test.describe('Limit prompt and Stage mode', () => {
  test('never over Stage mode', async ({ app }) => {
    await app.editDb((db) => switchPlansOn(db));
    await openEvent(app, SEED.gigToday);
    await app.button('Open Live', { exact: true }).first().click();
    await expect(app.page.locator('.bw-stage').first()).toBeAttached();
    await app.settle();
    await refuse(app, 'client_events_month', 7, 7);
    await app.settle();
    await expect(app.page.getByTestId('plan-limit-sheet')).toHaveCount(0);
  });
});

test.describe('Analytics window (analytics_days)', () => {
  const note = (app: App) => app.page.getByTestId('analytics-window').filter({ visible: true });
  /** Home → View Analytics (in the Duo Laptop pose, on the Band desk's Deck). */
  const openAnalytics = async (app: App) => {
    // Part U: an "Analytics" quick action on Home (on the Duo Laptop Deck: View Analytics).
    await app.page.getByRole('button', { name: new RegExp(`^(${app.t('View Analytics')}|${app.t('Analytics')})$`, 'i') }).filter({ visible: true }).first().click();
    await app.settle();
  };

  test('@smoke on a plan with a window: the last days only, and a note about older history', async ({ app }) => {
    await app.editDb((db) => {
      switchPlansOn(db);
      db.plan_limits.push({ plan: 'free', key: 'analytics_days', value: 30 });
    });
    await openAnalytics(app);
    await expect(note(app)).toBeVisible();
    await expect(note(app)).toContainText(app.t('Your plan shows the last {days} days. Older history is on Pro.', { days: 30 }));
    expect(await note(app).innerText()).not.toMatch(/€|\$|£/);
    await app.check('Analytics with a window');
    // No dead end (owner 12-13): the admin's way to the plan.
    await note(app).getByRole('button', { name: app.t('See your plan') }).click();
    await expect(planSection(app)).toBeVisible();
  });

  test('plans off (the beta): everything, no note', async ({ app }) => {
    await openAnalytics(app);
    // An admin's six months are the cash-basis chart of the money overview
    // (plan F6, 212); "Monthly breakdown" is the members' one.
    await expect(app.page.getByRole('heading', { name: app.t('Money in and out') }).filter({ visible: true }).first()).toBeVisible();
    await expect(app.page.getByTestId('analytics-window')).toHaveCount(0);
  });
});
