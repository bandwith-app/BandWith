import { expect, FIXED_NOW, type App } from '../fixtures';
import { openHub } from './hub';
import { pressItself } from './tabs';

/**
 * Paid plans in the demo (src/lib/demo/demoClient.ts answers
 * bw_band_entitlements from its own rows): turn the plans on, give the band
 * a plan, open Settings → Plan.
 */
export type Db = Record<string, Record<string, unknown>[]>;

export const bandOf = (db: Db, me: string) => String(db.band_members.find((m) => m.user_id === me)?.band_id);
const DAY = 86_400_000;
export const daysFromNow = (days: number) => new Date(FIXED_NOW.getTime() + days * DAY).toISOString();

/** The day `days` from now as the plan's texts write it in English (planText longDate: "January 30, 2027", New York's day). */
export const longDay = (days: number) =>
  new Date(daysFromNow(days)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

/** Plans switched on, with test limits (the real values live only in the database). */
export function switchPlansOn(db: Db) {
  db.platform_switches = [...(db.platform_switches ?? []).filter((r) => r.key !== 'plans_enforced'), { key: 'plans_enforced', enabled: true }];
  db.plan_limits = [
    { plan: 'free', key: 'client_events_month', value: 7 },
    { plan: 'free', key: 'storage_mb', value: 50 },
    { plan: 'pro', key: 'client_events_month', value: null },
  ];
}

/** The band's plan row (null = Free). A paid plan is paid by the demo user. */
export function setBandPlan(db: Db, me: string, row: Record<string, unknown> | null) {
  const band = bandOf(db, me);
  db.band_plans = (db.band_plans ?? []).filter((r) => r.band_id !== band);
  db.billing_accounts = (db.billing_accounts ?? []).filter((r) => r.id !== 'e2e-account');
  if (!row) return;
  if (row.source === 'paddle') {
    db.billing_accounts.push({ id: 'e2e-account', payer_user_id: me, plan: row.plan, status: row.status, provider: 'paddle' });
    db.band_plans.push({ band_id: band, billing_account_id: 'e2e-account', ...row });
  } else {
    db.band_plans.push({ band_id: band, ...row });
  }
}

export const planSection = (app: App) => app.page.getByTestId('plan-section').filter({ visible: true }).first();

/** The band's plan card at the top of the Account hub (and of Settings & account). */
export const planCard = (app: App) => app.page.getByTestId('plan-card').filter({ visible: true }).first();
/** The band's plan on the Band page: a row among the admins' (and a paying member's). */
export const planRow = (app: App) => app.page.getByTestId('plan-row').filter({ visible: true }).first();

/** Band → its Plan row → Settings → Plan. */
export async function openPlan(app: App) {
  await openHub(app);
  // Pressed itself, like the tabs: the urgent pop-up can come up between the mouse going down and up (CI 12-25, ipad-landscape).
  await pressItself(planRow(app));
  await app.settle();
  await expect(planSection(app)).toBeVisible();
}

/** UX audit 12-15 (E-4, W-5): a member's plan is one plain line under the band, in the hub and in Settings. */
export const memberPlanRow = (app: App) => app.page.getByTestId('member-plan-row').filter({ visible: true }).first();

/** A member: the line in the hub, no plan card to open (and so no plan page with trial, founding or checkout). */
export async function expectMemberPlanLine(app: App, plan: string) {
  await openHub(app);
  const row = memberPlanRow(app);
  await expect(row).toContainText(plan);
  await expect(row).toContainText(app.t('Your admin manages the plan; you never pay for the band.'));
  await expect(app.page.getByTestId('plan-row')).toHaveCount(0);
  await expect(app.page.getByTestId('plan-card-upgrade')).toHaveCount(0);
  return row;
}
